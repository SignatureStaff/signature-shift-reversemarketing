// Employer matching (Adzuna + manual), outreach drafts and status tracking.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { searchAdzuna } from "./adzuna.server";
import { draftOutreachEmail } from "./ai.server";
import { groupByEmployer } from "./fit";
import { asProfileData, type ProfileData, type MatchStatus, MATCH_STATUSES } from "./employers.shared";

export const searchEmployers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { candidateId: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: profile } = await supabase.from("candidate_profiles").select("*").eq("candidate_id", data.candidateId).single();
    if (!profile) throw new Error("Analyse a resume first.");
    const details: ProfileData = asProfileData(profile.edited ?? profile.extracted);

    const jobs = await searchAdzuna(details.target_titles, details.locations);
    const grouped = groupByEmployer(jobs, details).slice(0, 20);

    const { data: existing } = await supabase.from("matches").select("employer_id").eq("candidate_id", data.candidateId);
    const existingIds = new Set((existing ?? []).map((m) => m.employer_id));

    let added = 0;
    for (const g of grouped) {
      const { data: employer, error } = await supabase
        .from("employers")
        .insert({
          name: g.company,
          source: "adzuna",
          adzuna_job_id: g.job.id,
          job_title: g.job.title,
          location: g.job.location,
          ad_url: g.job.url,
          created_by: userId,
        })
        .select("id")
        .single();
      if (error || !employer || existingIds.has(employer.id)) continue;
      const { error: mErr } = await supabase.from("matches").insert({
        candidate_id: data.candidateId,
        employer_id: employer.id,
        fit_score: g.score,
        fit_reason: g.reason,
        status: "drafted",
      });
      if (!mErr) added += 1;
    }
    return { found: grouped.length, added };
  });

export const addManualEmployer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { candidateId: string; name: string; jobTitle: string; location: string; adUrl: string; notes: string }) => input,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!data.name.trim()) throw new Error("Enter the employer's name.");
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
    const { data: me } = await supabase.from("app_users").select("name").eq("user_id", userId).single();
    const { error } = await supabase
      .from("matches")
      .update({ status: data.status, status_updated_by: me?.name ?? null, status_updated_at: new Date().toISOString() })
      .eq("id", data.matchId);
    if (error) throw new Error("Couldn't save the status.");
  });

export const generateOutreach = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { matchId: string }) => input)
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
    if (!employer || !candidate) throw new Error("Match not found.");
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
