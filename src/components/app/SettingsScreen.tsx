import { useEffect, useState } from "react";
import { getSettings, saveSetting } from "@/lib/employers.functions";
import { AdminOnly } from "./Shell";
import { btn, input } from "./bits";

export function SettingsScreen() {
  const [signature, setSignature] = useState("");
  const [state, setState] = useState<"loading" | "idle" | "saving" | "saved" | "error">("loading");

  useEffect(() => {
    void getSettings({ data: {} }).then((s) => {
      setSignature(s["email_signature"] ?? "The Signature Staff team\nSignature Staff, Cairns\nhello@signaturestaff.com.au");
      setState("idle");
    });
  }, []);

  return (
    <AdminOnly>
      <div className="mt-6 max-w-md">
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
          <h2 className="text-xl font-bold">Adzuna job search</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Advertised roles are searched through Adzuna (Australia). The App ID and App Key are stored as backend
            secrets — if searches say Adzuna isn't connected, ask Jack to add them in the project settings.
          </p>
        </section>
      </div>
    </AdminOnly>
  );
}
