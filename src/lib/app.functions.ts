// Server functions for writes the browser isn't allowed to make itself (synced tables,
// the JobAdder import). Every call needs a signed-in, invited user; most need admin.
// The service-role client is loaded inside the handlers only, so it never ships to the browser.
// Errors carry fixed wording and never candidate data.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DbStore, selectAll, type Db } from "./db/store";
import { IMPORT_META_KEY, type StoredLead } from "./db/load";
import { appNow } from "./sync/run";
import { refreshShift } from "./sync/sync";
import { createDemoSignatureAdapter } from "./adapters/signature-staff/demo";
import { createLiveSignatureAdapter } from "./adapters/signature-staff/live";
import { parseModes, ROLE_FAMILIES, type ShiftRow } from "./domain/types";
import { parseDemoFilled, type SettingRow } from "./domain/settings-rows";
import { VENUE_REGIONS } from "./domain/regions";
import { PLACED_TEMP_LABEL } from "./jobadder/import";

type Ctx = { supabase: unknown; userId: string };

async function adminClient(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

/** The caller's access row, read as the caller (row-level security applies). */
async function caller(ctx: Ctx): Promise<{ name: string; roles: string[] }> {
  const db = ctx.supabase as Db;
  const { data } = await db.from("app_users").select("name, roles").eq("user_id", ctx.userId).maybeSingle();
  if (!data) throw new Error("Your account doesn't have access to Shift Matcher yet. Ask Jack, Stacey or Lorena.");
  return data as { name: string; roles: string[] };
}
async function requireAdmin(ctx: Ctx) {
  const me = await caller(ctx);
  if (!me.roles.includes("admin")) throw new Error("Only admins can do this.");
  return me;
}

export const runSyncNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ failing: z.boolean().optional() }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as Ctx);
    return (await import("./db/sync-db.server")).syncWithDb(await adminClient(), { demoFailing: !!data.failing });
  });

/** On opening a shift: re-check it's unfilled and refresh bookings around it. Any invited user. */
export const refreshShiftNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ jobId: z.string().min(1).max(200) }))
  .handler(async ({ data, context }) => {
    await caller(context as Ctx);
    const db = await adminClient();
    const settings = await selectAll<SettingRow>(db, "app_settings");
    const modes = parseModes(settings);
    if (modes.signature === "off") return { ok: true as const, unfilled: true };
    const { data: shift } = await db.from("shifts").select("*").eq("job_id", data.jobId).maybeSingle();
    if (!shift) return { ok: false as const, error: "Shift not found" };
    const sig =
      modes.signature === "live" ? createLiveSignatureAdapter() : createDemoSignatureAdapter({ filled: parseDemoFilled(settings) });
    return refreshShift({ sig, store: new DbStore(db), shift: shift as ShiftRow, now: appNow(modes.signature) });
  });

/** Admin sets a venue's region; shifts and bookings at that venue follow. */
export const setVenueRegion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.object({
      siteId: z.string().min(1).max(200),
      name: z.string().max(300),
      region: z.enum(VENUE_REGIONS as [string, ...string[]]),
    }),
  )
  .handler(async ({ data, context }) => {
    const me = await requireAdmin(context as Ctx);
    const db = await adminClient();
    const up = await db
      .from("sites")
      .upsert({ site_id: data.siteId, name: data.name, postcode: null, region: data.region, region_set_by: me.name }, { onConflict: "site_id" });
    if (up.error) throw new Error("Couldn't save the venue region.");
    await db.from("shifts").update({ region: data.region }).eq("site_id", data.siteId);
    await db.from("bookings").update({ region: data.region }).eq("site_id", data.siteId);
    return { ok: true };
  });

/** Demo check: pretend a shift was filled in the Signature Staff App, then sync. Demo mode only. */
export const demoMarkFilled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ jobId: z.string().min(1).max(200) }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as Ctx);
    const db = await adminClient();
    const settings = await selectAll<SettingRow>(db, "app_settings");
    if (parseModes(settings).signature !== "demo") throw new Error("Demo checks only work in demo mode.");
    const filled = [...new Set([...parseDemoFilled(settings), data.jobId])];
    await db.from("app_settings").upsert({ key: "demo_filled", value: JSON.stringify(filled) }, { onConflict: "key" });
    return (await import("./db/sync-db.server")).syncWithDb(db);
  });

// ---- JobAdder import ----

const ALLOWED_STATUS = ["Active", "Active - Interviewing", PLACED_TEMP_LABEL, "Inactive"] as const;
const s = (max: number) => z.string().max(max);
const ns = (max: number) => z.string().max(max).nullable();

