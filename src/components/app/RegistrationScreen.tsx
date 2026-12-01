import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight, Check, ShieldCheck, FileText, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { getRegistrationConsent, startRegistration, prepareRegistrationUpload, submitRegistration } from "@/lib/registration.functions";
import { STEP_NAMES, QUESTIONNAIRE, AUTHORITY_FIELDS, AUTHORITY_DAYS, VIDEO_STEP, DOCUMENT_STEP, REVIEW_STEP, authorityExpiry, consentAcceptanceSchema, validateAnswers, fileSchema, fieldVisible, requiredFilesPresent, type Answers, type ConsentVersion, type FileMetadata, type Field } from "@/lib/registration.shared";
import { loadRegistrationProgress, saveRegistrationProgress, clearRegistrationProgress } from "@/lib/registration-session";
import { RegistrationVideo } from "./RegistrationVideo";
import { input } from "./bits";

type SavedFile = { file: File; metadata: FileMetadata };
type Progress = { answers: Answers; agreed: boolean; typedName: string; otherRoles: boolean; step: number; files: SavedFile[]; token: string; expiresAt: string; consentVersion: number };
const empty: Progress = { answers: {}, agreed: false, typedName: "", otherRoles: false, step: 0, files: [], token: "", expiresAt: "", consentVersion: 0 };

