// Candidate intake, profile editing and the anonymised public link.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { analyzeResume, generaliseProfile } from "./ai.server";
import { buildPublicPayload, requireConsent } from "./fit";
import { EMPTY_PROFILE, type ProfileData } from "./types";
import { registrationDb } from "./registration-db.server";
import { companyLines } from "./registration.shared";
import { isMissingTable, loadDoNotContact, outreachDb, type MatchContactRow } from "./outreach-db.server";
import { FLAG, contactSafety, dncSignature } from "./outreachResearch.shared";
import { candidateStorageObjects } from "./retention";
import { z } from "zod";

function asProfile(v: unknown): ProfileData {
  const p = (v ?? {}) as Partial<ProfileData>;
  return {
    skills: Array.isArray(p.skills) ? p.skills.map(String) : [],
    experience: typeof p.experience === "string" ? p.experience : "",
    target_titles: Array.isArray(p.target_titles) ? p.target_titles.map(String) : [],
    locations: Array.isArray(p.locations) ? p.locations.map(String) : [],
    industries: Array.isArray(p.industries) ? p.industries.map(String) : [],
    availability: typeof p.availability === "string" ? p.availability : "",
  };
}

export const listCandidates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const [{ data: candidates, error }, { data: matches }] = await Promise.all([
      supabase.from("candidates").select("*").order("created_at", { ascending: false }),
      supabase.from("matches").select("candidate_id, status"),
    ]);
    if (error) throw new Error("Couldn't load candidates.");
    const counts = new Map<string, { total: number; placed: number }>();
    for (const m of matches ?? []) {
      const c = counts.get(m.candidate_id) ?? { total: 0, placed: 0 };
      c.total += 1;
      if (m.status === "placed") c.placed += 1;
      counts.set(m.candidate_id, c);
    }
    return (candidates ?? []).map((c) => ({
      ...c,
      match_count: counts.get(c.id)?.total ?? 0,
      placed_count: counts.get(c.id)?.placed ?? 0,
    }));
  });

export const createCandidate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: { resumeText: string; resumePath: string | null; consent: boolean }) => input,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    requireConsent(data.consent);
    if (!data.resumeText.trim()) throw new Error("Couldn't read any text from that file. Try a different PDF or DOCX.");

    const { data: me } = await supabase.from("app_users").select("name").eq("user_id", userId).single();
    const analysis = await analyzeResume(data.resumeText);

    const { data: candidate, error } = await supabase
      .from("candidates")
      .insert({
        first_name: analysis.first_name || "Candidate",
        surname: analysis.surname || null,
        phone: analysis.phone || null,
        email: analysis.email || null,
        resume_path: data.resumePath,
        created_by: userId,
        created_by_name: me?.name ?? null,
      })
      .select("id")
      .single();
    if (error || !candidate) throw new Error("Couldn't save the candidate.");

    await supabase.from("candidate_consents").insert({
      candidate_id: candidate.id,
      confirmed_by: userId,
      confirmed_by_name: me?.name ?? null,
    });

    await supabase.from("candidate_profiles").insert({
      candidate_id: candidate.id,
      extracted: asProfile(analysis),
      edited: asProfile(analysis),
      summary: analysis.summary,
    });

    return { id: candidate.id, headline: analysis.headline };
  });

export const getCandidateDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const [{ data: candidate }, { data: profile }, { data: consent }, { data: link }, { data: matches }, registrationResult, dnc, runResult] = await Promise.all([
      registrationDb(supabase).from("candidates").select("*").eq("id", data.id).maybeSingle(),
      supabase.from("candidate_profiles").select("*").eq("candidate_id", data.id).maybeSingle(),
      supabase.from("candidate_consents").select("*").eq("candidate_id", data.id).order("confirmed_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("profile_links").select("*").eq("candidate_id", data.id).maybeSingle(),
      supabase.from("matches").select("*").eq("candidate_id", data.id).order("created_at", { ascending: false }),
      registrationDb(supabase).from("candidate_registrations").select("answers").eq("candidate_id", data.id).maybeSingle(),
      loadDoNotContact(supabase, data.id),
      outreachDb(supabase).from("employer_search_runs").select("*").eq("candidate_id", data.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (registrationResult.error) throw new Error("Couldn't load the candidate's company exclusions.");
    if (!candidate) throw new Error("Candidate not found.");

    const employerIds = (matches ?? []).map((m) => m.employer_id);
    const matchIds = (matches ?? []).map((m) => m.id);
    const [{ data: employers }, { data: drafts }, contactResult] = await Promise.all([
      employerIds.length ? supabase.from("employers").select("*").in("id", employerIds) : Promise.resolve({ data: [] }),
      matchIds.length ? supabase.from("outreach_drafts").select("*").in("match_id", matchIds) : Promise.resolve({ data: [] }),
      matchIds.length ? outreachDb(supabase).from("match_contacts").select("*").in("match_id", matchIds) : Promise.resolve({ data: [] as MatchContactRow[], error: null }),
    ]);
    if (contactResult.error && !isMissingTable(contactResult.error)) throw new Error("Couldn't load employer contacts.");
    const contacts = contactResult.error ? [] : (contactResult.data ?? []);

    return {
      candidate,
      profile: profile ? { ...profile, edited: asProfile(profile.edited ?? profile.extracted) } : null,
      consent,
      link,
      dreamCompanies: companyLines(registrationResult.data?.answers['dreamCompanies']),
      doNotContact: { entries: dnc.entries, manual: dnc.manual, registration: dnc.registration, pendingMigration: dnc.pendingMigration, signature: dncSignature(dnc.entries) },
      lastSearch: runResult.error ? null : runResult.data,
      matches: (matches ?? []).map((m) => {
        const employer = (employers ?? []).find((e) => e.id === m.employer_id) ?? null;
        const saved = contacts.find((c) => c.match_id === m.id) ?? null;
        const facts = { employer_name: employer?.name ?? "", employer_url: saved?.employer_url ?? employer?.ad_url ?? "", contact_email: saved?.email ?? "" };
        const { employerBlocked, personBlocked } = contactSafety(facts, { first_name: saved?.first_name ?? "", last_name: saved?.last_name ?? "", email: saved?.email ?? "" }, dnc.entries);
        // A listed person is never shown or used as the contact.
        const contact = saved && personBlocked
          ? { ...saved, first_name: null, last_name: null, role: null, email: null, source_url: null, verified_current: false, review_flags: [FLAG.personRemoved] }
          : saved;
        return {
          ...m,
          employer,
          contact,
          needsContact: !contact?.email,
          draft: (drafts ?? []).find((d) => d.match_id === m.id) ?? null,
          blocked: employerBlocked?.name ?? null,
        };
      }),
    };
  });

export const saveProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { candidateId: string; edited: ProfileData; summary: string }) => input)
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("candidate_profiles")
      .update({ edited: asProfile(data.edited), summary: data.summary })
      .eq("candidate_id", data.candidateId);
    if (error) throw new Error("Couldn't save the profile.");
  });