/** Exactly the kept columns. .strict() refuses anything else (an email, an address…). */
const LeadSchema = z
  .object({
    candidate_id: z.string().min(1).max(64),
    first_name: s(100),
    last_name: s(100),
    mobile: ns(40),
    suburb: ns(100),
    state: ns(40),
    postcode: ns(10),
    region: s(40),
    ideal_position: s(200),
    current_position: s(200),
    status_label: z.enum(ALLOWED_STATUS),
    date_updated: ns(40),
    work_rights: ns(40),
    role_families: z.array(z.enum(ROLE_FAMILIES)).max(ROLE_FAMILIES.length),
  })
  .strict();

const PreviewSchema = z
  .object({
    rowsRead: z.number().int().min(0),
    qldLeads: z.number().int().min(0),
    skippedInApp: z.number().int().min(0),
    skippedStatus: z.number().int().min(0),
    skippedDoNotContact: z.number().int().min(0),
    skippedNonQld: z.number().int().min(0),
    skippedNoId: z.number().int().min(0),
    noRoleMatched: z.number().int().min(0),
  })
  .strict();

export const ImportPayload = z
  .object({
    leads: z.array(LeadSchema).max(20_000),
    preview: PreviewSchema,
    exported_at: z.string().datetime(),
  })
  .strict();

/** Kept fields → a workers row. */
export function leadToWorkerRow(l: z.infer<typeof LeadSchema>, at: string) {
  const lead: StoredLead = {
    candidate_id: l.candidate_id,
    ideal_position: l.ideal_position,
    current_position: l.current_position,
    status_label: l.status_label,
    work_rights: l.work_rights,
    state: l.state,
    date_updated: l.date_updated,
  };
  return {
    worker_id: `ja-${l.candidate_id}`,
    source: "jobadder",
    first_name: l.first_name,
    last_name: l.last_name,
    phone: l.mobile,
    postcode: l.postcode,
    suburb: l.suburb,
    region: l.region,
    status: null,
    classification_ids: [],
    rating: null,
    onboarding_pct: null,
    onboarding_steps: [],
    refreshed_at: at,
    role_families: l.role_families,
    lead,
  };
}

async function deleteImportedLeads(db: Db) {
  const { error } = await db.from("workers").delete().eq("source", "jobadder").not("lead", "is", null);
  if (error) throw new Error("Couldn't remove the previous JobAdder import.");
}

/** Replaces the previous import. Receives only the kept columns, never the file. */
export const saveJobAdderImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(ImportPayload)
  .handler(async ({ data, context }) => {
    const me = await requireAdmin(context as Ctx);
    const db = await adminClient();
    const at = new Date().toISOString();
    await deleteImportedLeads(db);
    const rows = data.leads.map((l) => leadToWorkerRow(l, at));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db.from("workers").upsert(rows.slice(i, i + 500), { onConflict: "worker_id" });
      if (error) throw new Error("Couldn't save the JobAdder import.");
    }
    const meta = { exported_at: data.exported_at, imported_at: at, imported_by: me.name, preview: data.preview };
    await db.from("app_settings").upsert({ key: IMPORT_META_KEY, value: JSON.stringify(meta) }, { onConflict: "key" });
    return { saved: rows.length };
  });

export const clearJobAdderImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context as Ctx);
    const db = await adminClient();
    await deleteImportedLeads(db);
    await db.from("app_settings").delete().eq("key", IMPORT_META_KEY);
    return { ok: true };
  });

/** Switching from demo to live: remove the demo shifts, staff, history and offers first. Admin only. */
export const clearDemoData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context as Ctx);
    const db = await adminClient();
    const settings = await selectAll<SettingRow>(db, "app_settings");
    if (parseModes(settings).signature !== "demo") throw new Error("Demo data can only be cleared while in demo mode.");
    // PostgREST needs a filter on delete; these match every row.
    await db.from("offers").delete().not("id", "is", null);
    await db.from("bookings").delete().not("job_id", "is", null);
    await db.from("favourites").delete().not("worker_id", "is", null);
    await db.from("shifts").delete().not("job_id", "is", null);
    await db.from("workers").delete().eq("source", "app");
    await db.from("workers").delete().eq("source", "jobadder").is("lead", null);
    await db.from("app_settings").upsert({ key: "demo_filled", value: "[]" }, { onConflict: "key" });
    return { ok: true };
  });
