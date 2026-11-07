import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { createCandidate } from "@/lib/candidates.functions";
import { extractResumeText } from "@/lib/resume-text";
import { btnPrimary, input } from "./bits";

type State = "idle" | "reading" | "analysing" | "error";

export function CandidateNewScreen() {
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState("");

  const submit = async () => {
    if (!file || !consent) return;
    setState("reading");
    setMessage("");
    try {
      const text = await extractResumeText(file);
      if (!text) throw new Error("Couldn't read any text from that file. Try a different PDF or DOCX.");

      setState("analysing");
      const path = `${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { error: upErr } = await supabase.storage.from("resumes").upload(path, file);
      if (upErr) throw new Error("Couldn't store the resume file. Try again.");

      const { id } = await createCandidate({ data: { resumeText: text, resumePath: path, consent } });
      void navigate({ to: "/candidates/$candidateId", params: { candidateId: id } });
    } catch (e) {
      setState("error");
      setMessage(e instanceof Error ? e.message : "That didn't work. Try again.");
    }
  };

  const busy = state === "reading" || state === "analysing";

  return (
    <div className="mt-6 max-w-md">
      <h1 className="text-2xl font-extrabold">New candidate</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Upload the candidate's resume (PDF or DOCX). We'll read it, pull out their skills and target roles, and draft an
        anonymised profile for your review.
      </p>

      <form
        className="mt-6 grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="grid gap-1 text-sm">
          <span className="font-semibold">Resume (PDF or DOCX)</span>
          <input
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className={input}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            required
          />
        </label>

        <label className="flex items-start gap-3 rounded-md border p-3 text-sm">
          <input
            type="checkbox"
            className="mt-1 h-5 w-5"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            required
          />
          <span>
            I confirm this candidate has been <strong>screened</strong> and has <strong>authorised Signature Staff to
            approach employers on their behalf</strong>. This is recorded with my name and the time.
          </span>
        </label>

        <button type="submit" className={btnPrimary} disabled={!file || !consent || busy}>
          {state === "reading" ? "Reading resume…" : state === "analysing" ? "Analysing…" : "Analyse resume"}
        </button>

        {state === "error" && (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            {message}
          </p>
        )}
      </form>
    </div>
  );
}
