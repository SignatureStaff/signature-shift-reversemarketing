// Employer suggestions (manual + pasted from Claude), outreach drafts and status tracking.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { draftOutreachEmail } from "./ai.server";
import { CLOSING_SETTING, DEFAULT_CLOSING, DEFAULT_TONE, TONE_SETTING, isTone, toneInstruction } from "./outreachTones";
import { type MatchStatus, MATCH_STATUSES } from "./employers.shared";
import { checkEmployerExclusion } from "./employer-exclusions.server";
import { z } from "zod";

export const addPastedEmployers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ candidateId: z.string().uuid(), rows: z.array(z.object({ name: z.string().trim().min(1).max(200), link: z.string().max(1000), reason: z.string().max(500) })).max(50) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let added = 0;
    // Validate the entire selection before writing any rows.
    for (const row of data.rows) await checkEmployerExclusion(supabase, data.candidateId, row.name);
    for (const row of data.rows.slice(0, 50)) {
      const name = row.name.trim().slice(0, 200);
      if (!name) continue;
      const link = /^https?:\/\//i.test(row.link.trim()) ? row.link.trim().slice(0, 1000) : null;
      const reason = row.reason.trim().slice(0, 500);
      const { data: employer, error } = await supabase
        .from("employers")
        .insert({ name, source: "claude", ad_url: link, notes: reason || null, created_by: userId })
        .select("id")
        .single();
      if (error || !employer) continue;
      const { error: mErr } = await supabase.from("matches").insert({
        candidate_id: data.candidateId,
        employer_id: employer.id,
        fit_score: null,
        fit_reason: reason ? `Suggested by Claude: ${reason}` : "Suggested by Claude",
        status: "drafted",
      });
      if (!mErr) added += 1;
    }
    return { added };
  });

export const addManualEmployer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: unknown) => z.object({ candidateId: z.string().uuid(), name: z.string().trim().min(1).max(200), jobTitle: z.string().max(200), location: z.string().max(200), adUrl: z.string().max(1000).refine(v => !v || /^https?:\/\//i.test(v), "Use an HTTP or HTTPS link."), notes: z.string().max(4000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!data.name.trim()) throw new Error("Enter the employer's name.");
    await checkEmployerExclusion(supabase, data.candidateId, data.name);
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

export const updateMatchStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { matchId: string; status: MatchStatus }) => input)
  .handler(async ({ data, context }) => {
    if (!MATCH_STATUSES.includes(data.status)) throw new Error("Unknown status.");
    const { supabase, userId } = context;
    const { data: match } = await supabase.from("matches").select("candidate_id,employer_id").eq("id", data.matchId).single();
    if (!match) throw new Error("Match not found.");
    const { data: employer } = await supabase.from("employers").select("name").eq("id", match.employer_id).single();
    if (!employer) throw new Error("Employer not found.");
    await checkEmployerExclusion(supabase, match.candidate_id, employer.name);
    const { data: me } = await supabase.from("app_users").select("name").eq("user_id", userId).single();
    const { error } = await supabase
      .from("matches")
      .update({ status: data.status, status_updated_by: me?.name ?? null, status_updated_at: new Date().toISOString() })
      .eq("id", data.matchId);
    if (error) throw new Error("Couldn't save the status.");
  });

export const generateOutreach = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { matchId: string; tone?: string | undefined }) => input)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: match } = await supabase.from("matches").select("*").eq("id", data.matchId).single();
    if (!match) throw new Error("Match not found.");
    const [{ data: employer }, { data: candidate }, { data: link }, { data: sigRow }] = await Promise.all([
      supabase.from("employers").select("*").eq("id", match.employer_id).single(),
      supabase.from("candidates").select("first_name").eq("id", match.candidate_id).single(),
      supabase.from("profile_links").select("token, headline, summary, active").eq("candidate_id", match.candidate_id).maybeSingle(),
      supabase.from("app_settings").select("value").eq("key", "email_signature").maybeSingle(),
    ]);
    const { data: toneRows } = await supabase.from("app_settings").select("key, value").in("key", [TONE_SETTING, CLOSING_SETTING]);
    const stored = Object.fromEntries((toneRows ?? []).map((r) => [r.key, r.value]));
    const defaultTone = stored[TONE_SETTING];
    const tone = isTone(data.tone) ? data.tone : isTone(defaultTone) ? defaultTone : DEFAULT_TONE;
    const closing = stored[CLOSING_SETTING]?.trim() || DEFAULT_CLOSING;
    if (!employer || !candidate) throw new Error("Match not found.");
    await checkEmployerExclusion(supabase, match.candidate_id, employer.name);
    if (!link?.active) throw new Error("Publish the candidate's profile link first — the email links to it.");

    // The recruiter copies the email and sends it themselves; the link is
    // written relative and the screen swaps in the site's origin on copy.
    const profileUrl = `/p/${link.token}`;
    const draft = await draftOutreachEmail({
      employerName: employer.name,
      jobTitle: employer.job_title,
      firstName: candidate.first_name,
      headline: link.headline ?? "",
      summary: link.summary,
      profileUrl,
      signature: sigRow?.value ?? "The Signature Staff team\nSignature Staff, Cairns",
      toneInstruction: toneInstruction(tone),
      closing,
    });

    const { data: existing } = await supabase.from("outreach_drafts").select("id").eq("match_id", data.matchId).maybeSingle();
    if (existing) {
      await supabase.from("outreach_drafts").update({ subject: draft.subject, body: draft.body, generated_at: new Date().toISOString() }).eq("id", existing.id);
    } else {
      await supabase.from("outreach_drafts").insert({ match_id: data.matchId, subject: draft.subject, body: draft.body });
    }
    return { subject: draft.subject, body: draft.body };
  });

export const saveDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { draftId: string; subject: string; body: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: draft } = await supabase.from("outreach_drafts").select("match_id").eq("id", data.draftId).single();
    if (!draft) throw new Error("Draft not found.");
    const { data: match } = await supabase.from("matches").select("candidate_id,employer_id").eq("id", draft.match_id).single();
    if (!match) throw new Error("Match not found.");
    const { data: employer } = await supabase.from("employers").select("name").eq("id", match.employer_id).single();
    if (!employer) throw new Error("Employer not found.");
    await checkEmployerExclusion(supabase, match.candidate_id, employer.name);
    const { data: me } = await supabase.from("app_users").select("name").eq("user_id", userId).single();
    const { error } = await supabase
      .from("outreach_drafts")
      .update({ subject: data.subject, body: data.body, edited_by: me?.name ?? null, edited_at: new Date().toISOString() })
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
    const { error } = await context.supabase.from("app_settings").upsert({ key: data.key, value: data.value }, { onConflict: "key" });
    if (error) throw new Error("Couldn't save settings.");
  });
