// Go-live pieces: settings rows, loading from the database, the database store, the
// configured sync, the JobAdder import payload, sign-in and the access rule.
// No real database: a recording fake client stands in for it.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { settingsToRows, changedRows, parseDemoFilled } from "@/lib/domain/settings-rows";
import { defaultSettings, parseSettings, parseModes } from "@/lib/domain/types";
import { buildAppData, workerToLead, IMPORT_META_KEY } from "@/lib/db/load";
import { DbStore, type Db } from "@/lib/db/store";
import { runConfiguredSync, appNow } from "@/lib/sync/run";
import { MemoryStore } from "@/lib/sync/store";
import { DEMO_NOW } from "@/lib/demo/seed";
import { KNOWN_SITES } from "@/lib/domain/sites";
import { ImportPayload, leadToWorkerRow } from "@/lib/app.functions";
import { appMobileKeys, buildLeads, keepColumns, PLACED_TEMP_LABEL } from "@/lib/jobadder/import";
import { parseCsv } from "@/lib/jobadder/table";
import { isAllowedEmail } from "@/components/app/LoginScreen";
import { demo } from "./helpers";

// ---- A recording fake of the Supabase query builder ----
type Call = { table: string; ops: [string, ...unknown[]][] };
function fakeDb(tables: Record<string, unknown[]> = {}, insertId = "run-1") {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const call: Call = { table, ops: [] };
      calls.push(call);
      const result = () => {
        const kinds = call.ops.map((o) => o[0]);
        if (kinds.includes("single") || kinds.includes("maybeSingle")) return { data: kinds.includes("insert") ? { id: insertId } : null, error: null };
        if (kinds.includes("select") && !kinds.some((k) => ["update", "delete", "upsert", "insert"].includes(k as string))) {
          const range = call.ops.find((o) => o[0] === "range") as [string, number, number] | undefined;
          const rows = tables[table] ?? [];
          return { data: range ? rows.slice(range[1], range[2] + 1) : rows, error: null };
        }
        return { data: null, error: null };
      };
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "lt", "gt", "update", "delete", "upsert", "insert", "range", "order", "limit", "single", "maybeSingle"])
        b[m] = (...args: unknown[]) => {
          call.ops.push([m, ...args]);
          return b;
        };
      b["then"] = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result()).then(res, rej);
      return b;
    },
  };
  return { db: client as unknown as Db, calls };
}

describe("settings rows", () => {
  it("round-trip through app_settings rows", () => {
    const s = { ...defaultSettings(), top_ready: 12, jobadder_include_inactive: true, exclude_name_pattern: "\\bdummy\\b" };
    s.role_keywords.labour = "labourer, gardener";
    s.boolean_templates.chef = '("chef") AND {location}';
    expect(parseSettings(settingsToRows(s))).toEqual(s);
  });
  it("saves only what changed", () => {
    const a = defaultSettings();
    expect(changedRows(a, { ...a, top_ready: 15 })).toEqual([{ key: "top_ready", value: "15" }]);
  });
  it("demo filled list and modes", () => {
    expect(parseDemoFilled([{ key: "demo_filled", value: '["J1001"]' }])).toEqual(["J1001"]);
    expect(parseDemoFilled([{ key: "demo_filled", value: "not json" }])).toEqual([]);
    expect(parseModes([{ key: "mode_signature", value: "live" }]).signature).toBe("live");
  });
});

