import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { getRegistrationConsent, saveRegistrationConsent } from "@/lib/registration.functions";
import { CopyButton, input } from "./bits";

export function RegistrationSettings() {
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [privacyUrl, setPrivacyUrl] = useState("");
  const [version, setVersion] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const fetchConsent = useServerFn(getRegistrationConsent);
  const saveConsent = useServerFn(saveRegistrationConsent);
  useEffect(() => {
    setUrl(`${window.location.origin}/register`);
    void fetchConsent().then(c => { setText(c.text); setPrivacyUrl(c.privacy_url); setVersion(c.version); }).catch(e => setProblem(e instanceof Error ? e.message : "Couldn't load consent wording."));
  }, [fetchConsent]);
  const snippet = `<iframe src="${url}" title="Signature Staff candidate registration" width="100%" height="1000" style="border:0" allow="camera; microphone" loading="lazy"></iframe>`;
  return <>
    <section className="mt-8" aria-labelledby="registration-share">
      <h2 id="registration-share" className="text-xl font-bold">Share registration</h2>
      <div className="mt-3 rounded-lg border bg-card p-4">
        <p className="text-sm font-semibold">Direct registration link</p><p className="mt-1 break-all text-sm text-muted-foreground">{url}</p><CopyButton className="mt-2 min-h-11" text={url} label="Copy registration link" />
        <label className="mt-4 grid gap-2 text-sm font-semibold">Website embed snippet<textarea className={`${input} min-h-32 py-2 font-mono text-xs`} readOnly value={snippet} /></label><CopyButton className="mt-2 min-h-11" text={snippet} label="Copy iframe snippet" />
      </div>
    </section>
    <section className="mt-8" aria-labelledby="registration-consent">
      <h2 id="registration-consent" className="text-xl font-bold">Registration privacy and consent</h2>
      <p className="mt-1 text-sm text-muted-foreground">{version ? `Current version ${version}. Each save creates a new version; previous agreements are kept unchanged.` : "Loading consent wording…"}</p>
      <p className="mt-3 text-sm text-muted-foreground">Review the wording before sharing registration: the default consent says the brief has no name, while the existing public profile shows first name only.</p>
      <form className="mt-4 grid gap-3" onSubmit={e => {
        e.preventDefault(); setBusy(true); setSaved(false); setProblem("");
        void saveConsent({ data: { text, privacyUrl } }).then(result => { setVersion(result.version); setSaved(true); }).catch(error => setProblem(error instanceof Error ? error.message : "Couldn't save consent wording.")).finally(() => setBusy(false));
      }}>
        <label className="grid gap-1 text-sm font-semibold">Consent text<textarea className={`${input} min-h-96 py-3 font-normal`} value={text} maxLength={20000} required disabled={!version || busy} onChange={e => { setText(e.target.value); setSaved(false); }} /></label>
        <label className="grid gap-1 text-sm font-semibold">Privacy Policy URL<input className={input} type="url" required value={privacyUrl} maxLength={1000} disabled={!version || busy} onChange={e => { setPrivacyUrl(e.target.value); setSaved(false); }} /></label>
        <Button type="submit" className="min-h-11 justify-self-start" disabled={!version || busy}>{busy ? "Saving…" : "Save new consent version"}</Button>
        {saved && <p role="status" className="text-sm">Consent version {version} saved.</p>}
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      </form>
    </section>
  </>;
}