import type { Settings } from "./types";
import { DAY, HOUR, formatDay, formatRange, fmtHours } from "./time";
import { shortVenue } from "./roles";

export interface HoursShift {
  start: number;
  end: number;
  venue: string;
  region: string | null;
  jobId?: string;
}

export type HoursResult =
  | { ok: true; split: HoursShift[]; note: string | null }
  | { ok: false; reason: string };

export function paidHours(s: { start: number; end: number }, settings: Settings): number {
  const len = (s.end - s.start) / HOUR;
  return len > settings.break_after_hours ? len - settings.break_minutes / 60 : len;
}

/**
 * Pure working-hours check. `existing` = the worker's filled shifts plus active
 * offers; only those within 24h either side of the candidate are considered.
 */
export function checkHours(
  candidate: HoursShift,
  existing: HoursShift[],
  settings: Settings,
): HoursResult {
  const near = existing.filter(
    (b) =>
      b.end > candidate.start - DAY &&
      b.start < candidate.end + DAY &&
      !(b.jobId && candidate.jobId && b.jobId === candidate.jobId),
  );

  for (const b of near) {
    if (b.start < candidate.end && candidate.start < b.end) {
      return {
        ok: false,
        reason: `Already booked: ${shortVenue(b.venue)}, ${formatDay(b.start)} ${formatRange(b.start, b.end, true)}`,
      };
    }
  }

  const all = [...near, candidate].sort((a, b) => a.start - b.start);
  let day: HoursShift[] = [];
  let current: HoursShift[] = [];
  let curEnd = -Infinity;
  for (const s of all) {
    if (current.length && (s.start - curEnd) / HOUR >= settings.min_gap_hours) {
      if (current.includes(candidate)) day = current;
      current = [];
    }
    curEnd = current.length ? Math.max(curEnd, s.end) : s.end;
    current.push(s);
  }
  if (current.includes(candidate)) day = current;

  const first = Math.min(...day.map((s) => s.start));
  const last = Math.max(...day.map((s) => s.end));
  const span = (last - first) / HOUR;
  if (span > settings.max_span_hours) {
    return { ok: false, reason: `Span would be ${fmtHours(span)}h (max ${settings.max_span_hours}h)` };
  }
  const paid = day.reduce((t, s) => t + paidHours(s, settings), 0);
  if (paid > settings.max_paid_hours) {
    return { ok: false, reason: `Would work ${fmtHours(paid)}h (max ${settings.max_paid_hours}h)` };
  }
  if (settings.split_across_venues === "same_region") {
    const regions = [
      ...new Set(day.map((s) => s.region).filter((r): r is string => !!r && r !== "Location unknown")),
    ];
    if (regions.length > 1) {
      return { ok: false, reason: `Split across ${regions[0]} and ${regions[1]}` };
    }
  }
  const others = day.filter((s) => s !== candidate);
  const note = others.length
    ? `Split shift with ${others.map((o) => `${shortVenue(o.venue)}, ${formatRange(o.start, o.end, true)}`).join("; ")}`
    : null;
  return { ok: true, split: others, note };
}
