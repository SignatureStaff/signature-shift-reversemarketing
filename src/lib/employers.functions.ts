// Employer research results (pasted from Claude as JSON) and manual employers,
// decision-maker contacts, outreach drafts and status tracking. Every path that can
// lead to an email re-checks the candidate's do-not-contact list on the server.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { draftOutreachEmail } from "./ai.server";
import {
  CLOSING_SETTING,
  DEFAULT_CLOSING,
  DEFAULT_TONE,
  TONE_SETTING,
  isTone,
  toneInstruction,
} from "./outreachTones";
import { type MatchStatus, MATCH_STATUSES, asProfileData } from "./employers.shared";
import { checkEmployerExclusion } from "./employer-exclusions.server";
import { removeCandidateEmployers, type RemovalRequest } from "./employer-removal";
import { assertInvitedStaff, supabaseRemovalStore } from "./employer-removal.server";
import {
  PENDING_MIGRATION,
  isMissingTable,
  loadDoNotContact,
  outreachDb,
  type MatchContactRow,
} from "./outreach-db.server";
import {
  FLAG,
  contactSafety,
  contactSource,
  dncSignature,
  emailReviewFlags,
  greetingLine,
  isSingleEmail,
  mentionsDnc,
  parseResearchReply,
  plainText,
  screenReply,
  withGreeting,
} from "./outreachResearch.shared";
import { z } from "zod";

/** Saves the kept rows of a Claude research reply: employer, match and contact for each. */
export const addResearchResults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        candidateId: z.string().uuid(),
        reply: z.string().min(1).max(200_000),
        keep: z.array(z.number().int().min(0).max(49)).max(50),
        dncSignature: z.string().max(100),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const dnc = await loadDoNotContact(supabase, data.candidateId);
    if (dnc.pendingMigration) throw new Error(PENDING_MIGRATION);
    if (dncSignature(dnc.entries) !== data.dncSignature) {
      throw new Error(
        "The do-not-contact list changed while you were reviewing. Check the list below again, then add the employers.",
      );
    }
    const parsed = parseResearchReply(data.reply);
    if (!parsed.ok) throw new Error(parsed.error);
    const screened = screenReply(parsed.reply, dnc.entries);
    const keep = new Set(data.keep);
    const rows = screened.rows.filter((_, i) => keep.has(i));
    const db = outreachDb(supabase);
    let added = 0;
    let needsContact = 0;
    const failed: string[] = [];
    for (const row of rows) {
      // Second safety net, on the server, before anything is written.
      await checkEmployerExclusion(
        supabase,
        data.candidateId,
        {
          employer_name: row.employer_name,
          employer_url: row.employer_url,
          contact_email: row.contact.email,
        },
        dnc.entries,
      );
      const { data: employer, error } = await supabase
        .from("employers")
        .insert({
          name: row.employer_name,
          source: "claude",
          ad_url: row.employer_url || null,
          notes: row.reason || null,
          created_by: userId,
        })
        .select("id")
        .single();
      if (error || !employer) {
        failed.push(row.employer_name);
        continue;
      }
      const { data: match, error: mErr } = await supabase
        .from("matches")
        .insert({
          candidate_id: data.candidateId,
          employer_id: employer.id,
          fit_score: null,
          fit_reason: row.reason ? `Suggested by Claude: ${row.reason}` : "Suggested by Claude",
          status: "drafted",
        })
        .select("id")
        .single();
      if (mErr || !match) {
        failed.push(row.employer_name);
        continue;
      }
      const { error: cErr } = await db.from("match_contacts").insert({
        match_id: match.id,
        employer_url: row.employer_url || null,
        is_existing_client: row.is_existing_client,
        first_name: row.contact.first_name || null,
        last_name: row.contact.last_name || null,
        role: row.contact.role || null,
        email: row.contact.email || null,
        source_url: row.contact.source_url || null,
        verified_current: row.contact.verified_current,
        personalisation_note: row.personalisation_note || null,
        personalisation_source_url: row.personalisation_source_url || null,
        review_flags: row.flags,
      });
      added += 1;
      if (cErr) {
        // The match exists but has no contact record, so it shows under Needs contact.
        console.error("Couldn't save the contact for a new match", cErr.message);
        needsContact += 1;
        continue;
      }
      if (row.needs_contact) needsContact += 1;
    }
    const { data: me } = await supabase
      .from("app_users")
      .select("name")
      .eq("user_id", userId)
      .single();
    const { error: logError } = await db.from("employer_search_runs").insert({
      candidate_id: data.candidateId,
      employers_added: added,
      needs_contact: needsContact,
      employers_excluded: screened.employersExcluded,
      contacts_excluded: screened.contactsExcluded,
      claude_excluded: screened.claudeExcluded,
      created_by: userId,
      created_by_name: me?.name ?? null,
    });
    if (logError) console.error("Couldn't log the employer search", logError.message);
    return {
      added,
      needsContact,
      failed,
      employersExcluded: screened.employersExcluded,
      contactsExcluded: screened.contactsExcluded,
      claudeExcluded: screened.claudeExcluded,
    };
  });

