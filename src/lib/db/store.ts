// SyncStore over the app's own database tables. The caller passes the client: the
// sync job and server functions pass the service-role client (server only); nothing
// here creates one, so no key is ever bundled for the browser.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BookingRow, FavouriteRow, ShiftRow, SiteRow, SyncRunRow, WorkerRow } from "../domain/types";
import type { SyncStore } from "../sync/store";
import type { TokenStore } from "../adapters/jobadder";

// The generated Database type is empty until Lovable regenerates it, so use an untyped client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = SupabaseClient<any, any, any>;

const CHUNK = 500;
const PAGE = 1000;

function fail(table: string, op: string, error: { message?: string } | null): never {
  // Never include row data: only the table and operation.
  throw new Error(`Database ${op} on ${table} failed${error?.message ? `: ${error.message.slice(0, 120)}` : ""}`);
}

/** Every row of a table (PostgREST returns at most 1000 per request). */
export async function selectAll<T>(db: Db, table: string, eq?: [column: string, value: string]): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = db.from(table).select("*");
    if (eq) q = q.eq(eq[0], eq[1]);
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) fail(table, "read", error);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) return out;
  }
}

async function upsertChunks(db: Db, table: string, rows: object[], onConflict: string, ignoreDuplicates = false) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + CHUNK), { onConflict, ignoreDuplicates });
    if (error) fail(table, "write", error);
  }
}

const inList = (ids: string[]) => `(${ids.map((id) => `"${id.replace(/"/g, '""')}"`).join(",")})`;

export class DbStore implements SyncStore {
  constructor(private db: Db) {}

  async upsertShifts(rows: ShiftRow[]) {
    await upsertChunks(this.db, "shifts", rows, "job_id");
  }
  async markShiftsGone(keepIds: string[], at: string) {
    let q = this.db.from("shifts").update({ status: "GONE", refreshed_at: at }).eq("status", "UNFILLED");
    if (keepIds.length) q = q.not("job_id", "in", inList(keepIds));
    const { error } = await q;
    if (error) fail("shifts", "update", error);
  }
  async setShiftStatus(jobId: string, status: string, at: string) {
    const { error } = await this.db.from("shifts").update({ status, refreshed_at: at }).eq("job_id", jobId);
    if (error) fail("shifts", "update", error);
  }
  async getSites() {
    return selectAll<SiteRow>(this.db, "sites");
  }
  async getWorkers() {
    return selectAll<WorkerRow>(this.db, "workers", ["source", "app"]);
  }
  async upsertWorkers(rows: WorkerRow[]) {
    // Every row sends the same columns. A batch mixing rows with and without role_families/lead
    // makes the database fill the gaps with null, and role_families is NOT NULL: the whole batch fails.
    const uniform = rows.map((r) => ({ ...r, role_families: r.role_families ?? [], lead: r.lead ?? null }));
    await upsertChunks(this.db, "workers", uniform, "worker_id");
  }
  async replaceBookingsInWindow(fromIso: string, toIso: string, rows: BookingRow[]) {
    const { error } = await this.db.from("bookings").delete().lt("start_at", toIso).gt("end_at", fromIso);
    if (error) fail("bookings", "delete", error);
    await upsertChunks(this.db, "bookings", rows, "job_id,worker_id");
  }
  async upsertFavourites(rows: FavouriteRow[]) {
    await upsertChunks(this.db, "favourites", rows, "worker_id,client_id", true);
  }
  async startRun(source: SyncRunRow["source"], at: string) {
    const { data, error } = await this.db
      .from("sync_runs")
      .insert({ source, started_at: at, rows_read: 0, ok: false })
      .select("id")
      .single();
    if (error || !data) fail("sync_runs", "write", error);
    return String((data as { id: string }).id);
  }
  async finishRun(id: string, patch: Pick<SyncRunRow, "finished_at" | "rows_read" | "ok" | "error">) {
    const { error } = await this.db.from("sync_runs").update(patch).eq("id", id);
    if (error) fail("sync_runs", "update", error);
  }
  async saveSetting(key: string, value: string) {
    const { error } = await this.db.from("app_settings").upsert({ key, value }, { onConflict: "key" });
    if (error) fail("app_settings", "write", error);
  }
  async getOpenRuns(source: SyncRunRow["source"]) {
    const { data, error } = await this.db
      .from("sync_runs")
      .select("id, started_at")
      .eq("source", source)
      .is("finished_at", null);
    if (error) fail("sync_runs", "read", error);
    return ((data ?? []) as { id: string | number; started_at: string }[]).map((r) => ({
      id: String(r.id),
      started_at: r.started_at,
    }));
  }
  async getShiftsForMapping() {
    return selectAll<ShiftRow>(this.db, "shifts");
  }
}

/** JobAdder refresh token in the locked jobadder_auth table (backend only). */
export function dbTokenStore(db: Db): TokenStore {
  return {
    async getRefreshToken() {
      const { data } = await db.from("jobadder_auth").select("refresh_token").eq("id", 1).maybeSingle();
      return ((data as { refresh_token?: string | null } | null)?.refresh_token ?? null) || null;
    },
    async saveRefreshToken(token: string) {
      const { error } = await db.from("jobadder_auth").upsert({ id: 1, refresh_token: token, updated_at: new Date().toISOString() });
      if (error) fail("jobadder_auth", "write", error);
    },
  };
}
