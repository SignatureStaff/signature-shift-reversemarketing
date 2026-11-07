import { useState } from "react";
import { useApp } from "@/lib/app/context";
import { AUDIT_ISSUES } from "@/lib/domain/types";
import { formatClock } from "@/lib/domain/time";
import { AdminOnly } from "./Shell";
import { Chip, Empty, btn, btnPrimary, input } from "./bits";

const ISSUE_HINT: Record<string, string> = {
  "NSW competency card": "NSW-only card; needs a Queensland RSA",
  "Victorian RSA": "Victorian liquor board RSA isn't valid in Queensland",
  "Unaccredited provider": "e.g. Crystal Brook Campus food safety",
  Other: "Say what's wrong in the note",
};

export function AuditScreen() {
  return (
    <AdminOnly>
      <Audit />
    </AdminOnly>
  );
}

function Audit() {
  const { data, addFlag, endFlag, setClearance } = useApp();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [issue, setIssue] = useState<string>(AUDIT_ISSUES[0]);
  const [note, setNote] = useState("");
  if (!data) return null;

  const app = data.workers.filter((w) => w.source === "app" && w.status !== "NOT_FOUND");
  const matches = q.trim().length >= 2 ? app.filter((w) => `${w.first_name} ${w.last_name}`.toLowerCase().includes(q.trim().toLowerCase())) : [];
  const w = app.find((x) => x.worker_id === selected);
  const flags = data.flags.filter((f) => f.worker_id === selected);
  const clearance = data.clearances.find((c) => c.worker_id === selected);

  return (
    <div>
      <h1 className="mt-4 text-3xl font-extrabold">Audit and clearances</h1>
      <label className="mt-3 block text-sm font-medium" htmlFor="audit-search">
        Search a worker by name
      </label>
      <input id="audit-search" className={`${input} mt-1`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type at least 2 letters" />
      {matches.length > 0 && (
        <ul className="mt-2 divide-y rounded-md border">
          {matches.slice(0, 20).map((m) => (
            <li key={m.worker_id}>
              <button type="button" className="min-h-11 w-full px-3 text-left hover:bg-accent" onClick={() => setSelected(m.worker_id)}>
                {m.first_name} {m.last_name} <span className="text-sm text-muted-foreground">· {m.region}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && !matches.length && (
        <div className="mt-2">
          <Empty>No worker matches that name.</Empty>
        </div>
      )}

      {w && (
        <div className="mt-5 rounded-lg border bg-card p-4">
          <h2 className="text-lg font-semibold">
            {w.first_name} {w.last_name}
          </h2>
          <h3 className="mt-3 font-medium">Audit flags</h3>
          {!flags.length && <p className="text-sm text-muted-foreground">No flags.</p>}
          <ul className="mt-1 space-y-2">
            {flags.map((f) => (
              <li key={f.id} className="rounded-md border p-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{f.issue}</span>
                  <Chip tone={f.active ? "warn" : "plain"}>{f.active ? "Active" : "Ended"}</Chip>
                </div>
                {f.note && <p>{f.note}</p>}
                <p className="text-muted-foreground">
                  Flagged by {f.flagged_by ?? "someone"}, {formatClock(Date.parse(f.flagged_at), data.now)}
                </p>
                {f.active && (
                  <button type="button" className={`${btn} mt-2`} onClick={() => endFlag(f.id)}>
                    End flag
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-3 grid gap-2">
            <label className="text-sm font-medium" htmlFor="issue">
              Add a flag
            </label>
            <select id="issue" className={input} value={issue} onChange={(e) => setIssue(e.target.value)}>
              {AUDIT_ISSUES.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">{ISSUE_HINT[issue]}</p>
            <input className={input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Note" />
            <button
              type="button"
              className={btnPrimary}
              onClick={() => {
                addFlag(w.worker_id, issue, note);
                setNote("");
              }}
            >
              Add flag
            </button>
          </div>

          <h3 className="mt-5 font-medium">Clearances</h3>
          <label className="mt-2 flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={!!clearance?.ccc_cleared}
              onChange={(e) => setClearance(w.worker_id, { ccc_cleared: e.target.checked })}
            />
            Convention Centre cleared (every document current and on file)
          </label>
          <label className="mt-2 block text-sm" htmlFor="rsa">
            RSA or RMLV expiry
          </label>
          <input
            id="rsa"
            type="date"
            className={`${input} mt-1`}
            value={clearance?.rsa_or_rmlv_expiry ?? ""}
            onChange={(e) => setClearance(w.worker_id, { rsa_or_rmlv_expiry: e.target.value || null })}
          />
          {clearance?.updated_by && (
            <p className="mt-2 text-xs text-muted-foreground">
              Last changed by {clearance.updated_by}, {formatClock(Date.parse(clearance.updated_at), data.now)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
