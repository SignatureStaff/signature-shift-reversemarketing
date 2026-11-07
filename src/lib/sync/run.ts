// One sync run as configured in app_settings. Used by the 6am/2pm scheduled job
// (/api/public/cron/sync) and by an admin's "Refresh now". Store-agnostic, so it runs the
// same against the database or an in-memory store in tests.
import { createDemoSignatureAdapter } from "../adapters/signature-staff/demo";
import { createLiveSignatureAdapter } from "../adapters/signature-staff/live";
import { getJobAdderAdapter, type TokenStore } from "../adapters/jobadder";
import { DEMO_NOW } from "../demo/seed";
import { parseModes } from "../domain/types";
import { parseDemoFilled, type SettingRow } from "../domain/settings-rows";
import type { SyncStore } from "./store";
import { runFullSync, type KnownShift } from "./sync";

export interface RunOptions {
  store: SyncStore;
  settingsRows: SettingRow[];
  /** Shift rows after the shift step (role list and JobAdder mapping). */
  shiftsForMapping: () => Promise<KnownShift[]>;
  /** Demo checks only (ignored unless the Signature Staff App is in demo mode). */
  demoFailing?: boolean;
  jobadderTokens?: TokenStore;
  timeoutMs?: number;
}

/** The clock the app runs on: the fixed demo clock in demo mode, real time otherwise. */
export function appNow(signatureMode: string, real = Date.now()): number {
  return signatureMode === "demo" ? DEMO_NOW : real;
}

export async function runConfiguredSync(o: RunOptions) {
  const modes = parseModes(o.settingsRows);
  const now = appNow(modes.signature);
  const sig =
    modes.signature === "off"
      ? null
      : modes.signature === "live"
        ? createLiveSignatureAdapter()
        : createDemoSignatureAdapter({ filled: parseDemoFilled(o.settingsRows), failing: !!o.demoFailing });
  // JobAdder: "import" and "off" make no calls; "live" needs the token store.
  const ja =
    modes.jobadder === "live" && !o.jobadderTokens ? null : getJobAdderAdapter(modes.jobadder, o.jobadderTokens);
  const result = await runFullSync({
    sig,
    ja,
    store: o.store,
    now,
    timeoutMs: o.timeoutMs,
    shiftsForMapping: o.shiftsForMapping,
  });
  return { modes, now, result };
}
