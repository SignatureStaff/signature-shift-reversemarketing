import { useEffect, useState } from "react";
import { getSettings, saveSetting } from "@/lib/employers.functions";
import { AdminOnly } from "./Shell";
import { btn, input } from "./bits";
import { RegistrationSettings } from "./RegistrationSettings";
import { CLOSING_SETTING, DEFAULT_CLOSING, DEFAULT_TONE, OUTREACH_TONES, TONE_SETTING } from "@/lib/outreachTones";

export function SettingsScreen() {
  const [signature, setSignature] = useState("");
  const [state, setState] = useState<"loading" | "idle" | "saving" | "saved" | "error">("loading");
  const [tone, setTone] = useState<string>(DEFAULT_TONE);
  const [closing, setClosing] = useState(DEFAULT_CLOSING);
  const [toneState, setToneState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => {
    void getSettings().then((s) => {
      setSignature(s["email_signature"] ?? "The Signature Staff team\nSignature Staff, Cairns\nhello@signaturestaff.com.au");
      setTone(s[TONE_SETTING] ?? DEFAULT_TONE);
      setClosing(s[CLOSING_SETTING] ?? DEFAULT_CLOSING);
      setState("idle");
    });
  }, []);

  return (
    <AdminOnly>
      <div className="mt-6 max-w-2xl">
        <h1 className="text-2xl font-extrabold">Settings</h1>

        <section className="mt-6">
          <h2 className="text-xl font-bold">Outreach email signature</h2>
          <p className="mt-1 text-sm text-muted-foreground">Added to the end of every drafted outreach email.</p>
          <textarea
            aria-label="Email signature"
            className={`${input} mt-2 min-h-28 py-2`}
            value={signature}
            onChange={(e) => setSignature(e.target.value)}
            disabled={state === "loading"}
          />
          <button
            type="button"
            className={`${btn} mt-2`}
            disabled={state !== "idle" && state !== "saved" && state !== "error"}
            onClick={() => {
              setState("saving");
              void saveSetting({ data: { key: "email_signature", value: signature } })
                .then(() => setState("saved"))
                .catch(() => setState("error"));
            }}
          >
            {state === "saving" ? "Saving…" : state === "saved" ? "Saved" : "Save signature"}
          </button>
          {state === "error" && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              Couldn't save. Try again.
            </p>
          )}
        </section>

        <section className="mt-8">
          <h2 className="text-xl font-bold">Outreach tone and call to action</h2>
          <p className="mt-1 text-sm text-muted-foreground">Recruiters can pick a tone on each draft; this is the default. Drafts never quote a fee or percentage.</p>
          <label className="mt-3 grid gap-1 text-sm font-semibold">Default tone
            <select className={`${input} font-normal`} value={tone} disabled={state === "loading"} onChange={(e) => setTone(e.target.value)}>
              {OUTREACH_TONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
          <label className="mt-3 grid gap-1 text-sm font-semibold">Closing call to action (added word for word before the signature)
            <textarea className={`${input} min-h-20 py-2 font-normal`} value={closing} disabled={state === "loading"} onChange={(e) => setClosing(e.target.value)} />
          </label>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={btn}
              disabled={state === "loading" || toneState === "saving" || !closing.trim()}
              onClick={() => {
                setToneState("saving");
                void Promise.all([
                  saveSetting({ data: { key: TONE_SETTING, value: tone } }),
                  saveSetting({ data: { key: CLOSING_SETTING, value: closing.trim() } }),
                ]).then(() => setToneState("saved")).catch(() => setToneState("error"));
              }}
            >
              {toneState === "saving" ? "Saving…" : toneState === "saved" ? "Saved" : "Save tone settings"}
            </button>
            <button type="button" className="text-sm underline" onClick={() => setClosing(DEFAULT_CLOSING)}>Reset wording</button>
          </div>
          {toneState === "error" && <p role="alert" className="mt-2 text-sm text-destructive">Couldn't save. Try again.</p>}
        </section>

        <RegistrationSettings />

      </div>
    </AdminOnly>
  );
}
