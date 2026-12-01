import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Play, Download, FileSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCandidateRegistration, getRegistrationFileUrl, analyseRegisteredCandidate } from "@/lib/registration.functions";
import { QUESTIONNAIRE, STEP_NAMES, VIDEO_QUESTIONS, ALL_FIELDS, authorityExpiry, fieldVisible } from "@/lib/registration.shared";
import { extractResumeText } from "@/lib/resume-text";
import { formatDate, formatTime } from "@/lib/domain/time";

export function CandidateRegistrationSections({ candidateId, onAnalysed }: { candidateId: string; onAnalysed: (headline: string) => void }) {
  const getRegistration = useServerFn(getCandidateRegistration);
  const getUrl = useServerFn(getRegistrationFileUrl);
  const analyse = useServerFn(analyseRegisteredCandidate);
  const { data, error, isLoading } = useQuery({ queryKey: ["registration", candidateId], queryFn: () => getRegistration({ data: { candidateId } }) });
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  async function open(slot: string) {
    setBusy(slot); setProblem("");
    try { const result = await getUrl({ data: { candidateId, slot } }); setUrls(p => ({ ...p, [slot]: result.url })); }
    catch (e) { setProblem(e instanceof Error ? e.message : "Couldn't open file."); }
    finally { setBusy(""); }
  }
  async function analyseCv() {
    setBusy("analyse"); setProblem("");
    try {
      const result = await getUrl({ data: { candidateId, slot: "cv" } });
      const response = await fetch(result.url);
      if (!response.ok) throw new Error("Couldn't download the CV for analysis.");
      const file = new File([await response.blob()], result.name);
      const resumeText = await extractResumeText(file);
      const output = await analyse({ data: { candidateId, resumeText } });
      onAnalysed(output.headline);
    } catch (e) { setProblem(e instanceof Error ? e.message : "Couldn't analyse the CV."); }
    finally { setBusy(""); }
  }
  if (isLoading) return <p className="mt-6 text-muted-foreground">Loading registration…</p>;
  if (error) return <p role="alert" className="mt-6 text-destructive">Couldn't load this registration.</p>;
  if (!data?.registration) return null;
  const { answers } = data.registration;
  const show = (value: unknown) => Array.isArray(value) ? value.join(", ") : String(value || "Not provided");
  const known = new Set(ALL_FIELDS.map(f => f.key));
  const otherAnswers = Object.entries(answers).filter(([key]) => !known.has(key));
  const representation = typeof answers['representation'] === "string" ? answers['representation'] : "";
  // The 90-day authority runs from submission; older registrations (no acknowledgements) have none.
  const expires = Array.isArray(answers['acknowledgements']) ? authorityExpiry(new Date(data.registration.submitted_at)) : "";
  const expired = Boolean(expires) && Date.parse(expires) < Date.now();
  return <section className="mt-6 border-y py-5" aria-labelledby="self-registration">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="self-registration" className="text-xl font-bold">Self-registration</h2><Button className="min-h-11" disabled={Boolean(busy)} onClick={() => void analyseCv()}><FileSearch />{busy === "analyse" ? "Analysing…" : "Analyse CV"}</Button></div>
    {problem && <p role="alert" className="mt-3 text-sm text-destructive">{problem}</p>}
    {(representation || expires) && <div className="mt-4 grid gap-2 rounded-md border-l-4 border-brand-sky bg-secondary p-4 text-sm">
      {representation && <p><span className="font-semibold">Candidate's chosen marketing approach: </span>{representation}</p>}
      {typeof answers['representationNotes'] === "string" && answers['representationNotes'] && <p><span className="font-semibold">Their instructions: </span>{answers['representationNotes']}</p>}
      {expires && <p className={expired ? "font-semibold text-destructive" : ""}>Authority to approach employers {expired ? "expired" : "valid until"} {formatDate(Date.parse(expires))}{typeof answers['authoritySignature'] === "string" ? ` · signed "${answers['authoritySignature']}"` : ""}</p>}
    </div>}
    <details className="mt-4 border-b pb-4"><summary className="min-h-11 cursor-pointer py-2 font-semibold">Questionnaire answers</summary><div className="grid gap-5">{Object.entries(QUESTIONNAIRE).map(([number, fields]) => <section key={number}><h3 className="text-lg font-bold">{STEP_NAMES[Number(number)]}</h3><dl className="mt-2 grid gap-2 sm:grid-cols-2">{fields.filter(field => fieldVisible(field, answers)).map(field => <div key={field.key}><dt className="text-xs font-semibold text-muted-foreground">{field.label}</dt><dd className="whitespace-pre-line break-words text-sm">{Array.isArray(answers[field.key]) ? (answers[field.key] as string[]).join(", ") : answers[field.key] || "Not provided"}</dd></div>)}</dl></section>)}{otherAnswers.length > 0 && <section><h3 className="text-lg font-bold">Answers from the earlier form</h3><dl className="mt-2 grid gap-2 sm:grid-cols-2">{otherAnswers.map(([key, value]) => <div key={key}><dt className="text-xs font-semibold text-muted-foreground">{key}</dt><dd className="whitespace-pre-line break-words text-sm">{show(value)}</dd></div>)}</dl></section>}</div></details>
    <details className="mt-3 border-b pb-4"><summary className="min-h-11 cursor-pointer py-2 font-semibold">Videos</summary><div className="grid gap-4">{data.files.filter(f => f.type === "video").map(file => <section key={file.slot}><h3 className="font-semibold">{VIDEO_QUESTIONS[Number(file.slot.split("-")[1]) - 1]}</h3>{urls[file.slot] && <video src={urls[file.slot]} controls playsInline onError={() => setProblem("This video link may have expired. Open it again to refresh the link.")} className="mt-2 aspect-video w-full rounded-md bg-muted" />}<Button variant="outline" className="mt-2 min-h-11" disabled={Boolean(busy)} onClick={() => void open(file.slot)}><Play />{busy === file.slot ? "Opening…" : urls[file.slot] ? "Refresh video link" : "Play video"}</Button></section>)}</div></details>
    <details className="mt-3 border-b pb-4"><summary className="min-h-11 cursor-pointer py-2 font-semibold">Documents</summary><ul className="grid gap-3">{data.files.filter(f => f.type !== "video").map(file => <li key={file.slot} className="flex flex-wrap items-center justify-between gap-3"><div><p className="break-all text-sm font-medium">{file.name}</p><p className="text-xs text-muted-foreground">{file.type}{file.expiry ? ` · expiry ${formatDate(Date.parse(file.expiry))}` : ""}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" disabled={Boolean(busy)} onClick={() => void open(file.slot)}><Download />Get download link</Button>{urls[file.slot] && <Button asChild variant="secondary" className="min-h-11"><a href={urls[file.slot]} target="_blank" rel="noreferrer" download={file.name}>Open document</a></Button>}</div></li>)}</ul></details>
    <details className="mt-3"><summary className="min-h-11 cursor-pointer py-2 font-semibold">Consent record</summary>{data.consent && <><dl className="grid gap-2 text-sm"><div><dt className="font-semibold">Consent version</dt><dd>{data.consent.version}</dd></div><div><dt className="font-semibold">Typed signature</dt><dd>{data.consent.typed_name}</dd></div><div><dt className="font-semibold">Accepted</dt><dd>{formatDate(Date.parse(data.consent.accepted_at))} at {formatTime(Date.parse(data.consent.accepted_at))}</dd></div><div><dt className="font-semibold">Other suitable roles</dt><dd>{data.consent.other_roles ? "Yes" : "No"}</dd></div></dl><p className="mt-3 whitespace-pre-line text-sm leading-relaxed">{data.consent.text}</p></>}</details>
  </section>;
}