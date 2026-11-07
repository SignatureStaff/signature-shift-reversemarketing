// App state for the screens. Demo mode only for now: data comes from the real
// sync run against the demo adapter; the app's own tables (offers, flags,
// clearances, settings, venue regions, source modes) are kept in this browser.
// Live mode needs the database tables and keys (docs/database.sql) — not wired yet.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { buildDemoData, DEMO_USERS } from "./demo";
import { withJobAdderImport, type AppData, type AppUser, type Role } from "./model";
import type { PersonRow } from "../db/load";
import { DbAppProvider } from "./context-db";
import type { JobAdderImport } from "../jobadder/import";
import type { AuditFlagRow, ClearanceRow, JobAdderMode, OfferRow, OfferStatus, Settings, SiteRow, SourceMode } from "../domain/types";
import { defaultSettings } from "../domain/types";
import { KNOWN_SITES } from "../domain/sites";
import { MemoryStore } from "../sync/store";
import { createDemoSignatureAdapter } from "../adapters/signature-staff/demo";
import { refreshShift as refreshShiftSync } from "../sync/sync";
import type { ShiftRow } from "../domain/types";

const STORAGE_KEY = "shiftmatch.demo.v1";

interface Persisted {
  userId: string;
  offers: OfferRow[];
  flags: AuditFlagRow[] | null;
  clearances: ClearanceRow[] | null;
  settings: Settings | null;
  siteOverrides: SiteRow[];
  jobadder: JobAdderMode;
  /** JobAdder import: kept columns only, never the raw file. */
  jobadderImport: JobAdderImport | null;
  filled: string[];
}

const EMPTY: Persisted = {
  userId: "u-jack",
  offers: [],
  flags: null,
  clearances: null,
  settings: null,
  siteOverrides: [],
  jobadder: "off",
  jobadderImport: null,
  filled: [],
};

function load(): Persisted {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Persisted>) } : EMPTY;
  } catch {
    return EMPTY;
  }
}
function save(p: Persisted) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* private mode or blocked storage: the page still works for this visit */
  }
}

export interface AppContextValue {
  /** "db": signed in, data from the database. "browser": demo data kept in this browser (tests, local, no backend). */
  backend: "browser" | "db";
  data: AppData | null;
  user: AppUser;
  /** Browser backend: the demo "viewing as" list. */
  users: AppUser[];
  /** Everyone with an access row (People page). */
  people: PersonRow[];
  setPersonRoles(userId: string, roles: Role[]): Promise<void>;
  signOut(): Promise<void>;
  /** A plain-words problem from the last action, if any. */
  error: string | null;
  busy: boolean;
  setUser(id: string): void;
  refreshNow(opts?: { failing?: boolean }): Promise<void>;
  refreshShift(shift: ShiftRow): Promise<void>;
  toggleOffer(jobId: string, workerId: string): void;
  setOfferStatus(id: string, status: OfferStatus): void;
  addFlag(workerId: string, issue: string, note: string): void;
  endFlag(id: string): void;
  setClearance(workerId: string, patch: Partial<Pick<ClearanceRow, "ccc_cleared" | "rsa_or_rmlv_expiry" | "note">>): void;
  setSettings(patch: Partial<Settings>): void;
  resetSettings(): void;
  setSiteRegion(siteId: string, name: string, region: string): void;
  setJobAdderMode(mode: JobAdderMode): void;
  /** Database backend only: demo, live (needs the key in Lovable) or off. */
  setSignatureMode(mode: SourceMode): void;
  /** Replaces any previous import (leads keep their Candidate ID, so offers still match). */
  saveJobAdderImport(imp: JobAdderImport): Promise<void>;
  clearJobAdderImport(): Promise<void>;
  simulateFilled(jobId: string): Promise<void>;
  /** Browser backend only. */
  resetDemo(): Promise<void>;
}

export const Ctx = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}

