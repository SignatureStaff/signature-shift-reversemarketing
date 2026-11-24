import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { registrationDb, checkUploadSession, tokenHash } from "./registration-db.server";
import { answersSchema, consentAcceptanceSchema, fileSchema, requiredFilesPresent, VIDEO_BUCKET, DOCUMENT_BUCKET, type RegistrationFile } from "./registration.shared";
import type { Database } from "@/integrations/supabase/types";

const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const getRegistrationConsent = createServerFn({ method: "GET" }).handler(async () => {
  const url = process.env['SUPABASE_URL'];
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!url || !key) throw new Error("Registration is currently unavailable.");
  const client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => {
    const headers = new Headers(init?.headers);
    if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
    headers.set("apikey", key);
    return fetch(input, { ...init, headers });
  } } });
  setResponseHeader("Cache-Control", "no-store");
  const { data, error } = await registrationDb(client).from("registration_consent_versions").select("*").order("version", { ascending: false }).limit(1).single();
  if (error || !data) throw new Error("Registration is currently unavailable. Please try again later or call (07) 4050 3888.");
  return data;
});

export const startRegistration = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ consent: consentAcceptanceSchema, website: z.string().max(200) }).parse(input))
  .handler(async ({ data }) => {
    if (data.website) throw new Error("Registration could not be started.");
    // Only trust the edge-provided IP, not a caller-controlled X-Forwarded-For header.
    const ip = getRequestHeader("cf-connecting-ip");
    if (!ip || !/^[a-fA-F0-9:.]{3,64}$/.test(ip)) throw new Error("We couldn't verify your connection. Please try the direct registration link or call (07) 4050 3888.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, "0")).join("");
    const hash = await tokenHash(token);
    const { data: allowed, error } = await registrationDb(supabaseAdmin).rpc("registration_start", {
      p_hash: hash, p_ip: ip, p_agent: getRequestHeader("user-agent") ?? "", p_version: data.consent.version, p_name: data.consent.typedName, p_other: data.consent.otherRoles,
    });
    if (error) throw new Error("Couldn't start registration. If the consent wording changed, refresh and review it again.");
    if (!allowed) throw new Error("Too many registration attempts from this connection. Please try again in an hour.");
    setResponseHeader("Cache-Control", "no-store");
    return { token, expiresAt: new Date(Date.now() + 4 * 3600000).toISOString() };
  });

export const prepareRegistrationUpload = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: tokenSchema, file: fileSchema }).parse(input))
  .handler(async ({ data }) => {
    const { db, hash, session, supabaseAdmin } = await checkUploadSession(data.token);
    if (session.candidate_id) throw new Error("This registration has already been submitted.");
    if (data.file.slot.startsWith("document-") && Number(data.file.slot.split("-")[1]) >= 20) throw new Error("Upload no more than 20 supporting documents.");
    const bucket = data.file.type === "video" ? VIDEO_BUCKET : DOCUMENT_BUCKET;
    // Fixed per-session slots prevent unlimited new objects. No overwrite capability is granted.
    const extension = data.file.name.split(".").pop()?.toLowerCase();
    const path = `${hash}/${data.file.slot}.${extension}`;
    const { data: existing, error: lookupError } = await db.from("candidate_registration_files").select("*").eq("token_hash", hash).eq("slot", data.file.slot).maybeSingle();
    if (lookupError) throw new Error("Couldn't prepare the upload.");
    if (existing && existing.path !== path) throw new Error("A different file is already assigned to this upload slot. Start a new registration session to replace it.");
    if (existing && (existing.name !== data.file.name || existing.size !== data.file.size || existing.type !== data.file.type)) throw new Error("This file was already assigned. Return to Privacy and consent and start a new upload session to replace it.");
    const { error } = await db.from("candidate_registration_files").upsert({ slot: data.file.slot, name: data.file.name, mime: data.file.mime, size: data.file.size, type: data.file.type, ...(data.file.duration === undefined ? {} : { duration: data.file.duration }), ...(data.file.expiry === undefined ? {} : { expiry: data.file.expiry }), bucket, path, token_hash: hash, candidate_id: null }, { onConflict: "token_hash,slot", ignoreDuplicates: true });
    if (error) throw new Error("Couldn't prepare the upload.");
    const { data: uploaded } = await supabaseAdmin.storage.from(bucket).info(path);
    if (uploaded) return { bucket, path, uploadToken: null };
    const { data: signed, error: signingError } = await supabaseAdmin.storage.from(bucket).createSignedUploadUrl(path);
    if (signingError || !signed) throw new Error("Couldn't prepare the upload.");
    setResponseHeader("Cache-Control", "no-store");
    return { bucket, path, uploadToken: signed.token };
  });

