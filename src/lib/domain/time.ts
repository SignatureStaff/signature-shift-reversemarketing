// All display times are Australia/Brisbane (UTC+10, no daylight saving).
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
const OFFSET = 10 * HOUR;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Epoch ms for a Brisbane wall-clock time. Month is 1-based. */
export function bne(y: number, m: number, d: number, h = 0, mi = 0): number {
  return Date.UTC(y, m - 1, d, h, mi) - OFFSET;
}

function parts(ms: number) {
  const d = new Date(ms + OFFSET);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth(),
    d: d.getUTCDate(),
    wd: d.getUTCDay(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
  };
}

/** "10:30am", "3:00pm"; compact drops ":00" ("9am"). */
export function formatTime(ms: number, compact = false): string {
  const p = parts(ms);
  const h12 = p.h % 12 || 12;
  const ampm = p.h < 12 ? "am" : "pm";
  const mins = p.mi ? `:${String(p.mi).padStart(2, "0")}` : compact ? "" : ":00";
  return `${h12}${mins}${ampm}`;
}

export function formatDay(ms: number): string {
  return WD[parts(ms).wd] ?? "";
}

/** "Thu 5 Nov" */
export function formatDate(ms: number): string {
  const p = parts(ms);
  return `${WD[p.wd] ?? ""} ${p.d} ${MO[p.mo] ?? ""}`;
}

export function formatRange(start: number, end: number, compact = false): string {
  return `${formatTime(start, compact)}–${formatTime(end, compact)}`;
}

/** "Thu 5 Nov, 10:30am–3:00pm" */
export function formatWhen(start: number, end: number): string {
  return `${formatDate(start)}, ${formatRange(start, end)}`;
}

/** "3 Oct 2026" */
export function formatLongDate(ms: number): string {
  const p = parts(ms);
  return `${p.d} ${MO[p.mo] ?? ""} ${p.y}`;
}

/** "2026-11-05" (Brisbane date) */
export function isoDate(ms: number): string {
  const p = parts(ms);
  return `${p.y}-${String(p.mo + 1).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** Parse "2026-10-03" as a Brisbane midnight. */
export function parseIsoDate(s: string): number {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return bne(y ?? 1970, m ?? 1, d ?? 1);
}

export function startOfBneDay(ms: number): number {
  return parseIsoDate(isoDate(ms));
}

export function fmtHours(h: number): string {
  return String(Number(h.toFixed(2)));
}

/** "4 min ago", "2h ago", or a clock time / date for older values. */
export function formatAgo(ms: number, now: number): string {
  const diff = Math.max(0, now - ms);
  if (diff < 60_000) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 6 * HOUR) return `${Math.floor(diff / HOUR)}h ago`;
  return formatClock(ms, now);
}

/** "6:02am" if today in Brisbane, else "Wed 4 Nov 6:02am". */
export function formatClock(ms: number, now: number): string {
  const t = formatTime(ms);
  return isoDate(ms) === isoDate(now) ? t : `${formatDate(ms)} ${t}`;
}
