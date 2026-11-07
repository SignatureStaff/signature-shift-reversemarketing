import { useState } from "react";
import { useApp } from "@/lib/app/context";
import { shiftList, venuesWithoutRegion, workersWithoutAddress } from "@/lib/app/model";
import { VENUE_REGIONS } from "@/lib/domain/regions";
import { formatClock } from "@/lib/domain/time";
import type { JobAdderMode, SourceMode, SyncRunRow } from "@/lib/domain/types";
import { JobAdderImportPanel } from "./JobAdderImportPanel";
import { scrub } from "@/lib/domain/roles";
import { AdminOnly } from "./Shell";
import { Chip, Empty, Section, btn, input } from "./bits";

const SOURCES: { key: SyncRunRow["source"]; label: string }[] = [
  { key: "shifts", label: "Shifts (Signature Staff App)" },
  { key: "staff", label: "Staff and history (Signature Staff App)" },
  { key: "jobadder", label: "JobAdder leads" },
];

export function DataStatusScreen() {
  return (
    <AdminOnly>
      <DataStatus />
    </AdminOnly>
  );
}

function DataStatus() {
  const { backend, data, refreshNow, busy, setSiteRegion, setJobAdderMode, setSignatureMode, simulateFilled, resetDemo } = useApp();
  const [sim, setSim] = useState("");
  if (!data) return null;
  const venues = venuesWithoutRegion(data);
  const noAddress = workersWithoutAddress(data);
  const open = shiftList(data, 7 * 24).groups;

  return (
    <div>
      <h1 className="mt-4 text-3xl font-extrabold">Data status</h1>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={btn} disabled={busy} onClick={() => void refreshNow()}>
          Refresh now
        </button>
      </div>

      <Section title="Last sync per source">
        <ul className="space-y-2">
          {SOURCES.map((src) => {
            const runs = data.runs.filter((r) => r.source === src.key).sort((a, b) => b.started_at.localeCompare(a.started_at));
            const last = runs[0];
            const off = src.key === "jobadder" ? data.modes.jobadder === "off" || data.modes.jobadder === "import" : data.modes.signature === "off";
            return (
              <li key={src.key} className="rounded-lg border bg-card p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{src.label}</span>
                  {src.key === "jobadder" && data.modes.jobadder === "import" ? <Chip tone="info">Spreadsheet import</Chip> : off ? <Chip>Off</Chip> : last ?<Chip tone={last.ok ? "good" : "warn"}>{last.ok ? "OK" : "Failed"}</Chip> : <Chip>Not run</Chip>}
                </div>
                {last && !off && (
                  <p className="text-muted-foreground">
                    {formatClock(Date.parse(last.started_at), data.now)} · {last.rows_read} rows read
                    {last.error ? ` · ${scrub(last.error)}` : ""}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Sources">
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1">
            <span className="font-medium">Signature Staff App</span>
            <select
              className={input}
              value={data.modes.signature}
              disabled={backend === "browser" || busy}
              onChange={(e) => {
                const next = e.target.value as SourceMode;
                if (
                  data.modes.signature === "demo" &&
                  next === "live" &&
                  !window.confirm("Switch to live? This clears the demo shifts, staff and offers from the database, then reads from the Signature Staff App.")
                )
                  return;
                setSignatureMode(next);
              }}
              aria-label="Signature Staff App mode"
            >
              <option value="demo">Demo</option>
              <option value="live">Live (read-only, needs the key in Lovable)</option>
              <option value="off">Off</option>
            </select>
            <span className="text-xs text-muted-foreground">
              {backend === "browser"
                ? "This copy isn't connected to the database, so it runs on demo data only."
                : "Switching runs a sync straight away. Live reads shifts and staff from the Signature Staff App and never changes anything there. Until the key is added in Lovable, live shows \"connection isn't set up yet\" here and keeps the last good data."}
            </span>
          </label>
          <label className="grid gap-1">
            <span className="font-medium">JobAdder (optional, off by default)</span>
            <select
              className={input}
              value={data.modes.jobadder}
              onChange={(e) => setJobAdderMode(e.target.value as JobAdderMode)}
              aria-label="JobAdder mode"
            >
              <option value="off">Off</option>
              <option value="import">Import (upload a Candidates export)</option>
              <option value="demo">Demo</option>
              <option value="live" disabled>
                Live (not set up)
              </option>
            </select>
          </label>
        </div>
      </Section>

      {data.modes.jobadder === "import" && <JobAdderImportPanel />}

      <Section title="Address lookup">
        <p className="text-sm">
          {noAddress === 0
            ? "Every worker has a postcode or suburb."
            : `${noAddress} worker${noAddress === 1 ? " has" : "s have"} no postcode or suburb. They show under Location unknown until their address is filled in the Signature Staff App.`}
        </p>
      </Section>

      <Section title="Venue regions" count={venues.length}>
        {!venues.length && <Empty>Every venue in use has a region.</Empty>}
        <ul className="space-y-2">
          {venues.map((v) => (
            <li key={v.site_id} className="rounded-lg border bg-card p-3 text-sm">
              <label className="grid gap-1">
                <span className="font-medium">{v.name}</span>
                <select
                  className={input}
                  defaultValue=""
                  onChange={(e) => e.target.value && setSiteRegion(v.site_id, v.name, e.target.value)}
                  aria-label={`Region for ${v.name}`}
                >
                  <option value="">Pick a region…</option>
                  {VENUE_REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
            </li>
          ))}
        </ul>
      </Section>

      {data.modes.signature === "demo" && (
      <Section title="Demo checks">
        <p className="text-sm text-muted-foreground">For testing in demo mode only. Nothing here touches a real system.</p>
        <div className="mt-2 grid gap-2">
          <select className={input} value={sim} onChange={(e) => setSim(e.target.value)} aria-label="Shift to mark filled">
            <option value="">Pick a shift to mark filled…</option>
            {open.map((g) => (
              <option key={g.key} value={g.key}>
                {g.shift.role} · {g.shift.site_name} · {g.key}
              </option>
            ))}
          </select>
          <button type="button" className={btn} disabled={!sim || busy} onClick={() => void simulateFilled(sim)}>
            Pretend it was filled in the Signature Staff App
          </button>
          <button type="button" className={btn} disabled={busy} onClick={() => void refreshNow({ failing: true })}>
            Pretend the Signature Staff App doesn't answer
          </button>
          {backend === "browser" && (
            <button type="button" className={btn} disabled={busy} onClick={() => void resetDemo()}>
              Reset demo data
            </button>
          )}
        </div>
      </Section>
      )}
    </div>
  );
}