/** Connected to Lovable Cloud (the database and sign-in)? */
export function backendConfigured(): boolean {
  try {
    return !!(import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"]);
  } catch {
    return false;
  }
}

/**
 * The database and sign-in when connected; otherwise (and always in tests that pass
 * `initial`) the browser-only demo.
 */
export function AppProvider({ children, initial }: { children: ReactNode; initial?: { data: AppData; store?: MemoryStore; userId?: string } }) {
  if (initial || !backendConfigured()) return <BrowserAppProvider initial={initial}>{children}</BrowserAppProvider>;
  return <DbAppProvider>{children}</DbAppProvider>;
}

function BrowserAppProvider({ children, initial }: { children: ReactNode; initial?: { data: AppData; store?: MemoryStore; userId?: string } | undefined }) {
  const [p, setP] = useState<Persisted>(() =>
    initial
      ? {
          ...EMPTY,
          userId: initial.userId ?? EMPTY.userId,
          jobadder: initial.data.modes.jobadder,
          jobadderImport: initial.data.jobadderImport,
        }
      : load(),
  );
  const [base, setBase] = useState<{ data: AppData; store: MemoryStore } | null>(
    initial ? { data: initial.data, store: initial.store ?? new MemoryStore() } : null,
  );
  const [busy, setBusy] = useState(false);

  const update = useCallback(
    (fn: (prev: Persisted) => Persisted) =>
      setP((prev) => {
        const next = fn(prev);
        if (!initial) save(next);
        return next;
      }),
    [initial],
  );

  const build = useCallback(
    async (opts: { failing?: boolean; keep?: boolean } = {}, persisted: Persisted = p) => {
      setBusy(true);
      try {
        const store =
          opts.keep && base ? base.store : new MemoryStore({ sites: [...KNOWN_SITES, ...persisted.siteOverrides] });
        store.sites = [...KNOWN_SITES, ...persisted.siteOverrides];
        const now = base?.data.now;
        const res = await buildDemoData({
          store,
          filled: persisted.filled,
          jobadder: persisted.jobadder,
          failing: !!opts.failing,
          ...(now ? { now } : {}),
        });
        setBase(res);
      } finally {
        setBusy(false);
      }
    },
    [base, p],
  );

  useEffect(() => {
    if (!initial) void build();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data: AppData | null = useMemo(() => {
    if (!base) return null;
    const d = base.data;
    const saved = p.settings;
    return withJobAdderImport({
      ...d,
      offers: p.offers,
      flags: p.flags ?? d.flags,
      clearances: p.clearances ?? d.clearances,
      // Settings saved before a field existed fall back to its default.
      settings: saved
        ? {
            ...defaultSettings(),
            ...saved,
            boolean_templates: { ...defaultSettings().boolean_templates, ...saved.boolean_templates },
            role_keywords: { ...defaultSettings().role_keywords, ...saved.role_keywords },
          }
        : d.settings,
      modes: { signature: "demo", jobadder: p.jobadder },
      jobadderImport: p.jobadderImport,
    });
  }, [base, p]);

  const user = DEMO_USERS.find((u) => u.id === p.userId) ?? DEMO_USERS[0]!;
  const now = () => new Date(data?.now ?? Date.now()).toISOString();

  const value: AppContextValue = {
    backend: "browser",
    data,
    user,
    users: DEMO_USERS,
    people: DEMO_USERS.map((u) => ({ user_id: u.id, name: u.name, email: null, roles: u.roles })),
    setPersonRoles: async () => {},
    signOut: async () => {},
    setSignatureMode: () => {},
    error: null,
    busy,
    setUser: (id) => update((x) => ({ ...x, userId: id })),
    refreshNow: (opts) => build({ ...opts, keep: true }),
    refreshShift: async (shift) => {
      if (!base) return;
      const sig = createDemoSignatureAdapter({ filled: p.filled });
      await refreshShiftSync({ sig, store: base.store, shift, now: base.data.now, timeoutMs: 5_000 });
      setBase({
        store: base.store,
        data: { ...base.data, shifts: [...base.store.shifts.values()], bookings: base.store.bookings, runs: base.store.runs },
      });
    },
    toggleOffer: (jobId, workerId) =>
      update((x) => {
        const existing = x.offers.find((o) => o.job_id === jobId && o.worker_id === workerId && o.status === "offered");
        if (existing) return { ...x, offers: x.offers.filter((o) => o !== existing) };
        const o: OfferRow = {
          id: `offer-${jobId}-${workerId}-${x.offers.length + 1}`,
          job_id: jobId,
          worker_id: workerId,
          offered_by: user.name,
          offered_at: now(),
          status: "offered",
        };
        return { ...x, offers: [...x.offers, o] };
      }),
    setOfferStatus: (id, status) =>
      update((x) => ({ ...x, offers: x.offers.map((o) => (o.id === id ? { ...o, status } : o)) })),
    addFlag: (workerId, issue, note) =>
      update((x) => {
        const flags = x.flags ?? data?.flags ?? [];
        const f: AuditFlagRow = {
          id: `flag-${Date.now()}`,
          worker_id: workerId,
          issue,
          note: note || null,
          active: true,
          flagged_by: user.name,
          flagged_at: now(),
        };
        return { ...x, flags: [...flags, f] };
      }),
    endFlag: (id) =>
      update((x) => ({ ...x, flags: (x.flags ?? data?.flags ?? []).map((f) => (f.id === id ? { ...f, active: false } : f)) })),
    setClearance: (workerId, patch) =>
      update((x) => {
        const list = x.clearances ?? data?.clearances ?? [];
        const prev = list.find((c) => c.worker_id === workerId) ?? {
          worker_id: workerId,
          ccc_cleared: false,
          rsa_or_rmlv_expiry: null,
          note: null,
          updated_by: null,
          updated_at: now(),
        };
        const next = { ...prev, ...patch, updated_by: user.name, updated_at: now() };
        return { ...x, clearances: [...list.filter((c) => c.worker_id !== workerId), next] };
      }),
    setSettings: (patch) =>
      update((x) => ({ ...x, settings: { ...(data?.settings ?? defaultSettings()), ...patch } })),
    resetSettings: () => update((x) => ({ ...x, settings: defaultSettings() })),
    setSiteRegion: (siteId, name, region) => {
      const next = {
        ...p,
        siteOverrides: [
          ...p.siteOverrides.filter((s) => s.site_id !== siteId),
          { site_id: siteId, name, postcode: null, region, region_set_by: user.name },
        ],
      };
      update(() => next);
      void build({}, next);
    },
    setJobAdderMode: (mode) => {
      const next: Persisted = { ...p, jobadder: mode === "live" ? "off" : mode };
      update(() => next);
      void build({}, next);
    },
    saveJobAdderImport: async (imp) => update((x) => ({ ...x, jobadderImport: imp })),
    clearJobAdderImport: async () => update((x) => ({ ...x, jobadderImport: null })),
    simulateFilled: async (jobId) => {
      const next = { ...p, filled: [...new Set([...p.filled, jobId])] };
      update(() => next);
      await build({ keep: true }, next);
    },
    resetDemo: async () => {
      const next = { ...EMPTY, userId: p.userId };
      update(() => next);
      await build({}, next);
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