export const submitRegistration = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ token: tokenSchema, answers: answersSchema, files: z.array(fileSchema).max(24), website: z.string().max(200) }).parse(input))
  .handler(async ({ data }) => {
    if (data.website || !requiredFilesPresent(data.files)) throw new Error("Include your CV and all three videos before submitting.");
    const { db, hash, session, supabaseAdmin } = await checkUploadSession(data.token);
    if (session.candidate_id) return { submitted: true };
    const { data: files, error } = await db.from("candidate_registration_files").select("*").eq("token_hash", hash).in("slot", data.files.map(f => f.slot));
    if (error || !files || files.length !== data.files.length) throw new Error("Some files are missing. Please upload them again.");
    for (const file of files) {
      // Database rows use null for blanks and may return numeric columns as strings.
      const validMetadata = fileSchema.safeParse({ slot: file.slot, name: file.name, mime: file.mime, size: Number(file.size), type: file.type,
        ...(file.duration == null ? {} : { duration: Number(file.duration) }), ...(file.expiry == null ? {} : { expiry: file.expiry }) });
      if (!validMetadata.success) throw new Error("An uploaded file has invalid metadata.");
      const { data: info, error: fileError } = await supabaseAdmin.storage.from(file.bucket).info(file.path);
      if (fileError || !info || info.size !== file.size) throw new Error(`Upload incomplete: ${file.name}. Please try again.`);
      const selected = data.files.find(f => f.slot === file.slot);
      if (!selected || selected.name !== file.name || selected.size !== file.size) throw new Error("The selected files changed. Please upload them again.");
      const { data: validationUrl, error: validationError } = await supabaseAdmin.storage.from(file.bucket).createSignedUrl(file.path, 120);
      if (validationError || !validationUrl) throw new Error("Couldn't verify the uploaded file.");
      if (file.type !== "video") {
        const response = await fetch(validationUrl.signedUrl, { headers: { Range: "bytes=0-15" } });
        if (!response.ok) throw new Error("Couldn't verify the document.");
        const reader = response.body?.getReader();
        if (!reader) throw new Error("Couldn't verify the document.");
        const { value } = await reader.read(); await reader.cancel();
        const bytes = value ?? new Uint8Array();
        const extension = file.name.split(".").pop()?.toLowerCase();
        const matches = extension === "pdf" ? new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-" :
          extension === "docx" ? bytes[0] === 0x50 && bytes[1] === 0x4b :
          extension === "doc" ? bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0 :
          extension === "png" ? bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 :
          bytes[0] === 0xff && bytes[1] === 0xd8;
        if (!matches) throw new Error(`The content of ${file.name} doesn't match its file type. Please upload the original document.`);
      }
      if (file.type === "video") {
        const { Input, UrlSource, ALL_FORMATS } = await import("mediabunny");
        const media = new Input({ source: new UrlSource(validationUrl.signedUrl, { getRetryDelay: () => null }), formats: ALL_FORMATS });
        try {
          const track = await media.getPrimaryVideoTrack();
          const duration = await media.computeDuration(undefined, { skipLiveWait: true });
          if (!track || !Number.isFinite(duration) || duration <= 0 || duration > 120) throw new Error("Videos must contain a playable recording of 2 minutes or less.");
          const { error: metadataError } = await db.from("candidate_registration_files").update({ duration }).eq("token_hash", hash).eq("slot", file.slot);
          if (metadataError) throw new Error("Couldn't verify the video duration.");
        } finally { media.dispose(); }
      }
    }
    const { data: submitted, error: submitError } = await db.rpc("registration_submit", { p_hash: hash, p_answers: data.answers, p_slots: data.files.map(f => f.slot) });
    if (submitError || !submitted) throw new Error("Couldn't submit your registration. Your answers have been kept; please try again.");
    setResponseHeader("Cache-Control", "no-store");
    return { submitted: true };
  });

export const saveRegistrationConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ text: z.string().trim().min(20).max(20000), privacyUrl: z.string().url().max(1000).startsWith("https://") }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error: accessError } = await context.supabase.rpc("is_admin");
    if (accessError || !admin) throw new Error("Only admins can change consent wording.");
    const { data: version, error } = await registrationDb(context.supabase).rpc("registration_save_consent", { p_text: data.text, p_url: data.privacyUrl });
    if (error) throw new Error("Couldn't save the consent wording.");
    return { version };
  });

export const getCandidateRegistration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ candidateId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = registrationDb(context.supabase);
    const results = await Promise.all([
      db.from("candidate_registrations").select("*").eq("candidate_id", data.candidateId).maybeSingle(),
      db.from("candidate_registration_consents").select("*").eq("candidate_id", data.candidateId).maybeSingle(),
      db.from("candidate_registration_files").select("*").eq("candidate_id", data.candidateId),
    ]);
    if (results.some(r => r.error)) throw new Error("Couldn't load the registration.");
    return { registration: results[0].data, consent: results[1].data, files: (results[2].data ?? []) as RegistrationFile[] };
  });

export const getRegistrationFileUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ candidateId: z.string().uuid(), slot: z.string().max(30) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: file, error } = await registrationDb(context.supabase).from("candidate_registration_files").select("*").eq("candidate_id", data.candidateId).eq("slot", data.slot).single();
    if (error || !file) throw new Error("File not found or access denied.");
    const { data: signed, error: signingError } = await context.supabase.storage.from(file.bucket).createSignedUrl(file.path, 300);
    if (signingError || !signed) throw new Error("Couldn't open the file.");
    const publicBase = import.meta.env['VITE_SUPABASE_URL'];
    const signedPath = new URL(signed.signedUrl);
    return { url: `${publicBase}${signedPath.pathname}${signedPath.search}`, name: file.name };
  });

export const analyseRegisteredCandidate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ candidateId: z.string().uuid(), resumeText: z.string().trim().min(1).max(100000) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: registration, error } = await registrationDb(context.supabase).from("candidate_registrations").select("answers").eq("candidate_id", data.candidateId).single();
    if (error || !registration) throw new Error("Registration not found.");
    const { analyzeResume } = await import("./ai.server");
    const analysis = await analyzeResume(data.resumeText, registration.answers);
    const { skills, experience, target_titles, locations, industries, availability } = analysis;
    const profile = { skills, experience, target_titles, locations, industries, availability };
    const { error: saveError } = await context.supabase.from("candidate_profiles").upsert({ candidate_id: data.candidateId, extracted: profile, edited: profile, summary: analysis.summary });
    if (saveError) throw new Error("Couldn't save the analysis.");
    return { headline: analysis.headline };
  });