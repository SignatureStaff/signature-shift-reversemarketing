import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useApp } from "@/lib/app/context";
import { evaluateGroup, shiftList } from "@/lib/app/model";
import { needsConventionCentreCheck } from "@/lib/domain/roles";
import { HOUR, formatDate, formatTime, fmtHours } from "@/lib/domain/time";
import { Chip, Empty } from "./bits";

export function ShiftsScreen() {
  const { data } = useApp();
  const [hours, setHours] = useState<72 | 168>(72);
  if (!data) return null;
  const list = shiftList(data, hours);

  const days = new Map<string, typeof list.groups>();
  for (const g of list.groups) {
    const d = formatDate(Date.parse(g.shift.start_at));
    days.set(d, [...(days.get(d) ?? []), g]);
  }

  return (
    <div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <h1 className="text-3xl font-extrabold">Shifts</h1>
        <div role="group" aria-label="Time window" className="inline-flex rounded-md border">
          {([72, 168] as const).map((h) => (
            <button
              key={h}
              type="button"
              aria-pressed={hours === h}
              className={`min-h-11 px-3 text-sm ${hours === h ? "bg-primary text-primary-foreground" : ""}`}
              onClick={() => setHours(h)}
            >
              {h === 72 ? "Next 72 hours" : "Next 7 days"}
            </button>
          ))}
        </div>
      </div>
      {(list.labourHidden > 0 || list.startedSkipped > 0) && (
        <p className="mt-2 text-sm text-muted-foreground">
          {[
            list.labourHidden ? `${list.labourHidden} labour shift${list.labourHidden === 1 ? "" : "s"} hidden` : "",
            list.startedSkipped ? `${list.startedSkipped} already started, not shown` : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {list.groups.length === 0 && (
        <div className="mt-4">
          <Empty>
            No unfilled hospitality or housekeeping shifts in the {hours === 72 ? "next 72 hours" : "next 7 days"}.
          </Empty>
        </div>
      )}
      {[...days].map(([day, groups]) => (
        <section key={day} className="mt-5">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{day}</h2>
          <ul className="space-y-2">
            {groups.map((g) => {
              const s = g.shift;
              const start = Date.parse(s.start_at);
              const end = Date.parse(s.end_at);
              const v = evaluateGroup(data, g);
              const inH = Math.max(0, Math.round((start - data.now) / HOUR));
              return (
                <li key={g.key}>
                  <Link
                    to="/shifts/$jobId"
                    params={{ jobId: g.key }}
                    className="block rounded-lg border bg-card p-3 hover:bg-accent"
                  >
                    <div className="flex items-baseline gap-3">
                      <span className="text-2xl font-semibold tabular-nums">{formatTime(start)}</span>
                      <span className="text-sm text-muted-foreground">{fmtHours((end - start) / HOUR)}h</span>
                    </div>
                    <div className="font-medium">{s.role}</div>
                    <div className="text-sm text-muted-foreground">{s.client_name}</div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Chip tone={v.venueRegionUnknown ? "warn" : "plain"}>
                        {v.venueRegionUnknown ? "Venue region unknown" : s.region}
                      </Chip>
                      <Chip>{inH < 24 ? `Starts in ${inH}h` : `Starts ${formatDate(start)}`}</Chip>
                      <Chip tone="info">Short {g.short}</Chip>
                      <Chip tone={v.evaluation.pool.total ? "good" : "warn"}>{v.evaluation.pool.total} ready</Chip>
                      {needsConventionCentreCheck(s.client_name, s.site_name) && <Chip tone="warn">Convention Centre</Chip>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
