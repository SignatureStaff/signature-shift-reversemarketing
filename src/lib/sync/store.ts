import type { BookingRow, FavouriteRow, ShiftRow, SiteRow, SyncRunRow, WorkerRow } from "../domain/types";

/** Persistence used by sync. The app's own tables only. */
export interface SyncStore {
  upsertShifts(rows: ShiftRow[]): Promise<void>;
  /** Mark UNFILLED shifts not in keepIds as GONE (no longer unfilled). */
  markShiftsGone(keepIds: string[], at: string): Promise<void>;
  setShiftStatus(jobId: string, status: string, at: string): Promise<void>;
  getSites(): Promise<SiteRow[]>;
  getWorkers(): Promise<WorkerRow[]>;
  upsertWorkers(rows: WorkerRow[]): Promise<void>;
  /** Replace every booking that overlaps [fromIso, toIso) with rows. */
  replaceBookingsInWindow(fromIso: string, toIso: string, rows: BookingRow[]): Promise<void>;
  upsertFavourites(rows: FavouriteRow[]): Promise<void>;
  startRun(source: SyncRunRow["source"], at: string): Promise<string>;
  finishRun(id: string, patch: Pick<SyncRunRow, "finished_at" | "rows_read" | "ok" | "error">): Promise<void>;
  /** Runs of this source that started but never finished (still running, or cut off by the host). */
  getOpenRuns(source: SyncRunRow["source"]): Promise<Pick<SyncRunRow, "id" | "started_at">[]>;
  /** Save one app_settings value (used for the role list read each sync). */
  saveSetting(key: string, value: string): Promise<void>;
}

export class MemoryStore implements SyncStore {
  shifts = new Map<string, ShiftRow>();
  workers = new Map<string, WorkerRow>();
  sites: SiteRow[] = [];
  bookings: BookingRow[] = [];
  favourites: FavouriteRow[] = [];
  runs: SyncRunRow[] = [];
  settings = new Map<string, string>();

  constructor(init?: { sites?: SiteRow[] }) {
    this.sites = [...(init?.sites ?? [])];
  }

  async upsertShifts(rows: ShiftRow[]) {
    for (const r of rows) this.shifts.set(r.job_id, r);
  }
  async markShiftsGone(keepIds: string[], at: string) {
    for (const s of this.shifts.values())
      if (s.status === "UNFILLED" && !keepIds.includes(s.job_id)) Object.assign(s, { status: "GONE", refreshed_at: at });
  }
  async setShiftStatus(jobId: string, status: string, at: string) {
    const s = this.shifts.get(jobId);
    if (s) Object.assign(s, { status, refreshed_at: at });
  }
  async getSites() {
    return this.sites;
  }
  async getWorkers() {
    return [...this.workers.values()];
  }
  async upsertWorkers(rows: WorkerRow[]) {
    for (const r of rows) this.workers.set(r.worker_id, r);
  }
  async replaceBookingsInWindow(fromIso: string, toIso: string, rows: BookingRow[]) {
    const from = Date.parse(fromIso);
    const to = Date.parse(toIso);
    this.bookings = this.bookings
      .filter((b) => !(Date.parse(b.start_at) < to && Date.parse(b.end_at) > from))
      .concat(rows);
  }
  async upsertFavourites(rows: FavouriteRow[]) {
    for (const r of rows)
      if (!this.favourites.some((f) => f.worker_id === r.worker_id && f.client_id === r.client_id)) this.favourites.push(r);
  }
  async startRun(source: SyncRunRow["source"], at: string) {
    const id = `run-${this.runs.length + 1}`;
    this.runs.push({ id, source, started_at: at, finished_at: null, rows_read: 0, ok: false, error: null });
    return id;
  }
  async finishRun(id: string, patch: Pick<SyncRunRow, "finished_at" | "rows_read" | "ok" | "error">) {
    const r = this.runs.find((x) => x.id === id);
    if (r) Object.assign(r, patch);
  }
  async saveSetting(key: string, value: string) {
    this.settings.set(key, value);
  }
  async getOpenRuns(source: SyncRunRow["source"]) {
    return this.runs.filter((r) => r.source === source && !r.finished_at).map(({ id, started_at }) => ({ id, started_at }));
  }
}
