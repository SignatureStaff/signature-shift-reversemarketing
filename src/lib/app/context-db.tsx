// App state from the database, for signed-in users. Reads go through the user's own
// session (row-level security). Writes the browser may make (offers, flags, clearances,
// settings, roles) go straight to the tables; everything else goes through server functions.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Ctx, type AppContextValue } from "./context";
import { withJobAdderImport, type AppData, type AppUser } from "./model";
import { loadAppData, type PersonRow } from "../db/load";
import type { Db } from "../db/store";
import { changedRows, modeRows, settingsToRows } from "../domain/settings-rows";
import { defaultSettings, type ShiftRow } from "../domain/types";
import {
  clearDemoData,
  clearJobAdderImport,
  demoMarkFilled,
  refreshShiftNow,
  runSyncNow,
  saveJobAdderImport,
  setVenueRegion,
} from "../app.functions";
import { LoginScreen, NoAccessScreen } from "@/components/app/LoginScreen";

const db = () => supabase as unknown as Db;

/** Plain words for the person; never the raw error (it could echo data). */
function friendly(e: unknown): string {
  const m = e instanceof Error ? e.message : "";
  if (/admins can|access to Shift Matcher|demo mode|Couldn't|not found/i.test(m)) return m;
  return "That didn't work. Try again, or Refresh now.";
}

export function DbAppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [state, setState] = useState<{ data: AppData; me: AppUser | null; people: PersonRow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void supabase.auth.getSession().then(({ data }) => live && setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => {
      live = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const reload = useCallback(async () => {
    if (!session) return;
    try {
      setState(await loadAppData(db(), session.user.id));
    } catch (e) {
      setError(friendly(e));
    }
  }, [session]);

  useEffect(() => {
    setState(null);
    if (session) void reload();
  }, [session, reload]);

  /** Run an action, show a plain error if it fails, then reload. */
  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(friendly(e));
      } finally {
        await reload();
        setBusy(false);
      }
    },
    [reload],
  );

  const data = useMemo(() => (state ? withJobAdderImport(state.data) : null), [state]);

  if (session === undefined) return <p className="p-6 text-muted-foreground">Loading…</p>;
  if (!session) return <LoginScreen />;
  if (state && !state.me) return <NoAccessScreen email={session.user.email ?? ""} onSignOut={() => void supabase.auth.signOut()} />;

  const me: AppUser = state?.me ?? { id: session.user.id, name: session.user.email ?? "", roles: [] };
  const nowIso = () => new Date(data?.now ?? Date.now()).toISOString();
  const t = (table: string) => db().from(table);
  const check = ({ error: err }: { error: unknown }) => {
    if (err) throw new Error("Couldn't save that change.");
  };

  const value: AppContextValue = {
    backend: "db",
    data,
    user: me,
    users: [me],
    people: state?.people ?? [],
    error,
    busy,
    setUser: () => {},
    signOut: async () => {
      await supabase.auth.signOut();
    },
    setPersonRoles: (userId, roles) =>
      act(async () => {
        if (userId === me.id && !roles.includes("admin")) throw new Error("Couldn't remove your own admin role — ask another admin.");
        check(await t("app_users").update({ roles }).eq("user_id", userId));
      }),
    refreshNow: (opts) => act(() => runSyncNow({ data: { failing: !!opts?.failing } })),
    refreshShift: (shift: ShiftRow) => act(() => refreshShiftNow({ data: { jobId: shift.job_id } })),
    toggleOffer: (jobId, workerId) =>
      void act(async () => {
        const existing = data?.offers.find((o) => o.job_id === jobId && o.worker_id === workerId && o.status === "offered");
        if (existing) check(await t("offers").delete().eq("id", existing.id));
        else
          check(
            await t("offers").insert({ job_id: jobId, worker_id: workerId, offered_by: me.name, offered_at: nowIso(), status: "offered" }),
          );
      }),
    setOfferStatus: (id, status) => void act(async () => check(await t("offers").update({ status }).eq("id", id))),
    addFlag: (workerId, issue, note) =>
      void act(async () =>
        check(
          await t("audit_flags").insert({ worker_id: workerId, issue, note: note || null, active: true, flagged_by: me.name, flagged_at: nowIso() }),
        ),
      ),
    endFlag: (id) =>
      void act(async () => {
        if (id.startsWith("demo-")) throw new Error("Couldn't change a built-in demo flag.");
        check(await t("audit_flags").update({ active: false }).eq("id", id));
      }),
    setClearance: (workerId, patch) =>
      void act(async () => {
        const prev = data?.clearances.find((c) => c.worker_id === workerId);
        check(
          await t("clearances").upsert(
            {
              worker_id: workerId,
              ccc_cleared: prev?.ccc_cleared ?? false,
              rsa_or_rmlv_expiry: prev?.rsa_or_rmlv_expiry ?? null,
              note: prev?.note ?? null,
              ...patch,
              updated_by: me.name,
              updated_at: nowIso(),
            },
            { onConflict: "worker_id" },
          ),
        );
      }),
    setSettings: (patch) =>
      void act(async () => {
        const before = data?.settings ?? defaultSettings();
        const rows = changedRows(before, { ...before, ...patch });
        if (rows.length) check(await t("app_settings").upsert(rows, { onConflict: "key" }));
      }),
    resetSettings: () => void act(async () => check(await t("app_settings").upsert(settingsToRows(defaultSettings()), { onConflict: "key" }))),
    setSiteRegion: (siteId, name, region) => void act(() => setVenueRegion({ data: { siteId, name, region } })),
    setSignatureMode: (mode) =>
      void act(async () => {
        if (data?.modes.signature === "demo" && mode === "live") await clearDemoData();
        check(await t("app_settings").upsert(modeRows({ signature: mode }), { onConflict: "key" }));
        await runSyncNow({ data: {} });
      }),
    setJobAdderMode: (mode) =>
      void act(async () => check(await t("app_settings").upsert(modeRows({ jobadder: mode === "live" ? "off" : mode }), { onConflict: "key" }))),
    saveJobAdderImport: (imp) =>
      act(() => saveJobAdderImport({ data: { leads: imp.leads as never, preview: imp.preview, exported_at: imp.exported_at } })),
    clearJobAdderImport: () => act(() => clearJobAdderImport()),
    simulateFilled: (jobId) => act(() => demoMarkFilled({ data: { jobId } })),
    resetDemo: async () => {},
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
