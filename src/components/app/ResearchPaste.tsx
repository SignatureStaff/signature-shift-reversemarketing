import { useMemo, useState } from "react";
import { addResearchResults } from "@/lib/employers.functions";
import {
  contactLine,
  parseResearchReply,
  retryMessage,
  screenReply,
  type DncEntry,
  type ScreenedEmployer,
} from "@/lib/outreachResearch.shared";
import { btn, copyText, input, Chip } from "./bits";

function SourceLinks({ links }: { links: [string, string][] }) {
  const shown = links.filter(([, url]) => url);
  if (!shown.length) return null;
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      {shown.map(([label, url]) =>
        /^https?:\/\//i.test(url) ? (
          <a
            key={label}
            href={url}
            target="_blank"
            rel="noreferrer"
            className="text-brand-navy underline dark:text-brand-sky"
          >
            {label}
          </a>
        ) : (
          <span key={label} className="text-muted-foreground">
            {label}: {url}
          </span>
        ),
      )}
    </span>
  );
}

function Row({ row }: { row: ScreenedEmployer }) {
  return (
    <span className="grid gap-1">
      <span className="flex flex-wrap items-center gap-2">
        <strong>{row.employer_name}</strong>
        {row.is_existing_client && <Chip tone="good">Existing client</Chip>}
        {row.needs_contact && <Chip tone="warn">Needs contact</Chip>}
      </span>
      {contactLine(row.contact) && <span>To: {contactLine(row.contact)}</span>}
      {row.reason && <span className="text-muted-foreground">{row.reason}</span>}
      {row.personalisation_note && (
        <span className="text-muted-foreground">Opening hook: {row.personalisation_note}</span>
      )}
      {row.flags.length > 0 && (
        <ul className="list-disc pl-5 text-amber-900 dark:text-amber-200">
          {row.flags.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      <SourceLinks
        links={[
          ["Website or ad", row.employer_url],
          ["Contact source", row.contact.source_url],
          ["Hook source", row.personalisation_source_url],
        ]}
      />
    </span>
  );
}

export { SourceLinks };

/** Paste Claude's JSON reply, review the screened employers, then save the kept ones. */
export function ResearchPaste({
  candidateId,
  entries,
  signature,
  busy,
  act,
  onAdded,
}: {
  candidateId: string;
  entries: DncEntry[];
  signature: string;
  busy: string | null;
  act: (key: string, fn: () => Promise<unknown>, ok?: string) => Promise<void>;
  onAdded: (message: string) => void;
}) {
  const [pasted, setPasted] = useState("");
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [retryUsed, setRetryUsed] = useState(false);
  const [copied, setCopied] = useState<"idle" | "ok" | "fail">("idle");
  const parsed = useMemo(() => (pasted.trim() ? parseResearchReply(pasted) : null), [pasted]);
  const screened = useMemo(
    () => (parsed?.ok ? screenReply(parsed.reply, entries) : null),
    [parsed, entries],
  );
  const keep = screened ? screened.rows.map((_, i) => i).filter((i) => !skip.has(i)) : [];
  const reset = () => {
    setPasted("");
    setSkip(new Set());
    setRetryUsed(false);
    setCopied("idle");
  };
  const excluded = screened ? screened.claudeExcluded + screened.employersExcluded : 0;

  return (
    <div className="mt-4 rounded-md border p-3">
      <label className="grid gap-1 text-sm">
        <span className="font-semibold">Paste Claude's reply</span>
        <textarea
          className={`${input} min-h-28 py-2 font-mono text-xs`}
          placeholder="Paste the whole reply, including the ```json block"
          value={pasted}
          onChange={(e) => {
            setPasted(e.target.value);
            setSkip(new Set());
          }}
        />
      </label>

      {parsed && !parsed.ok && (
        <div
          role="alert"
          className="mt-3 grid gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm"
        >
          {retryUsed ? (
            <p>
              Claude's reply still can't be used after one retry ({parsed.error}) Start a new search
              with "Find employers with Claude", or add employers manually.
            </p>
          ) : (
            <>
              <p>{parsed.error}</p>
              <p>
                Copy the correction, paste it into the same Claude chat, then paste Claude's new
                reply here in place of this one.
              </p>
              <div>
                <button
                  type="button"
                  className={btn}
                  onClick={async () => {
                    const ok = await copyText(retryMessage(parsed.error));
                    setCopied(ok ? "ok" : "fail");
                    if (ok) setRetryUsed(true);
                  }}
                >
                  {copied === "fail" ? "Couldn't copy, try again" : "Copy correction for Claude"}
                </button>
              </div>
            </>
          )}
          <div>
            <button type="button" className={btn} onClick={reset}>
              Clear
            </button>
          </div>
        </div>
      )}

      {screened && (
        <>
          <p role="status" className="mt-3 text-sm">
            {screened.rows.length} employer{screened.rows.length === 1 ? "" : "s"} found ·{" "}
            {screened.rows.filter((r) => r.needs_contact).length} need a contact
            {excluded > 0 && ` · ${excluded} excluded by the do-not-contact list`}
            {screened.contactsExcluded > 0 &&
              ` · ${screened.contactsExcluded} contact${screened.contactsExcluded === 1 ? "" : "s"} removed (do-not-contact list)`}
          </p>
          {screened.rows.length > 0 && (
            <ul className="mt-3 grid gap-3">
              {screened.rows.map((r, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    aria-label={`Keep ${r.employer_name}`}
                    checked={!skip.has(i)}
                    onChange={() => {
                      const next = new Set(skip);
                      if (next.has(i)) next.delete(i);
                      else next.add(i);
                      setSkip(next);
                    }}
                  />
                  <Row row={r} />
                </li>
              ))}
            </ul>
          )}
          {screened.notes.length > 0 && (
            <div className="mt-3 text-sm">
              <p className="font-semibold">Check before outreach</p>
              <ul className="list-disc pl-5 text-muted-foreground">
                {screened.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={btn}
              disabled={busy !== null || keep.length === 0}
              onClick={() =>
                void act("paste", () =>
                  addResearchResults({
                    data: { candidateId, reply: pasted, keep, dncSignature: signature },
                  }).then((r) => {
                    reset();
                    const parts = [`Added ${r.added} employer${r.added === 1 ? "" : "s"}`];
                    if (r.needsContact)
                      parts.push(
                        `${r.needsContact} need${r.needsContact === 1 ? "s" : ""} a contact`,
                      );
                    const total = r.claudeExcluded + r.employersExcluded;
                    if (total) parts.push(`${total} excluded by the do-not-contact list`);
                    if (r.contactsExcluded)
                      parts.push(
                        `${r.contactsExcluded} contact${r.contactsExcluded === 1 ? "" : "s"} removed (do-not-contact list)`,
                      );
                    if (r.failed.length) parts.push(`${r.failed.length} couldn't be saved`);
                    onAdded(`${parts.join(" · ")}.`);
                  }),
                )
              }
            >
              {busy === "paste"
                ? "Adding…"
                : `Add ${keep.length} kept employer${keep.length === 1 ? "" : "s"}`}
            </button>
            <button type="button" className={btn} onClick={reset}>
              Discard all
            </button>
          </div>
        </>
      )}
    </div>
  );
}