export const addManualEmployer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        candidateId: z.string().uuid(),
        name: z.string().trim().min(1).max(200),
        jobTitle: z.string().max(200),
        location: z.string().max(200),
        adUrl: z
          .string()
          .max(1000)
          .refine((v) => !v || /^https?:\/\//i.test(v), "Use an HTTP or HTTPS link."),
        notes: z.string().max(4000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!data.name.trim()) throw new Error("Enter the employer's name.");
    await checkEmployerExclusion(supabase, data.candidateId, {
      employer_name: data.name,
      employer_url: data.adUrl,
    });
    const { data: employer, error } = await supabase
      .from("employers")
      .insert({
        name: data.name.trim(),
        source: "manual",
        job_title: data.jobTitle.trim() || null,
        location: data.location.trim() || null,
        ad_url: data.adUrl.trim() || null,
        notes: data.notes.trim() || null,
        created_by: userId,
      })
      .select("id")
      .single();
    if (error || !employer) throw new Error("Couldn't save the employer.");
    const { error: mErr } = await supabase.from("matches").insert({
      candidate_id: data.candidateId,
      employer_id: employer.id,
      fit_score: null,
      fit_reason: "Added manually",
      status: "drafted",
    });
    if (mErr) throw new Error("That employer is already on this candidate's list.");
  });

/** Loads a match with its employer, contact and the candidate's do-not-contact list, and re-checks it. */
async function checkedMatch(supabase: Parameters<typeof outreachDb>[0], matchId: string) {
  const { data: match } = await supabase.from("matches").select("*").eq("id", matchId).single();
  if (!match) throw new Error("Match not found.");
  const [{ data: employer }, contactResult, dnc] = await Promise.all([
    supabase.from("employers").select("*").eq("id", match.employer_id).single(),
    outreachDb(supabase).from("match_contacts").select("*").eq("match_id", matchId).maybeSingle(),
    loadDoNotContact(supabase, match.candidate_id),
  ]);
  if (!employer) throw new Error("Employer not found.");
  if (contactResult.error && !isMissingTable(contactResult.error))
    throw new Error("Couldn't load this employer's contact.");
  const contact: MatchContactRow | null = contactResult.error ? null : contactResult.data;
  const facts = {
    employer_name: employer.name,
    employer_url: contact?.employer_url ?? employer.ad_url ?? "",
    contact_email: contact?.email ?? "",
  };
  await checkEmployerExclusion(supabase, match.candidate_id, facts, dnc.entries);
  // A listed person loses their place as the contact, wherever they appear.
  const { personBlocked } = contactSafety(
    facts,
    {
      first_name: contact?.first_name ?? "",
      last_name: contact?.last_name ?? "",
      email: contact?.email ?? "",
    },
    dnc.entries,
  );
  if (contact && personBlocked) {
    await outreachDb(supabase)
      .from("match_contacts")
      .update({
        first_name: null,
        last_name: null,
        role: null,
        email: null,
        source_url: null,
        verified_current: false,
        review_flags: [FLAG.personRemoved],
        updated_at: new Date().toISOString(),
      })
      .eq("match_id", matchId);
    throw new Error(
      "This employer's contact is on the do-not-contact list, so it was removed. Add a different contact first.",
    );
  }
  return { match, employer, contact, dnc };
}

async function removeEmployers(
  supabase: Parameters<typeof outreachDb>[0],
  request: RemovalRequest,
) {
  await assertInvitedStaff(supabase);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return removeCandidateEmployers(supabaseRemovalStore(supabase, supabaseAdmin), request);
}