describe("loading from the database", () => {
  const empty = { shifts: [], workers: [], bookings: [], favourites: [], sites: [], runs: [], flags: [], clearances: [], offers: [] };

  it("demo mode runs on the demo clock and shows the demo audit flags; live uses real time and saved rows only", () => {
    const d = buildAppData({ ...empty, settings: [{ key: "mode_signature", value: "demo" }] });
    expect(d.now).toBe(DEMO_NOW);
    expect(d.flags.map((f) => f.worker_id)).toEqual(["W-ALICE", "W-BIANCA", "W-CORA"]);
    const live = buildAppData({ ...empty, settings: [{ key: "mode_signature", value: "live" }], realNow: 1_800_000_000_000 });
    expect(live.now).toBe(1_800_000_000_000);
    expect(live.flags).toEqual([]);
    expect(appNow("live", 5)).toBe(5);
  });

  it("rebuilds a saved JobAdder import from workers rows and keeps it out of the plain worker list", async () => {
    const { data } = await demo();
    const { leads, preview } = buildLeads(keepColumns(parseCsv(readFileSync(resolve(__dirname, "fixtures/jobadder-sample.csv"), "utf8"))), {
      appMobiles: appMobileKeys(data.workers),
      settings: defaultSettings(),
    });
    const rows = leads.map((l) => leadToWorkerRow(l as never, "2026-11-06T00:00:00.000Z"));
    const meta = { exported_at: "2026-11-03T00:00:00.000Z", imported_at: "2026-11-06T00:00:00.000Z", imported_by: "Stacey", preview };
    const d = buildAppData({
      ...empty,
      workers: rows as never,
      settings: [
        { key: "mode_jobadder", value: "import" },
        { key: IMPORT_META_KEY, value: JSON.stringify(meta) },
      ],
    });
    expect(d.workers).toHaveLength(0);
    expect(d.jobadderImport?.leads.map((l) => l.candidate_id).sort()).toEqual(leads.map((l) => l.candidate_id).sort());
    expect(d.jobadderImport?.imported_by).toBe("Stacey");
    expect(workerToLead(rows[0] as never)).toEqual(leads[0]);
  });
});

describe("database store", () => {
  it("marks shifts gone except those still unfilled, and replaces bookings in a window", async () => {
    const { db, calls } = fakeDb();
    const s = new DbStore(db);
    await s.markShiftsGone(["J1", 'J"2'], "2026-11-06T00:00:00Z");
    expect(calls[0]!.ops).toEqual([
      ["update", { status: "GONE", refreshed_at: "2026-11-06T00:00:00Z" }],
      ["eq", "status", "UNFILLED"],
      ["not", "job_id", "in", '("J1","J""2")'],
    ]);
    await s.replaceBookingsInWindow("2026-11-01T00:00:00Z", "2026-11-08T00:00:00Z", []);
    expect(calls[1]!.ops).toEqual([["delete"], ["lt", "start_at", "2026-11-08T00:00:00Z"], ["gt", "end_at", "2026-11-01T00:00:00Z"]]);
  });
  it("writes in chunks of 500 and reads every page", async () => {
    const workers = Array.from({ length: 1201 }, (_, i) => ({ worker_id: `w${i}`, source: "app" }));
    const { db, calls } = fakeDb({ workers });
    const s = new DbStore(db);
    await s.upsertWorkers(workers as never);
    expect(calls.filter((c) => c.table === "workers" && c.ops[0]![0] === "upsert")).toHaveLength(3);
    expect(await s.getWorkers()).toHaveLength(1201);
    expect(await s.startRun("shifts", "2026-11-06T00:00:00Z")).toBe("run-1");
  });
  it("every worker row in a write has role_families and lead, so a mixed batch can't null them", async () => {
    const { db, calls } = fakeDb();
    const s = new DbStore(db);
    await s.upsertWorkers([
      { worker_id: "fresh", source: "app" },
      { worker_id: "saved", source: "app", role_families: ["housekeeping"], lead: null },
    ] as never);
    const sent = calls.find((c) => c.table === "workers")!.ops[0]![1] as Record<string, unknown>[];
    for (const row of sent) {
      expect(Array.isArray(row["role_families"])).toBe(true);
      expect("lead" in row).toBe(true);
    }
    expect(sent[1]!["role_families"]).toEqual(["housekeeping"]);
  });
});

