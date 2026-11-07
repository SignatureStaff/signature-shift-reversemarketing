// Server only: one configured sync run against the database (scheduled job and Refresh now).
import { DbStore, dbTokenStore, selectAll, type Db } from "./store";
import { runConfiguredSync } from "../sync/run";
import type { SettingRow } from "../domain/settings-rows";

/** Returns only which steps worked, never data. */
export async function syncWithDb(db: Db, opts: { demoFailing?: boolean } = {}) {
  const store = new DbStore(db);
  const settingsRows = await selectAll<SettingRow>(db, "app_settings");
  const { result } = await runConfiguredSync({
    store,
    settingsRows,
    shiftsForMapping: () => store.getShiftsForMapping(),
    jobadderTokens: dbTokenStore(db),
    ...(opts.demoFailing ? { demoFailing: true } : {}),
  });
  return result;
}