export function RegistrationScreen() {
  const [progress, setProgress] = useState<Progress>(empty);
  const [consent, setConsent] = useState<ConsentVersion | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState("");
  const [done, setDone] = useState(false);
  const [website, setWebsite] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const getConsent = useServerFn(getRegistrationConsent);
  const start = useServerFn(startRegistration);
  const prepareUpload = useServerFn(prepareRegistrationUpload);
  const submit = useServerFn(submitRegistration);
  useEffect(() => {
    let live = true;
    void loadRegistrationProgress<Progress>().then(saved => {
      if (live && saved) setProgress(saved.token && saved.agreed && Date.parse(saved.expiresAt) > Date.now() ? saved : { ...saved, step: 0, token: "" });
    }).catch(() => { if (live) setProblem("Your browser can't save progress. Keep this page open until you submit."); }).finally(() => { if (live) setLoaded(true); });
    void getConsent().then(wording => { if (live) setConsent(wording); }).catch(e => { if (live) setProblem(e instanceof Error ? e.message : "Registration is currently unavailable."); });
    return () => { live = false; };
  }, [getConsent]);
  useEffect(() => {
    if (!loaded || done) return;
    const timer = setTimeout(() => { void saveRegistrationProgress(progress).catch(() => setProblem("Your browser couldn't save progress. Keep this page open until you submit.")); }, 250);
    return () => clearTimeout(timer);
  }, [progress, loaded, done]);
  useEffect(() => { if (loaded) heading.current?.focus(); }, [progress.step]);

  function update(key: string, value: string | string[]) { setProgress(p => ({ ...p, answers: { ...p.answers, [key]: value } })); }
  function saveFile(file: File, metadata: FileMetadata) {
    const valid = fileSchema.safeParse(metadata);
    if (!valid.success) { setProblem(valid.error.issues[0]?.message ?? "Choose a valid file."); return; }
    setProblem(""); setProgress(p => ({ ...p, files: [...p.files.filter(f => f.metadata.slot !== metadata.slot), { file, metadata: valid.data }] }));
  }
  async function continueStep() {
    setProblem("");
    if (progress.step === 0) {
      const accepted = consentAcceptanceSchema.safeParse({ agreed: progress.agreed, typedName: progress.typedName, otherRoles: progress.otherRoles, version: consent?.version });
      if (!consent || !accepted.success) { setProblem("Please read and agree to the consent wording, then type your full name."); return; }
      // Start an upload authorisation only after consent, snapshotting the wording/version.
      if (!progress.token || Date.parse(progress.expiresAt) <= Date.now() || progress.consentVersion !== consent.version) {
        setBusy(true);
        try { const session = await start({ data: { consent: accepted.data, website } }); setProgress(p => ({ ...p, token: session.token, expiresAt: session.expiresAt, consentVersion: consent.version, step: 1 })); }
        catch (e) { setProblem(e instanceof Error ? e.message : "Couldn't continue."); }
        finally { setBusy(false); }
        return;
      }
    } else if (progress.step < VIDEO_STEP) {
      const error = validateAnswers(progress.answers, progress.step); if (error) { setProblem(error); return; }
    } else if (progress.step === VIDEO_STEP && ![1, 2, 3].every(n => progress.files.some(f => f.metadata.slot === `video-${n}`))) { setProblem("Save all three video answers before continuing."); return; }
    else if (progress.step === DOCUMENT_STEP && !progress.files.some(f => f.metadata.slot === "cv")) { setProblem("Upload your CV before continuing."); return; }
    setProgress(p => ({ ...p, step: Math.min(REVIEW_STEP, p.step + 1) }));
  }
  async function send() {
    const error = validateAnswers(progress.answers);
    if (error || !requiredFilesPresent(progress.files.map(f => f.metadata))) { setProblem(error ?? "Your CV and all three video answers are required."); return; }
    if (!progress.token || Date.parse(progress.expiresAt) <= Date.now()) { setProgress(p => ({ ...p, step: 0, token: "" })); setProblem("Your upload session expired. Please accept the consent again; your answers and files have been kept."); return; }
    setBusy(true); setProblem("");
    try {
      for (let i = 0; i < progress.files.length; i++) {
        const selected = progress.files[i];
        if (!selected) continue;
        setStatus(`Uploading ${i + 1} of ${progress.files.length}: ${selected.file.name}`);
        const target = await prepareUpload({ data: { token: progress.token, file: selected.metadata } });
        if (target.uploadToken) {
          const { error: uploadError } = await supabase.storage.from(target.bucket).uploadToSignedUrl(target.path, target.uploadToken, selected.file, { contentType: selected.file.type || "application/octet-stream" });
          if (uploadError) throw new Error(`Couldn't upload ${selected.file.name}. Your answers have been kept; please try again.`);
        }
      }
      setStatus("Submitting your registration…");
      await submit({ data: { token: progress.token, answers: progress.answers, files: progress.files.map(f => f.metadata), website } });
      setDone(true); await clearRegistrationProgress().catch(() => { /* Submission succeeded; storage cleanup must not show a failure. */ });
    } catch (e) { setProblem(e instanceof Error ? e.message : "Couldn't submit your registration."); }
    finally { setBusy(false); setStatus(""); }
  }
  const step = progress.step;
  return <div className="min-h-screen bg-background text-foreground">
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-5 py-5">
        <a href="https://www.signaturestaff.com.au" target="_blank" rel="noreferrer" aria-label="Signature Staff website"><img src="/brand/signature-staff-logo.png" alt="Signature Staff" width="180" height="42" className="h-10 w-auto" /></a>
        <span className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="size-5 text-brand-sky" />Free candidate service</span>
      </div>
    </header>
    <main className="mx-auto max-w-3xl px-5 py-8 sm:py-10">
      <p className="text-sm font-semibold uppercase text-muted-foreground">Candidate Marketing Profile</p>
      <h1 className="mt-1 font-display text-4xl font-bold">{done ? "Thank you for registering" : "Your next opportunity starts here"}</h1>
      {done ? <div className="mt-6 border-t pt-6"><Check className="size-10 text-brand-sky" /><p className="mt-3 text-lg">Your registration has been received. A Signature Staff recruiter will review your information and be in touch.</p><p className="mt-3 text-muted-foreground">Nothing is shared with employers until our team reviews your profile.</p></div> : <>
        <div className="mt-6 flex items-center justify-between gap-3 text-sm"><span>Step {step + 1} of {STEP_NAMES.length}</span><span className="text-muted-foreground">{STEP_NAMES[step]}</span></div>
        <progress aria-label="Registration progress" max={STEP_NAMES.length} value={step + 1} className="registration-progress mt-2 h-2 w-full" />
        <h2 ref={heading} tabIndex={-1} className="mt-8 text-2xl font-bold outline-none">{STEP_NAMES[step]}</h2>
        <form onSubmit={e => { e.preventDefault(); if (step === REVIEW_STEP) void send(); else void continueStep(); }} className="mt-5">
          <div className="absolute -left-[10000px]" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} /></label></div>
          {step === 0 && <div className="grid gap-5">
            {!consent ? (!problem && <p role="status" className="text-muted-foreground">Loading consent wording…</p>) : <>
              <div className="whitespace-pre-line border-l-4 border-brand-sky bg-secondary p-5 text-sm leading-relaxed">{consent.text}</div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><a className="font-semibold underline" href={consent.privacy_url} target="_blank" rel="noreferrer">Privacy Policy ↗</a><span className="text-muted-foreground">Consent version {consent.version}</span></div>
              <label className="flex min-h-11 items-start gap-3"><input type="checkbox" className="mt-1 size-5 accent-primary" checked={progress.agreed} onChange={e => setProgress(p => ({ ...p, agreed: e.target.checked, token: "" }))} /><span>I have read and agree to the above</span></label>
              <label className="grid gap-2 text-sm font-semibold">Type your full name as your signature<input className={input} autoComplete="name" maxLength={200} value={progress.typedName} onChange={e => setProgress(p => ({ ...p, typedName: e.target.value, token: "" }))} required /></label>
              <label className="flex min-h-11 items-start gap-3"><input type="checkbox" className="mt-1 size-5 accent-primary" checked={progress.otherRoles} onChange={e => setProgress(p => ({ ...p, otherRoles: e.target.checked, token: "" }))} /><span>I'm happy to be contacted about other suitable roles.</span></label>
            </>}
          </div>}
          {step >= 1 && step < VIDEO_STEP && <div className="grid gap-5 sm:grid-cols-2">
            {(QUESTIONNAIRE[step] ?? []).filter(field => fieldVisible(field, progress.answers)).map(field => <QuestionField key={field.key} field={field} value={progress.answers[field.key]} onChange={value => update(field.key, value)} />)}
          </div>}
          {step === VIDEO_STEP && <div className="grid gap-5">
            {([1, 2, 3] as const).map(number => <RegistrationVideo key={number} number={number} file={progress.files.find(f => f.metadata.slot === `video-${number}`)?.file} onBusy={setRecording} onSave={(file, duration) => saveFile(file, { slot: `video-${number}`, name: file.name, mime: file.type, size: file.size, duration, type: "video" })} />)}
          </div>}
          {step === DOCUMENT_STEP && <div className="grid gap-6">
            <label className="grid gap-3 rounded-lg border border-dashed bg-card p-5 text-sm font-semibold"><span className="flex items-center gap-2"><FileText className="size-5" />CV * — PDF or Word, up to 20 MB</span><input aria-label="Upload CV" type="file" accept=".pdf,.doc,.docx" onChange={e => { const file = e.target.files?.[0]; if (file) saveFile(file, { slot: "cv", name: file.name, mime: file.type, size: file.size, type: "cv" }); }} />{progress.files.find(f => f.metadata.slot === "cv")?.file.name}</label>
            <label className="grid gap-3 rounded-lg border border-dashed bg-card p-5 text-sm font-semibold">Certifications, licences or other documents (optional)<input aria-label="Upload supporting documents" type="file" multiple accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" onChange={e => {
              const documents = Array.from(e.target.files ?? []);
              setProgress(p => {
                const existing = p.files.filter(f => f.metadata.slot.startsWith("document-"));
                if (documents.length + existing.length > 20) { setProblem("Upload no more than 20 supporting documents."); return p; }
                const all = [...p.files];
                for (const file of documents) {
                  const slot = Array.from({ length: 20 }, (_, n) => `document-${n}`).find(key => !all.some(f => f.metadata.slot === key));
                  if (!slot) continue;
                  const metadata = fileSchema.safeParse({ slot, name: file.name, mime: file.type, size: file.size, type: "other" });
                  if (!metadata.success) { setProblem(metadata.error.issues[0]?.message ?? "Invalid document."); continue; }
                  all.push({ file, metadata: metadata.data });
                }
                return { ...p, files: all };
              }); e.target.value = "";
            }} /><span className="font-normal text-muted-foreground">PDF, Word, JPG or PNG · 20 MB per file · up to 20 files</span></label>
            {progress.files.filter(f => f.metadata.slot.startsWith("document-")).map(saved => <div key={saved.metadata.slot} className="grid gap-3 border-b pb-4 sm:grid-cols-2"><p className="break-all font-medium sm:col-span-2">{saved.file.name}</p><label className="grid gap-1 text-sm">Document type<select aria-label={`Type for ${saved.file.name}`} className={input} value={saved.metadata.type} onChange={e => { const type = e.target.value as "certification" | "licence" | "other"; setProgress(p => ({ ...p, files: p.files.map(f => f.metadata.slot === saved.metadata.slot ? { ...f, metadata: { ...f.metadata, type } } : f) })); }}><option value="certification">Certification</option><option value="licence">Licence</option><option value="other">Other</option></select></label><label className="grid gap-1 text-sm">Expiry date (optional)<input className={input} type="date" value={saved.metadata.expiry ?? ""} onChange={e => setProgress(p => ({ ...p, files: p.files.map(f => f.metadata.slot === saved.metadata.slot ? { ...f, metadata: { ...f.metadata, expiry: e.target.value || undefined } } : f) }))} /></label><Button variant="ghost" type="button" className="min-h-11 justify-self-start" onClick={() => setProgress(p => ({ ...p, files: p.files.filter(f => f.metadata.slot !== saved.metadata.slot) }))}><Trash2 />Remove document</Button></div>)}
          </div>}
          {step === REVIEW_STEP && <div className="grid gap-6">
            <section className="border-b pb-4"><div className="flex items-center justify-between gap-3"><h3 className="text-lg font-bold">Privacy and consent</h3><Button variant="link" type="button" className="min-h-11" onClick={() => setProgress(p => ({ ...p, step: 0 }))}>Edit</Button></div><p className="text-sm">Signed by {progress.typedName} · version {progress.consentVersion}</p><p className="text-sm text-muted-foreground">Other suitable roles: {progress.otherRoles ? "Yes" : "No"}</p></section>
            {Object.entries(QUESTIONNAIRE).map(([number, fields]) => <section key={number} className="border-b pb-4"><div className="flex items-center justify-between gap-3"><h3 className="text-lg font-bold">{STEP_NAMES[Number(number)]}</h3><Button variant="link" type="button" className="min-h-11" onClick={() => setProgress(p => ({ ...p, step: Number(number) }))}>Edit</Button></div><dl className="mt-2 grid gap-3">{fields.filter(f => fieldVisible(f, progress.answers)).map(field => <div key={field.key}><dt className="text-xs font-semibold text-muted-foreground">{field.label}</dt><dd className="whitespace-pre-line break-words text-sm">{Array.isArray(progress.answers[field.key]) ? (progress.answers[field.key] as string[]).join(", ") : progress.answers[field.key] || "Not provided"}</dd></div>)}</dl></section>)}
            {[VIDEO_STEP, DOCUMENT_STEP].map(number => <section key={number} className="border-b pb-4"><div className="flex items-center justify-between gap-3"><h3 className="text-lg font-bold">{STEP_NAMES[number]}</h3><Button variant="link" type="button" className="min-h-11" onClick={() => setProgress(p => ({ ...p, step: number }))}>Edit</Button></div><ul className="grid gap-2 text-sm">{progress.files.filter(f => number === VIDEO_STEP ? f.metadata.type === "video" : f.metadata.type !== "video").map(f => <li key={f.metadata.slot} className="break-all">{f.file.name} · {f.metadata.type}{f.metadata.expiry ? ` · expires ${f.metadata.expiry}` : ""}</li>)}</ul></section>)}
            <section className="grid gap-4 rounded-lg border-l-4 border-brand-sky bg-secondary p-5" aria-labelledby="authority-heading">
              <h3 id="authority-heading" className="text-lg font-bold">Candidate authority and acknowledgement</h3>
              <p className="text-sm text-muted-foreground">Please tick each statement. This authority is valid for {AUTHORITY_DAYS} days, until {authorityExpiry(new Date())}.</p>
              {AUTHORITY_FIELDS.map(field => <QuestionField key={field.key} field={field} value={progress.answers[field.key]} onChange={value => update(field.key, value)} stacked />)}
            </section>
          </div>}
          {problem && <p role="alert" className="mt-5 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">{problem}</p>}
          {status && <p role="status" className="mt-4 text-sm">{status}</p>}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-5">
            <Button type="button" variant="outline" className="min-h-11" disabled={step === 0 || busy || recording} onClick={() => { setProblem(""); setProgress(p => ({ ...p, step: p.step - 1 })); }}><ArrowLeft />Back</Button>
            <Button type="submit" className="min-h-11" disabled={busy || recording || !loaded || !consent || (step === 0 && !progress.agreed)}>{busy ? "Please wait…" : step === REVIEW_STEP ? "Submit registration" : "Continue"}<ArrowRight /></Button>
          </div>
        </form>
      </>}
    </main>
    <footer className="mx-auto max-w-3xl border-t px-5 py-6 text-sm text-muted-foreground">Signature Staff · Cairns<br /><a href="tel:0740503888" className="inline-block py-2">(07) 4050 3888</a> · <a href="mailto:info@signaturestaff.com.au" className="inline-block py-2">info@signaturestaff.com.au</a></footer>
  </div>;
}

