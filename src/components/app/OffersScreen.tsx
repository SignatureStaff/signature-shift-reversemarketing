import { Link } from "@tanstack/react-router";
import { useApp } from "@/lib/app/context";
import { isActiveOffer } from "@/lib/domain/eligibility";
import { DAY, formatClock, formatWhen, isoDate } from "@/lib/domain/time";
import type { OfferStatus } from "@/lib/domain/types";
import { Chip, Empty, btn } from "./bits";

const STATUSES: OfferStatus[] = ["accepted", "declined", "lapsed"];

export function OffersScreen() {
  const { data, setOfferStatus } = useApp();
  if (!data) return null;
  const today = isoDate(data.now);
  const tomorrow = isoDate(data.now + DAY);
  const shiftOf = new Map(data.shifts.map((s) => [s.job_id, s]));
  const workerOf = new Map(data.workers.map((w) => [w.worker_id, w]));
  const offers = data.offers.filter((o) => {
    const s = shiftOf.get(o.job_id);
    return s && [today, tomorrow].includes(isoDate(Date.parse(s.start_at)));
  });
  const byShift = new Map<string, typeof offers>();
  for (const o of offers) byShift.set(o.job_id, [...(byShift.get(o.job_id) ?? []), o]);

  return (
    <div>
      <h1 className="mt-4 text-3xl font-extrabold">Offers</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Today's and tomorrow's offers. Marking one accepted only records it here; book it in the Signature Staff App.
      </p>
      {!offers.length && (
        <div className="mt-4">
          <Empty>No offers for today or tomorrow yet. Tick "Offered" on a shift's Ready to book list.</Empty>
        </div>
      )}
      {[...byShift].map(([jobId, list]) => {
        const s = shiftOf.get(jobId)!;
        return (
          <section key={jobId} className="mt-5">
            <h2 className="font-semibold">
              <Link to="/shifts/$jobId" params={{ jobId }} className="underline">
                {s.role} · {s.site_name}
              </Link>
            </h2>
            <p className="text-sm text-muted-foreground">{formatWhen(Date.parse(s.start_at), Date.parse(s.end_at))}</p>
            <ul className="mt-2 space-y-2">
              {list.map((o) => {
                const w = workerOf.get(o.worker_id);
                const lapsed = o.status === "offered" && !isActiveOffer(o, data.settings, data.now);
                return (
                  <li key={o.id} className="rounded-lg border bg-card p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{w ? `${w.first_name} ${w.last_name}` : "Unknown worker"}</span>
                      <Chip tone={o.status === "accepted" ? "good" : o.status === "offered" ? "info" : "plain"}>
                        {lapsed ? "lapsed" : o.status}
                      </Chip>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Offered by {o.offered_by ?? "someone"} at {formatClock(Date.parse(o.offered_at), data.now)}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {STATUSES.map((st) => (
                        <button key={st} type="button" className={btn} disabled={o.status === st} onClick={() => setOfferStatus(o.id, st)}>
                          Mark {st}
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
