// Demo mode: runs the real sync against the demo adapter, at the demo clock.
import { createDemoSignatureAdapter, type DemoOptions } from "../adapters/signature-staff/demo";
import { getJobAdderAdapter } from "../adapters/jobadder";
import { DEMO_AUDIT_FLAGS, DEMO_CLEARANCES, DEMO_NOW } from "../demo/seed";
import { KNOWN_SITES } from "../domain/sites";
import { defaultSettings, type JobAdderMode, type Settings } from "../domain/types";
import { MemoryStore } from "../sync/store";
import { runFullSync } from "../sync/sync";
import type { AppData, AppUser } from "./model";
import { parseClassifications } from "../domain/related";

export const DEMO_USERS: AppUser[] = [
  { id: "u-jack", name: "Jack", roles: ["admin", "sender"] },
  { id: "u-stacey", name: "Stacey", roles: ["admin", "sender"] },
  { id: "u-lorena", name: "Lorena", roles: ["admin", "sender"] },
  { id: "u-recruit", name: "Recruit Assist", roles: ["admin"] },
  { id: "u-gary", name: "Gary", roles: ["tester"] },
];

export interface DemoBuildOptions extends DemoOptions {
  now?: number;
  jobadder?: JobAdderMode;
  settings?: Partial<Settings>;
  /** An earlier store, so a failing refresh keeps the last good data. */
  store?: MemoryStore;
}

export async function buildDemoData(opts: DemoBuildOptions = {}): Promise<{ data: AppData; store: MemoryStore }> {
  const now = opts.now ?? DEMO_NOW;
  const store = opts.store ?? new MemoryStore({ sites: KNOWN_SITES });
  const sig = createDemoSignatureAdapter(opts);
  const jobadder = opts.jobadder ?? "off";
  await runFullSync({
    sig,
    ja: getJobAdderAdapter(jobadder),
    store,
    now,
    timeoutMs: 5_000,
    shiftsForMapping: async () => [...store.shifts.values()],
  });
  const at = new Date(now).toISOString();
  const data: AppData = {
    now,
    shifts: [...store.shifts.values()],
    workers: [...store.workers.values()],
    bookings: store.bookings,
    favourites: store.favourites,
    sites: store.sites,
    runs: store.runs,
    flags: DEMO_AUDIT_FLAGS.map((f, i) => ({ id: `flag-${i + 1}`, active: true, flagged_at: at, ...f })),
    clearances: DEMO_CLEARANCES.map((c) => ({ ...c, updated_at: at })),
    offers: [],
    settings: { ...defaultSettings(), ...opts.settings },
    modes: { signature: "demo", jobadder },
    jobadderImport: null,
    classifications: parseClassifications([...store.settings].map(([key, value]) => ({ key, value }))),
  };
  return { data, store };
}