function QuestionField({ field, value, onChange, stacked = false }: { field: Field; value: string | string[] | undefined; onChange: (value: string | string[]) => void; stacked?: boolean }) {
  const label = <>{field.label}{field.required ? " *" : ""}</>;
  const hint = field.hint && <span className="text-sm font-normal text-muted-foreground">{field.hint}</span>;
  if (field.type === "multi" || field.type === "radio") {
    const chosen = Array.isArray(value) ? value : value ? [value] : [];
    const long = stacked || field.type === "radio";
    return <fieldset className="grid gap-1 sm:col-span-2"><legend className="text-sm font-semibold">{label}</legend>{hint}
      <div className={`mt-2 ${long ? "grid gap-2" : "flex flex-wrap gap-2"}`}>{field.options?.map(option => <label key={option} className="flex min-h-11 items-start gap-3 rounded-md border bg-card px-3 py-2.5 text-sm">
        <input type={field.type === "radio" ? "radio" : "checkbox"} name={field.key} className="mt-0.5 size-4 shrink-0 accent-primary" checked={chosen.includes(option)}
          onChange={e => onChange(field.type === "radio" ? option : e.target.checked ? [...chosen, option] : chosen.filter(v => v !== option))} />
        <span>{option}</span></label>)}</div></fieldset>;
  }
  const long = field.type === "textarea" || field.type === "companies";
  return <label className={`grid gap-2 text-sm font-semibold ${long || stacked ? "sm:col-span-2" : ""}`}>
    <span>{label}</span>{hint}
    {field.type === "select" ? <select className={input} required={field.required} value={String(value ?? "")} onChange={e => onChange(e.target.value)}><option value="">Choose…</option>{field.options?.map(option => <option key={option}>{option}</option>)}</select>
      : long ? <textarea className={`${input} min-h-28 py-3 font-normal`} required={field.required} maxLength={4000} value={Array.isArray(value) ? value.join("\n") : value ?? ""} placeholder={field.type === "companies" ? "One company per line" : undefined} onChange={e => onChange(e.target.value)} />
      : <input className={`${input} font-normal`} type={field.type ?? "text"} required={field.required} maxLength={200} autoComplete={field.key === "authoritySignature" ? "name" : undefined} value={String(value ?? "")} onChange={e => onChange(e.target.value)} />}
  </label>;
}
