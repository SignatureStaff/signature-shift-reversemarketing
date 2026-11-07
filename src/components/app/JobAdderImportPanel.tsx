// JobAdder import: an admin uploads a Candidates export (CSV or XLSX). The file is read
// here in the browser; only the kept columns become leads. The raw file is never
// uploaded, stored or logged, and errors shown or reported never include its contents.
// (In live mode, Save would send these same kept fields to the server — not built yet.)
import { useRef, useState } from "react";
import { useApp } from "@/lib/app/context";
import {
  STALE_EXPORT_DAYS,
  appMobileKeys,
  buildLeads,
  exportAgeDays,
  keepColumns,
  type ImportPreview,
  type ImportedLead,
} from "@/lib/jobadder/import";
import { ImportFileError, readTable } from "@/lib/jobadder/table";
import { formatClock, formatLongDate, isoDate, parseIsoDate } from "@/lib/domain/time";
import { Chip, Section, btn, btnPrimary, input } from "./bits";

type State =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "error"; message: string }
  | { kind: "preview"; leads: ImportedLead[]; preview: ImportPreview; exportDate: string };

export function PreviewCounts({ p }: { p: ImportPreview }) {
  const rows: [string, number][] = [
    ["Rows read", p.rowsRead],
    ["Queensland leads to import", p.qldLeads],
    ["…of those, no role matched (kept, not shown on shifts)", p.noRoleMatched],
    ["Skipped: already in the Signature Staff App (same mobile)", p.skippedInApp],
    [`Skipped by status${p.skippedDoNotContact ? ` (incl. ${p.skippedDoNotContact} Do Not Contact)` : ""}`, p.skippedStatus],
    ["Skipped: not in Queensland, or no address", p.skippedNonQld],
    ["Skipped: no Candidate ID", p.skippedNoId],
  ];
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm" data-testid="import-preview">
      {rows
        .filter(([label, n]) => n > 0 || /Rows read|Queensland leads/.test(label))
        .map(([label, n]) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd className="text-right font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
    </dl>
  );
}

export function JobAdderImportPanel() {
  const { data, user, saveJobAdderImport, clearJobAdderImport } = useApp();
  const [state, setState] = useState<State>({ kind: "idle" });
  const fileRef = useRef<HTMLInputElement>(null);
  if (!data) return null;
  const imp = data.jobadderImport;
  const reset = () => {
    if (fileRef.current) fileRef.current.value = "";
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setState({ kind: "reading" });
    try {
      const table = await readTable(file);
      const rows = keepColumns(table);
      const { leads, preview } = buildLeads(rows, {
        appMobiles: appMobileKeys(data.workers),
        settings: data.settings,
      });
      const exportDate = isoDate(file.lastModified || data.now);
      setState({ kind: "preview", leads, preview, exportDate });
    } catch (e) {
      // Fixed wording only: never echo file contents.
      setState({
        kind: "error",
        message: e instanceof ImportFileError ? e.message : "Couldn't read this file. Check it's a JobAdder Candidates export (CSV or XLSX).",
      });
    } finally {
      reset();
    }
  };

  const age = imp ? exportAgeDays(imp, data.now) : 0;

  return (
    <Section title="JobAdder import">
      <div className="rounded-lg border bg-card p-3 text-sm">
        {imp ? (
          <div data-testid="import-summary">
            <p>
              <span className="font-semibold">{imp.leads.length} leads</span>
              {imp.preview.noRoleMatched ? ` (${imp.preview.noRoleMatched} role unknown, not shown on shifts)` : ""} · export from{" "}
              {formatLongDate(Date.parse(imp.exported_at))} ({age} day{age === 1 ? "" : "s"} old) · imported by {imp.imported_by},{" "}
              {formatClock(Date.parse(imp.imported_at), data.now)}
            </p>
            {age > STALE_EXPORT_DAYS && (
              <p role="alert" className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
                This export is {age} days old. Export a fresh Candidates list from JobAdder and import it again.
              </p>
            )}
            <button type="button" className={`${btn} mt-2`} onClick={() => void clearJobAdderImport()}>
              Remove import
            </button>
          </div>
        ) : (
          <p className="text-muted-foreground">No JobAdder export imported yet.</p>
        )}

        <label className="mt-4 grid gap-1">
          <span className="font-medium">{imp ? "Import a newer export (replaces this one)" : "Upload a JobAdder Candidates export"}</span>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="text-sm"
            aria-label="JobAdder Candidates export"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          <span className="text-xs text-muted-foreground">
            CSV or XLSX. Read in this browser; only name, mobile, suburb, state, postcode, positions, status, date updated and work rights are
            kept. Email, address, date of birth, emergency contacts, salaries and notes are never read. Do Not Contact is never imported.
          </span>
        </label>

        {state.kind === "reading" && <p className="mt-3">Reading the file…</p>}
        {state.kind === "error" && (
          <p role="alert" className="mt-3 text-destructive">
            {state.message}
          </p>
        )}
        {state.kind === "preview" && (
          <div className="mt-4 rounded-md border p-3">
            <h3 className="mb-2 font-semibold">Check before saving</h3>
            <PreviewCounts p={state.preview} />
            <label className="mt-3 grid gap-1">
              <span>Export date</span>
              <input
                type="date"
                className={input}
                value={state.exportDate}
                onChange={(e) => setState({ ...state, exportDate: e.target.value || state.exportDate })}
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={btnPrimary}
                onClick={() => {
                  void saveJobAdderImport({
                    leads: state.leads,
                    preview: state.preview,
                    exported_at: new Date(parseIsoDate(state.exportDate)).toISOString(),
                    imported_at: new Date(data.now).toISOString(),
                    imported_by: user.name,
                  });
                  setState({ kind: "idle" });
                }}
              >
                Save {state.preview.qldLeads} leads
              </button>
              <button type="button" className={btn} onClick={() => setState({ kind: "idle" })}>
                Cancel
              </button>
            </div>
            {state.preview.qldLeads === 0 && <Chip tone="warn">Nothing to import from this file.</Chip>}
          </div>
        )}
      </div>
    </Section>
  );
}
