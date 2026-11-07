// Pure view model: synced rows + the app's own tables → what each screen shows.
import type {
  AuditFlagRow,
  BookingRow,
  ClearanceRow,
  FavouriteRow,
  OfferRow,
  Settings,
  ShiftRow,
  SiteRow,
  SourceMode,
  JobAdderMode,
  SyncRunRow,
  WorkerRow,
} from "../domain/types";
import { evaluateShift, poolLine, type ShiftEvaluation } from "../domain/eligibility";
import { groupShifts, type ShiftGroup, type ShiftList } from "../domain/shifts";
import { booleanSearch, jobBrief } from "../domain/recruit";
import { UNKNOWN } from "../domain/regions";
import { HOUR } from "../domain/time";
import { venueName } from "../domain/texts";
import type { Classification } from "../domain/related";
import { leadsToWorkers, type JobAdderImport } from "../jobadder/import";

export type Role = "admin" | "sender" | "tester";

export interface AppUser {
  id: string;
  name: string;
  roles: Role[];
}

export interface AppData {
  now: number;
  shifts: ShiftRow[];
  workers: WorkerRow[];
  bookings: BookingRow[];
  favourites: FavouriteRow[];
  sites: SiteRow[];
  runs: SyncRunRow[];
  flags: AuditFlagRow[];
  clearances: ClearanceRow[];
  offers: OfferRow[];
  settings: Settings;
  modes: { signature: SourceMode; jobadder: JobAdderMode };
  /** JobAdder import mode: the saved upload (kept columns only). */
  jobadderImport: JobAdderImport | null;
  /** Every role in the Signature Staff App (saved each sync), for related-role suggestions. */
  classifications?: Classification[];
}

/** Staff texts and the CSV: senders only with live data; in demo mode testers too. */
export function canCopyTexts(user: AppUser | null, modes: AppData["modes"]): boolean {
  if (!user) return false;
  if (user.roles.includes("sender")) return true;
  return modes.signature !== "live" && user.roles.includes("tester");
}

export const isAdmin = (user: AppUser | null) => !!user?.roles.includes("admin");

export function classificationNames(data: Pick<AppData, "shifts" | "bookings">): Record<string, string> {
  const out: Record<string, string> = {};
  for (const b of data.bookings) if (b.role) out[b.classification_id] = b.role;
  for (const s of data.shifts) out[s.classification_id] = s.role;
  return out;
}

export function shiftList(data: AppData, windowHours: number): ShiftList {
  return groupShifts(data.shifts, data.now, data.now + windowHours * HOUR);
}

export interface ShiftView {
  group: ShiftGroup;
  evaluation: ShiftEvaluation;
  poolLine: string;
  booleanSearch: string;
  jobBrief: string;
  venueRegionUnknown: boolean;
}

export function evaluateGroup(data: AppData, group: ShiftGroup): ShiftView {
  const s = group.shift;
  const evaluation = evaluateShift({
    shift: s,
    workers: data.workers,
    bookings: data.bookings,
    offers: data.offers,
    offerShifts: data.shifts,
    flags: data.flags,
    clearances: data.clearances,
    favourites: data.favourites,
    settings: data.settings,
    now: data.now,
    classificationNames: classificationNames(data),
    catalogue: data.classifications ?? [],
  });
  const start = Date.parse(s.start_at);
  const end = Date.parse(s.end_at);
  return {
    group,
    evaluation,
    poolLine: poolLine(evaluation, s.role, s.region),
    booleanSearch: booleanSearch(s.role, s.region, data.settings),
    jobBrief: jobBrief({ role: s.role, site_name: venueName(s.client_name, s.site_name), region: s.region, start, end, short: group.short }, data.settings),
    venueRegionUnknown: s.region === UNKNOWN,
  };
}

/** Venues used by shifts or history whose region isn't known yet (Data status). */
export function venuesWithoutRegion(data: AppData): { site_id: string; name: string }[] {
  const out = new Map<string, string>();
  for (const s of data.shifts) if (s.region === UNKNOWN && s.site_id) out.set(s.site_id, s.site_name);
  for (const b of data.bookings) if (b.site_id && b.region === null && !out.has(b.site_id)) out.set(b.site_id, b.site_name ?? b.client_name);
  for (const site of data.sites) if (site.region !== UNKNOWN) out.delete(site.site_id);
  // A venue whose region a shift already knows (from the site's postcode) isn't unknown, even if old bookings there lack it.
  for (const s of data.shifts) if (s.region !== UNKNOWN && s.site_id) out.delete(s.site_id);
  return [...out].map(([site_id, name]) => ({ site_id, name }));
}

/** Address lookup count for Data status: app workers with no postcode or suburb. */
export function workersWithoutAddress(data: AppData): number {
  return data.workers.filter((w) => w.source === "app" && w.status !== "NOT_FOUND" && !w.postcode?.trim() && !w.suburb?.trim()).length;
}

/**
 * JobAdder import mode: add the saved leads as workers (role-unknown leads and
 * anyone whose mobile is already in the Signature Staff App are left out).
 * In any other mode the import is ignored.
 */
export function withJobAdderImport(data: AppData): AppData {
  if (data.modes.jobadder !== "import" || !data.jobadderImport) return data;
  const app = data.workers.filter((w) => w.source === "app");
  const others = data.workers.filter((w) => w.source !== "jobadder");
  return { ...data, workers: [...others, ...leadsToWorkers(data.jobadderImport, app)] };
}