/** Removes one employer from this candidate's list, with its outreach draft and contact. */
export const removeEmployer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ candidateId: z.string().uuid(), matchId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) =>
    removeEmployers(context.supabase, {
      mode: "one",
      candidateId: data.candidateId,
      matchId: data.matchId,
    }),
  );

/**
 * Removes every employer the recruiter confirmed under "Needs contact". The server
 * re-checks each one and changes nothing if any has gained a contact or become blocked.
 */
export const clearNeedsContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        candidateId: z.string().uuid(),
        matchIds: z.array(z.string().uuid()).min(1).max(500),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    removeEmployers(context.supabase, {
      mode: "needs-contact",
      candidateId: data.candidateId,
      matchIds: data.matchIds,
    }),
  );

export const updateMatchStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { matchId: string; status: MatchStatus }) => input)
  .handler(async ({ data, context }) => {
    if (!MATCH_STATUSES.includes(data.status)) throw new Error("Unknown status.");
    const { supabase, userId } = context;
    const { data: match } = await supabase
      .from("matches")
      .select("candidate_id,employer_id")
      .eq("id", data.matchId)
      .single();
    if (!match) throw new Error("Match not found.");
    const { data: employer } = await supabase
      .from("employers")
      .select("name, ad_url")
      .eq("id", match.employer_id)
      .single();
    if (!employer) throw new Error("Employer not found.");
    await checkEmployerExclusion(supabase, match.candidate_id, {
      employer_name: employer.name,
      employer_url: employer.ad_url ?? "",
    });
    const { data: me } = await supabase
      .from("app_users")
      .select("name")
      .eq("user_id", userId)
      .single();
    const { error } = await supabase
      .from("matches")
      .update({
        status: data.status,
        status_updated_by: me?.name ?? null,
        status_updated_at: new Date().toISOString(),
      })
      .eq("id", data.matchId);
    if (error) throw new Error("Couldn't save the status.");
  });

/** The recruiter adds or replaces the contact for an employer marked "Needs contact". */
export const saveMatchContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        matchId: z.string().uuid(),
        firstName: z.string().trim().max(100),
        lastName: z.string().trim().max(100),
        role: z.string().trim().max(200),
        email: z.string().trim().max(320).refine(isSingleEmail, "Enter one valid email address."),
        sourceUrl: z
          .string()
          .trim()
          .max(1000)
          .refine(
            (v) => !v || Boolean(contactSource(v)),
            'Use an HTTP or HTTPS link for the source, or "Z Rec".',
          ),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { match, employer, contact, dnc } = await checkedMatch(supabase, data.matchId);
    const employerUrl = contact?.employer_url ?? employer.ad_url ?? "";
    await checkEmployerExclusion(
      supabase,
      match.candidate_id,
      { employer_name: employer.name, employer_url: employerUrl, contact_email: data.email },
      dnc.entries,
    );
    const { personBlocked } = contactSafety(
      { employer_name: employer.name },
      { first_name: data.firstName, last_name: data.lastName, email: data.email },
      dnc.entries,
    );
    if (personBlocked)
      throw new Error(
        "This person is on the candidate's do-not-contact list. Choose a different contact.",
      );
    const { data: me } = await supabase
      .from("app_users")
      .select("name")
      .eq("user_id", userId)
      .single();
    const email = data.email.toLowerCase();
    const source = contactSource(data.sourceUrl);
    const flags = emailReviewFlags(email, employerUrl, source);
    if (!data.sourceUrl) flags.push("Added by a recruiter without a source link");
    const { error } = await outreachDb(supabase)
      .from("match_contacts")
      .upsert(
        {
          match_id: data.matchId,
          employer_url: employerUrl || null,
          is_existing_client: contact?.is_existing_client ?? false,
          first_name: data.firstName || null,
          last_name: data.lastName || null,
          role: data.role || null,
          email,
          source_url: source || null,
          verified_current: true,
          personalisation_note: contact?.personalisation_note ?? null,
          personalisation_source_url: contact?.personalisation_source_url ?? null,
          review_flags: flags,
          updated_by: me?.name ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "match_id" },
      );
    if (isMissingTable(error)) throw new Error(PENDING_MIGRATION);
    if (error)
      throw new Error(
        /do not contact/i.test(error.message)
          ? "This person is on the candidate's do-not-contact list. Choose a different contact."
          : "Couldn't save the contact.",
      );
  });