export const generaliseCandidateProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { candidateId: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: profile } = await supabase.from("candidate_profiles").select("*").eq("candidate_id", data.candidateId).single();
    if (!profile) throw new Error("No profile to generalise yet.");
    const current = asProfile(profile.edited ?? profile.extracted);
    const out = await generaliseProfile(current, profile.summary ?? "", "");
    const { error } = await supabase
      .from("candidate_profiles")
      .update({ edited: { ...current, experience: out.experience }, summary: out.summary, generalised: true })
      .eq("candidate_id", data.candidateId);
    if (error) throw new Error("Couldn't save the generalised profile.");
    return out;
  });

/** Approve the profile and activate (or refresh) the shareable anonymised link. */
export const publishProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { candidateId: string; headline: string }) => input)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const [{ data: candidate }, { data: profile }, { data: me }] = await Promise.all([
      supabase.from("candidates").select("first_name").eq("id", data.candidateId).single(),
      supabase.from("candidate_profiles").select("*").eq("candidate_id", data.candidateId).single(),
      supabase.from("app_users").select("name").eq("user_id", userId).single(),
    ]);
    if (!candidate || !profile) throw new Error("Complete the profile before publishing.");
    const summary = (profile.summary ?? "").trim();
    if (!summary) throw new Error("Add a summary before publishing.");

    const edited = asProfile(profile.edited ?? profile.extracted);
    const payload = buildPublicPayload(candidate, edited, summary, data.headline);

    const { data: existing } = await supabase.from("profile_links").select("token").eq("candidate_id", data.candidateId).maybeSingle();
    const token = existing?.token ?? crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "").slice(0, 8);

    const { error } = await supabase.from("profile_links").upsert({
      candidate_id: data.candidateId,
      token,
      first_name: payload.first_name,
      headline: payload.headline,
      summary: payload.summary,
      details: payload.details,
      active: true,
      activated_at: new Date().toISOString(),
      deactivated_at: null,
    });
    if (error) throw new Error("Couldn't publish the profile.");

    const { error: statusError } = await registrationDb(supabase).from("candidates").update({ status: "active" }).eq("id", data.candidateId).eq("source", "self_registered");
    if (statusError) throw new Error("The profile link was approved, but the candidate status couldn't be updated. Please try again.");

    await supabase
      .from("candidate_profiles")
      .update({ approved_at: new Date().toISOString(), approved_by: me?.name ?? null })
      .eq("candidate_id", data.candidateId);

    return { token };
  });

export const setLinkActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { candidateId: string; active: boolean }) => input)
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("profile_links")
      .update(
        data.active
          ? { active: true, activated_at: new Date().toISOString(), deactivated_at: null }
          : { active: false, deactivated_at: new Date().toISOString() },
      )
      .eq("candidate_id", data.candidateId);
    if (error) throw new Error("Couldn't change the link.");
  });

/**
 * Permanently delete a candidate (admins only). The database cascades remove the
 * profile, public link, consents, matches, drafts and registration records; the
 * candidate's private files are then removed from storage.
 */
export const deleteCandidate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ candidateId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error: accessError } = await context.supabase.rpc("is_admin");
    if (accessError || !admin) throw new Error("Only admins can delete candidates.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = registrationDb(supabaseAdmin);
    const [{ data: candidate, error: candidateError }, { data: files, error: filesError }] = await Promise.all([
      db.from("candidates").select("id, first_name, resume_path, source").eq("id", data.candidateId).maybeSingle(),
      db.from("candidate_registration_files").select("bucket, path").eq("candidate_id", data.candidateId),
    ]);
    if (candidateError || filesError) throw new Error("Couldn't load the candidate to delete.");
    if (!candidate) throw new Error("This candidate has already been deleted.");
    const objects = candidateStorageObjects(candidate, files ?? []);
    const { error: deleteError } = await db.from("candidates").delete().eq("id", data.candidateId);
    if (deleteError) throw new Error("Couldn't delete the candidate. Nothing was removed.");
    const leftover: string[] = [];
    for (const [bucket, paths] of Object.entries(objects)) {
      if (!paths.length) continue;
      const { error } = await supabaseAdmin.storage.from(bucket).remove(paths);
      if (error) leftover.push(...paths.map((path) => `${bucket}/${path}`));
    }
    if (leftover.length) console.error("Candidate deleted but some files could not be removed", leftover);
    return { firstName: candidate.first_name, filesRemoved: Object.values(objects).flat().length - leftover.length, filesLeft: leftover.length };
  });
