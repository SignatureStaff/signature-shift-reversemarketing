// Loads everything the screens need from the database, as the signed-in user (row-level
// security decides what they can read). Turns rows into the same AppData the demo uses.
import { parseClassifications } from "../domain/related";
import type { AppData, AppUser, Role } from "../app/model";
import type {
  AuditFlagRow,
  BookingRow,
  ClearanceRow,
  FavouriteRow,
  OfferRow,
  ShiftRow,
  SiteRow,
  SyncRunRow,
  WorkerRow,
} from "../domain/types";
import { parseModes, parseSettings } from "../domain/types";
import type { SettingRow } from "../domain/settings-rows";
import { DEMO_AUDIT_FLAGS, DEMO_CLEARANCES } from "../demo/seed";
import { appNow } from "../sync/run";
import type { ImportPreview, ImportedLead, JobAdderImport } from "../jobadder/import";
import { selectAll, type Db } from "./store";

export interface PersonRow {
  user_id: string;
  name: string;
  email: string | null;
  roles: Role[];
}

/** Fields kept on a JobAdder import lead (workers.lead). */
export interface StoredLead {
  candidate_id: string;
  ideal_position: string;
  current_position: string;
  status_label: string;
  work_rights: string | null;
  state: string | null;
  date_updated: string | null;
}

export interface ImportMeta {
  exported_at: string;
  imported_at: string;
  imported_by: string;
  preview: ImportPreview;
}

export const IMPORT_META_KEY = "jobadder_import";

export function parseImportMeta(rows: SettingRow[]): ImportMeta | null {
  try {
    const v = rows.find((r) => r.key === IMPORT_META_KEY)?.value;
    return v ? (JSON.parse(v) as ImportMeta) : null;
  } catch {
    return null;
  }
}

/** A stored import lead back into the import model. */
export function workerToLead(w: WorkerRow): ImportedLead | null {
  const l = (w as unknown as { lead?: StoredLead | null }).lead;
  if (w.source !== "jobadder" || !l) return null;
  return {
    candidate_id: l.candidate_id,
    first_name: w.first_name,
    last_name: w.last_name,
    mobile: w.phone,
    suburb: w.suburb,
    state: l.state,
    postcode: w.postcode,
    region: w.region,
    ideal_position: l.ideal_position,
    current_position: l.current_position,
    status_label: l.status_label,
    date_updated: l.date_updated,
    work_rights: l.work_rights,
    role_families: (w.role_families ?? []) as ImportedLead["role_families"],
  };
}

/** Rows → AppData. Pure, so it's testable without a database. */
export function buildAppData(t: {
  shifts: ShiftRow[];
  workers: WorkerRow[];
  bookings: BookingRow[];
  favourites: FavouriteRow[];
  sites: SiteRow[];
  runs: SyncRunRow[];
  flags: AuditFlagRow[];
  clearances: ClearanceRow[];
  offers: OfferRow[];
  settings: SettingRow[];
  realNow?: number;
}): AppData {
  const modes = parseModes(t.settings);
  const demo = modes.signature === "demo";
  const now = appNow(modes.signature, t.realNow);
  const at = new Date(now).toISOString();

  // JobAdder import leads are rebuilt into the import; withJobAdderImport adds the usable ones back.
  const leads = t.workers.map(workerToLead).filter((l): l is ImportedLead => !!l);
  const meta = parseImportMeta(t.settings);
  const jobadderImport: JobAdderImport | null = meta ? { ...meta, leads } : null;
  const workers = t.workers.filter((w) => !(w.source === "jobadder" && (w as { lead?: unknown }).lead));

  // Demo mode shows the demo audit flags and clearances alongside any saved ones (not written to the database).
  const flags = demo
    ? [
        ...t.flags,
        ...DEMO_AUDIT_FLAGS.filter((f) => !t.flags.some((x) => x.worker_id === f.worker_id)).map((f, i) => ({
          id: `demo-flag-${i + 1}`,
          active: true,
          flagged_at: at,
          ...f,
        })),
      ]
    : t.flags;
  const clearances = demo
    ? [
        ...t.clearances,
        ...DEMO_CLEARANCES.filter((c) => !t.clearances.some((x) => x.worker_id === c.worker_id)).map((c) => ({ ...c, updated_at: at })),
      ]
    : t.clearances;

  return {
    now,
    shifts: t.shifts,
    workers: workers.map((w) => ({ ...w, onboarding_steps: w.onboarding_steps ?? [], classification_ids: w.classification_ids ?? [] })),
    bookings: t.bookings,
    favourites: t.favourites,
    sites: t.sites,
    runs: t.runs,
    flags,
    clearances,
    offers: t.offers,
    settings: parseSettings(t.settings),
    modes,
    jobadderImport,
    classifications: parseClassifications(t.settings),
  };
}

export async function loadAppData(db: Db, userId: string): Promise<{ data: AppData; me: AppUser | null; people: PersonRow[] }> {
  const [people, shifts, workers, bookings, favourites, sites, runs, flags, clearances, offers, settings] = await Promise.all([
    selectAll<PersonRow>(db, "app_users"),
    selectAll<ShiftRow>(db, "shifts"),
    selectAll<WorkerRow>(db, "workers"),
    selectAll<BookingRow>(db, "bookings"),
    selectAll<FavouriteRow>(db, "favourites"),
    selectAll<SiteRow>(db, "sites"),
    db
      .from("sync_runs")
      .select("*")
      .order("started_at", { ascending: false })
      .limit(200)
      .then(({ data }) => (data ?? []) as SyncRunRow[]),
    selectAll<AuditFlagRow>(db, "audit_flags"),
    selectAll<ClearanceRow>(db, "clearances"),
    selectAll<OfferRow>(db, "offers"),
    selectAll<SettingRow>(db, "app_settings"),
  ]);
  const meRow = people.find((p) => p.user_id === userId);
  const me: AppUser | null = meRow ? { id: meRow.user_id, name: meRow.name, roles: meRow.roles ?? [] } : null;
  return {
    data: buildAppData({ shifts, workers, bookings, favourites, sites, runs, flags, clearances, offers, settings }),
    me,
    people,
  };
}