describe("configured sync", () => {
  const store = () => new MemoryStore({ sites: KNOWN_SITES });
  it("demo mode syncs the demo data at the demo clock", async () => {
    const st = store();
    const r = await runConfiguredSync({ store: st, settingsRows: [{ key: "mode_signature", value: "demo" }], shiftsForMapping: async () => [...st.shifts.values()] });
    expect(r.now).toBe(DEMO_NOW);
    expect(r.result).toMatchObject({ shifts: true, staff: true, jobadder: "off" });
    expect(st.shifts.size).toBeGreaterThan(5);
  });
  it("live without the key fails safely and keeps the last good data", async () => {
    vi.stubEnv("SIGNATURE_STAFF_API_KEY", "");
    const st = store();
    await runConfiguredSync({ store: st, settingsRows: [], shiftsForMapping: async () => [...st.shifts.values()] });
    const before = st.shifts.size;
    const r = await runConfiguredSync({ store: st, settingsRows: [{ key: "mode_signature", value: "live" }], shiftsForMapping: async () => [...st.shifts.values()] });
    expect(r.result.shifts).toBe(false);
    expect(st.shifts.size).toBe(before);
    expect(st.runs.at(-1)?.error ?? st.runs.find((x) => !x.ok)?.error).toMatch(/connection isn't set up yet/);
    expect(JSON.stringify(st.runs)).not.toMatch(/zrec/i);
    vi.unstubAllEnvs();
  });
  it("demo check: a shift marked filled drops off", async () => {
    const st = store();
    await runConfiguredSync({
      store: st,
      settingsRows: [{ key: "demo_filled", value: '["J1001"]' }],
      shiftsForMapping: async () => [...st.shifts.values()],
    });
    expect(st.shifts.has("J1001")).toBe(false);
  });
});

describe("JobAdder import sent to the server", () => {
  const lead = {
    candidate_id: "JA1",
    first_name: "Pip",
    last_name: "Marlow",
    mobile: "0400 900 101",
    suburb: "Port Douglas",
    state: "QLD",
    postcode: "4877",
    region: "Port Douglas",
    ideal_position: "Chef de Partie",
    current_position: "",
    status_label: "Active",
    date_updated: null,
    work_rights: "Citizen",
    role_families: ["chef"],
  };
  const preview = { rowsRead: 1, qldLeads: 1, skippedInApp: 0, skippedStatus: 0, skippedDoNotContact: 0, skippedNonQld: 0, skippedNoId: 0, noRoleMatched: 0 };
  const payload = (l: object) => ({ leads: [l], preview, exported_at: "2026-11-03T00:00:00.000Z" });

  it("accepts exactly the kept columns", () => {
    expect(ImportPayload.safeParse(payload(lead)).success).toBe(true);
    expect(ImportPayload.safeParse(payload({ ...lead, status_label: PLACED_TEMP_LABEL })).success).toBe(true);
  });
  it("refuses any other column (an email, an address) and any other status (Do Not Contact)", () => {
    expect(ImportPayload.safeParse(payload({ ...lead, email: "x@example.com" })).success).toBe(false);
    expect(ImportPayload.safeParse(payload({ ...lead, address: "1 Example St" })).success).toBe(false);
    expect(ImportPayload.safeParse(payload({ ...lead, status_label: "Do Not Contact" })).success).toBe(false);
    expect(ImportPayload.safeParse(payload({ ...lead, status_label: "Placed (Perm)" })).success).toBe(false);
    expect(ImportPayload.safeParse({ ...payload(lead), file: "raw" }).success).toBe(false);
  });
  it("stores a lead as a workers row with only kept fields", () => {
    const row = leadToWorkerRow(lead as never, "2026-11-06T00:00:00.000Z");
    expect(row.worker_id).toBe("ja-JA1");
    expect(Object.keys(row.lead).sort()).toEqual(
      ["candidate_id", "current_position", "date_updated", "ideal_position", "state", "status_label", "work_rights"].sort(),
    );
  });
});

describe("sign-in", () => {
  beforeEach(() => cleanup());
  it("only Signature Staff addresses", () => {
    expect(isAllowedEmail("temp@signaturestaff.com.au")).toBe(true);
    expect(isAllowedEmail("Jack@SignatureStaff.com.au ")).toBe(true);
    expect(isAllowedEmail("someone@gmail.com")).toBe(false);
    expect(isAllowedEmail("x@signaturestaff.com.au.evil.com")).toBe(false);
    expect(isAllowedEmail("x@notsignaturestaff.com.au")).toBe(false);
  });
  it("the login screen refuses other addresses before contacting the server", async () => {
    const { LoginScreen } = await import("@/components/app/LoginScreen");
    render(<LoginScreen />);
    fireEvent.change(screen.getByLabelText("Work email"), { target: { value: "someone@gmail.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    expect(await screen.findByText("Use your @signaturestaff.com.au email address.")).toBeTruthy();
  });
});

describe("database v2 access rule", () => {
  const sql = readFileSync(resolve(__dirname, "../../docs/database-v2.sql"), "utf8");
  it("refuses non-Signature Staff addresses, makes Jack, Stacey and Lorena admin + sender, everyone else tester", () => {
    expect(sql).toMatch(/if addr not like '%@signaturestaff\.com\.au' then\s+raise exception/);
    expect(sql).toMatch(/when 'jack@signaturestaff\.com\.au' then array\['admin', 'sender'\]/);
    expect(sql).toMatch(/when 'temp@signaturestaff\.com\.au' then array\['admin', 'sender'\]/);
    expect(sql).toMatch(/else array\['tester'\]/);
    expect(sql).toMatch(/when 'reception@signaturestaff\.com\.au' then array\['admin', 'sender'\]/);
    expect(sql).toMatch(/when 'reception@signaturestaff\.com\.au' then 'Lorena'/);
    expect(sql).toMatch(/create policy "admin manage roles" on public\.app_users\s+for update using \(public\.is_admin\(\)\)/);
  });
});

describe("scheduled sync endpoint", () => {
  it("lives at /api/public/cron/sync and refuses calls without the right cron secret", async () => {
    vi.stubEnv("LOVABLE_CRON_SECRET", "test-only-secret");
    const { Route } = await import("@/routes/api/public/cron/sync");
    const post = (Route.options as unknown as { server: { handlers: { POST: (o: { request: Request }) => Promise<Response> } } }).server.handlers.POST;
    const url = "http://localhost/api/public/cron/sync";
    expect((await post({ request: new Request(url, { method: "POST" }) })).status).toBe(401);
    expect((await post({ request: new Request(url, { method: "POST", headers: { authorization: "Bearer wrong" } }) })).status).toBe(401);
    vi.unstubAllEnvs();
    expect((await post({ request: new Request(url, { method: "POST", headers: { authorization: "Bearer x" } }) })).status).toBe(500);
  });
});

describe("live connection (MCP)", () => {
  // A fake MCP server: answers initialize with a session id, then tool calls.
  function fakeServer(reply: (body: { id: number; method: string; params?: { name: string } }, sid: string | null) => Response) {
    const seen: { method: string; sid: string | null }[] = [];
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const sid = (init.headers as Record<string, string>)["mcp-session-id"] ?? null;
      seen.push({ method: body.method, sid });
      return reply(body, sid);
    });
    return { fetcher, seen };
  }
  const json = (o: object, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(o), { headers: { "content-type": "application/json", ...headers } });

  beforeEach(async () => {
    (await import("@/lib/adapters/signature-staff/live")).resetMcpSession();
    vi.stubEnv("SIGNATURE_STAFF_API_KEY", "test-only-key");
    vi.stubEnv("SIGNATURE_STAFF_TRANSPORT", "mcp");
  });

  it("does the handshake once, then sends the session id with each read", async () => {
    const { createLiveSignatureAdapter } = await import("@/lib/adapters/signature-staff/live");
    const { fetcher, seen } = fakeServer((b) =>
      b.method === "initialize"
        ? json({ jsonrpc: "2.0", id: b.id, result: { protocolVersion: "2025-03-26" } }, { "mcp-session-id": "S1" })
        : b.method === "notifications/initialized"
          ? new Response(null, { status: 202 })
          : json({ jsonrpc: "2.0", id: b.id, result: { content: [{ type: "text", text: '{"shifts":[{"jobId":"X"}]}' }] } }),
    );
    const a = createLiveSignatureAdapter(fetcher);
    expect((await a.listUnfilledShifts(0, 1, 10)).map((s) => s.jobId)).toEqual(["X"]);
    await a.getSiteDetails("s");
    expect(seen.map((s) => s.method)).toEqual(["initialize", "notifications/initialized", "tools/call", "tools/call"]);
    expect(seen.slice(1).every((s) => s.sid === "S1")).toBe(true);
    vi.unstubAllEnvs();
  });

  it("reads replies sent as an event stream", async () => {
    const { createLiveSignatureAdapter } = await import("@/lib/adapters/signature-staff/live");
    const sse = (o: object) => new Response(`event: message\ndata: ${JSON.stringify(o)}\n\n`, { headers: { "content-type": "text/event-stream" } });
    const { fetcher } = fakeServer((b) =>
      b.method === "tools/call" ? sse({ jsonrpc: "2.0", id: b.id, result: { structuredContent: { workers: [{ id: "W1" }] } } }) : sse({ jsonrpc: "2.0", id: b.id, result: {} }),
    );
    const page = await createLiveSignatureAdapter(fetcher).findWorkers("C", ["ACTIVE"]);
    expect(page.items.map((w) => w.id)).toEqual(["W1"]);
    vi.unstubAllEnvs();
  });

  it("shows the server's own reason when it refuses (the 'MCP error' case), not a JSON error", async () => {
    const { call } = await import("@/lib/adapters/signature-staff/live");
    const { fetcher } = fakeServer((b) =>
      b.method === "tools/call"
        ? json({ jsonrpc: "2.0", id: b.id, result: { isError: true, content: [{ type: "text", text: "MCP error -32602: Input validation error: limit too large (zrec)" }] } })
        : json({ jsonrpc: "2.0", id: b.id, result: {} }),
    );
    const err = await call("listUnfilledShifts", {}, fetcher).catch((e: Error) => e.message);
    expect(err).toBe("The Signature Staff App refused listUnfilledShifts: MCP error -32602: Input validation error: limit too large (the Signature Staff App)");
    expect(err).not.toMatch(/JSON|zrec/i);
    vi.unstubAllEnvs();
  });

  it("explains a rejected key, and starts a fresh session when one expires", async () => {
    const { call, resetMcpSession } = await import("@/lib/adapters/signature-staff/live");
    const denied = fakeServer(() => new Response("no", { status: 401 }));
    await expect(call("listUnfilledShifts", {}, denied.fetcher)).rejects.toThrow(/didn't accept the key \(401\)\. Check SIGNATURE_STAFF_API_KEY/);
    resetMcpSession();
    let inits = 0;
    let expired = false;
    const { fetcher } = fakeServer((b) => {
      if (b.method === "initialize") return json({ jsonrpc: "2.0", id: b.id, result: {} }, { "mcp-session-id": `S${++inits}` });
      if (b.method === "tools/call" && !expired) {
        expired = true;
        return new Response("gone", { status: 404 });
      }
      return json({ jsonrpc: "2.0", id: b.id, result: { structuredContent: { ok: 1 } } });
    });
    expect(await call("getSiteDetails", { siteId: "s" }, fetcher)).toEqual({ ok: 1 });
    expect(inits).toBe(2);
    vi.unstubAllEnvs();
  });
});

describe("real-world shift data", () => {
  it("a shift with no site skips the venue lookup, and one failed lookup doesn't stop the sync", async () => {
    const { syncShifts } = await import("@/lib/sync/sync");
    const { createDemoSignatureAdapter } = await import("@/lib/adapters/signature-staff/demo");
    const base = createDemoSignatureAdapter();
    const asked: string[] = [];
    const t0 = DEMO_NOW + 3_600_000;
    const sig = {
      ...base,
      listUnfilledShifts: async () => [
        { jobId: "N1", title: "Kitchen Hand", status: "UNFILLED", clientId: "C1", clientName: "Oaks Port Douglas Resort", siteId: null, siteName: null, startDate: String(t0), endDate: String(t0 + 4 * 3_600_000), classificationId: "CL-KHD", classificationName: "Kitchen Hand", numberOfWorkersRequired: 1 },
        { jobId: "N2", title: "Cook", status: "UNFILLED", clientId: "C2", clientName: "Mystery Venue", siteId: "S-BROKEN", siteName: "Somewhere", startDate: String(t0), endDate: String(t0 + 4 * 3_600_000), classificationId: "CL-COK", classificationName: "Cook", numberOfWorkersRequired: 2 },
      ],
      getSiteDetails: async (id: string) => {
        asked.push(id);
        throw new Error("Invalid arguments");
      },
    };
    const st = new MemoryStore();
    expect(await syncShifts({ sig, store: st, now: DEMO_NOW })).toBe(true);
    expect(asked).toEqual(["S-BROKEN"]); // never asked with an empty site id
    expect(st.shifts.get("N1")).toMatchObject({ site_id: "", site_name: "Oaks Port Douglas Resort", region: "Port Douglas" });
    expect(st.shifts.get("N2")).toMatchObject({ site_id: "S-BROKEN", region: "Location unknown" });
  });
});