export const generateOutreach = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { matchId: string; tone?: string | undefined }) => input)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    // Re-checks the employer and the person against the do-not-contact list first.
    const { match, employer, contact, dnc } = await checkedMatch(supabase, data.matchId);
    if (!contact)
      throw new Error(
        "This employer has no contact yet, so it's listed under Needs contact. Add a contact first.",
      );
    if (!contact.email)
      throw new Error(
        "This employer has no contact email, so it's listed under Needs contact. Add a contact first.",
      );
    const [{ data: candidate }, { data: link }, { data: sigRow }, { data: toneRows }] =
      await Promise.all([
        supabase.from("candidates").select("first_name").eq("id", match.candidate_id).single(),
        supabase
          .from("profile_links")
          .select("token, headline, summary, details, active")
          .eq("candidate_id", match.candidate_id)
          .maybeSingle(),
        supabase.from("app_settings").select("value").eq("key", "email_signature").maybeSingle(),
        supabase
          .from("app_settings")
          .select("key, value")
          .in("key", [TONE_SETTING, CLOSING_SETTING]),
      ]);
    const stored = Object.fromEntries((toneRows ?? []).map((r) => [r.key, r.value]));
    const defaultTone = stored[TONE_SETTING];
    const tone = isTone(data.tone) ? data.tone : isTone(defaultTone) ? defaultTone : DEFAULT_TONE;
    const closing = stored[CLOSING_SETTING]?.trim() || DEFAULT_CLOSING;
    if (!candidate) throw new Error("Match not found.");
    if (!link?.active)
      throw new Error("Publish the candidate's profile link first — the email links to it.");

    // Nothing that names a listed employer or person reaches the writer.
    const safeText = (value: string) => (mentionsDnc(value, dnc.entries) ? "" : value);
    // Only the published (anonymised) profile goes into the email.
    const details = asProfileData(link.details);
    // The recruiter copies the email and sends it themselves; the link is
    // written relative and the screen swaps in the site's origin on copy.
    const profileUrl = `/p/${link.token}`;
    const draft = await draftOutreachEmail({
      employerName: employer.name,
      jobTitle: employer.job_title,
      contactRole: contact.role ?? "",
      isExistingClient: contact.is_existing_client,
      personalisationNote: safeText(contact.personalisation_note ?? ""),
      reason: safeText(plainText(employer.notes ?? "")),
      firstName: candidate.first_name,
      headline: link.headline ?? "",
      summary: link.summary,
      candidateSkills: details.skills.slice(0, 10),
      candidateTargetRoles: details.target_titles.slice(0, 5),
      profileUrl,
      signature: sigRow?.value ?? "The Signature Staff team\nSignature Staff, Cairns",
      toneInstruction: toneInstruction(tone),
      closing,
    });
    const body = withGreeting(draft.body, greetingLine(contact.first_name ?? "", employer.name));

    const { data: existing } = await supabase
      .from("outreach_drafts")
      .select("id")
      .eq("match_id", data.matchId)
      .maybeSingle();
    if (existing) {
      await supabase
        .from("outreach_drafts")
        .update({ subject: draft.subject, body, generated_at: new Date().toISOString() })
        .eq("id", existing.id);
    } else {
      await supabase
        .from("outreach_drafts")
        .insert({ match_id: data.matchId, subject: draft.subject, body });
    }
    return { subject: draft.subject, body, to: contact.email };
  });

export const saveDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { draftId: string; subject: string; body: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: draft } = await supabase
      .from("outreach_drafts")
      .select("match_id")
      .eq("id", data.draftId)
      .single();
    if (!draft) throw new Error("Draft not found.");
    await checkedMatch(supabase, draft.match_id);
    const { data: me } = await supabase
      .from("app_users")
      .select("name")
      .eq("user_id", userId)
      .single();
    const { error } = await supabase
      .from("outreach_drafts")
      .update({
        subject: data.subject,
        body: data.body,
        edited_by: me?.name ?? null,
        edited_at: new Date().toISOString(),
      })
      .eq("id", data.draftId);
    if (error) throw new Error("Couldn't save the draft.");
  });

export const getSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.from("app_settings").select("key, value");
    return Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  });

export const saveSetting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { key: string; value: string }) => input)
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("app_settings")
      .upsert({ key: data.key, value: data.value }, { onConflict: "key" });
    if (error) throw new Error("Couldn't save settings.");
  });
