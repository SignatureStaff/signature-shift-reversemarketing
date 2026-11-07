// Acceptance tests 1–20 and 22 from the spec (README "Test cases"). Test 21 renders the
// screens and lives in screens.test.tsx. All demo data.
import { describe, expect, it, vi, afterEach } from "vitest";
import { allCards, byName, demo, names, view, WEEK_HOURS } from "./helpers";
import { evaluateGroup, shiftList, type AppData } from "@/lib/app/model";
import { createDemoSignatureAdapter } from "@/lib/adapters/signature-staff/demo";
import { createLiveSignatureAdapter, call, resetMcpSession } from "@/lib/adapters/signature-staff/live";
import {
  SIGNATURE_STAFF_READ_OPERATIONS,
  WriteOperationBlocked,
  assertReadOperation,
} from "@/lib/adapters/signature-staff/types";
import { JOBADDER_READ_OPERATIONS, getJobAdderAdapter, guardJobAdderFetch } from "@/lib/adapters/jobadder";
import { refreshShift, summarizeStatus } from "@/lib/sync/sync";
import { readyInOrder, csvRows } from "@/lib/domain/eligibility";
import { buildCsv } from "@/lib/domain/texts";
import { CCC_STEP, APPROVAL_STEP } from "@/lib/domain/roles";
import { CLIENTS, CL } from "@/lib/demo/seed";
import { bne } from "@/lib/domain/time";
import { findGroup } from "@/lib/domain/shifts";

const offer = (data: AppData, jobId: string, workerId: string) =>
  data.offers.push({
    id: `o-${jobId}-${workerId}`,
    job_id: jobId,
    worker_id: workerId,
    offered_by: "Jack",
    offered_at: new Date(data.now).toISOString(),
    status: "offered",
  });

describe("Tests 1–3: audit flags", () => {
  it("1. Alice Fairweather (NSW competency card) is never Ready, Not eligible with the reason", async () => {
    const { data } = await demo();
    for (const job of ["J1001", "J1004"]) {
      const v = view(data, job);
      expect(names(v.evaluation.ready)).not.toContain("Alice Fairweather");
      expect(byName(v.evaluation.notEligible, "Alice Fairweather")?.reason).toMatch(/^Audit flag: NSW competency card/);
    }
  });
  it("2. Bianca Holloway (NSW competency card) is Not eligible", async () => {
    const { data } = await demo();
    const v = view(data, "J1001");
    expect(names(v.evaluation.ready)).not.toContain("Bianca Holloway");
    expect(byName(v.evaluation.notEligible, "Bianca Holloway")?.reason).toMatch(/NSW competency card/);
  });
  it("3. Cora Pennington (Victorian RSA) is Not eligible", async () => {
    const { data } = await demo();
    const v = view(data, "J1004");
    expect(names(v.evaluation.ready)).not.toContain("Cora Pennington");
    expect(byName(v.evaluation.notEligible, "Cora Pennington")?.reason).toMatch(/Victorian RSA/);
  });
});

describe("Tests 4–5: Arcadia Chef de Partie (Townsville)", () => {
  it("4. one person is Ready for both parts; after an offer on one they stay Ready for the other with Split shift", async () => {
    const { data } = await demo();
    expect(names(view(data, "J1002").evaluation.ready)).toContain("Milo Hartigan");
    expect(names(view(data, "J1003").evaluation.ready)).toContain("Milo Hartigan");
    offer(data, "J1002", "W-MILO");
    const after = byName(view(data, "J1003").evaluation.ready, "Milo Hartigan");
    expect(after).toBeDefined();
    expect(after!.notes.join(" ")).toMatch(/Split shift with Arcadia/);
  });
  it("5. Townsville staff only; Milo, Arlo and Juno in the top 3", async () => {
    const { data } = await demo();
    const ready = view(data, "J1002").evaluation.ready;
    expect(new Set(names(ready.slice(0, 3)))).toEqual(new Set(["Milo Hartigan", "Arlo Kettering", "Juno Calloway"]));
    expect(ready.every((c) => c.region === "Townsville")).toBe(true);
  });
});

describe("Tests 6–8: working hours", () => {
  it("6. Iris is Ready for Oaks with 'Split shift with Sheraton'", async () => {
    const { data } = await demo();
    const c = byName(view(data, "J1004").evaluation.ready, "Iris Montgomery");
    expect(c?.notes.join(" ")).toMatch(/Split shift with Sheraton/);
  });
  it("7. with Sheraton running to 11:30pm she is Not eligible: Would work 12.5h (max 12h)", async () => {
    const { data } = await demo();
    const late = bne(2026, 11, 6, 23, 30);
    data.bookings = data.bookings.map((b) =>
      b.worker_id === "W-IRIS" && b.client_id === CLIENTS.sheraton.clientId && Date.parse(b.start_at) > data.now
        ? { ...b, end_at: new Date(late).toISOString() }
        : b,
    );
    const c = byName(view(data, "J1004").evaluation.notEligible, "Iris Montgomery");
    expect(c?.reason).toBe("Would work 12.5h (max 12h)");
  });
  it("8. booked Cairns Thu 4pm–11pm, candidate Fri 6am–2pm → Not eligible, span over 16h", async () => {
    const { data } = await demo();
    const c = byName(view(data, "J1009").evaluation.notEligible, "Teddy Marlowe");
    expect(c?.reason).toMatch(/^Span would be 22h \(max 16h\)$/);
  });
});

describe("Test 9: Oaks Port Douglas housekeeping", () => {
  it("orders Otis, Jasper, Maisie, then Jemima; locals before Cairns; Cairns carry the travel charge", async () => {
    const { data } = await demo();
    const ready = names(view(data, "J1004").evaluation.ready);
    const idx = (n: string) => ready.indexOf(n);
    expect(idx("Otis Blackwood")).toBe(0);
    expect(idx("Otis Blackwood")).toBeLessThan(idx("Jasper Thorne"));
    expect(idx("Jasper Thorne")).toBeLessThan(idx("Maisie Lockhart"));
    expect(idx("Maisie Lockhart")).toBeLessThan(idx("Jemima Ashdown"));
    const jade = byName(view(data, "J1004").evaluation.ready, "Jemima Ashdown");
    expect(jade?.notes).toContain("Client pays 2hr travel");
  });
});

describe("Test 10: a shift filled in the source", () => {
  it("drops off the list after refresh and the shift is marked filled", async () => {
    const { data, store } = await demo();
    expect(findGroup(shiftList(data, WEEK_HOURS), "J1001")).toBeDefined();
    const sig = createDemoSignatureAdapter({
      filled: ["J1001"],
      extraBookings: [
        {
          workerId: "W-ADA",
          jobId: "J1001",
          ...CLIENTS.sheraton,
          classificationId: CL.steward.id,
          classificationName: CL.steward.name,
          startDate: String(bne(2026, 11, 5, 7)),
          endDate: String(bne(2026, 11, 5, 15)),
        },
      ],
    });
    const res = await refreshShift({ sig, store, shift: store.shifts.get("J1001")!, now: data.now });
    expect(res).toEqual({ ok: true, unfilled: false });
    expect(store.shifts.get("J1001")?.status).toBe("FILLED");
    const after: AppData = { ...data, shifts: [...store.shifts.values()] };
    expect(findGroup(shiftList(after, WEEK_HOURS), "J1001")).toBeUndefined();
  });
});

describe("Tests 11–14: eligibility rules", () => {
  it("11. Convention Centre: every approved worker is Ready (approval in the app is the document check)", async () => {
    const { data } = await demo();
    const v = view(data, "J1005");
    const ready = names(readyInOrder(v.evaluation));
    expect(ready).toContain("Nico Brightwater");
    expect(ready).toContain("Elsie Fenwick");
    const elsie = byName(readyInOrder(v.evaluation), "Elsie Fenwick")!;
    expect(elsie.notes.some((n) => /Convention Centre/.test(n))).toBe(false);
    expect(elsie.text).toMatch(/Are you available\? Reply YES and we'll confirm\.$/);
    expect(v.evaluation.onboarding.every((c) => !c.progress?.startsWith("Approved"))).toBe(true);
  });
  it("12. licensed bar shift with RSA expired 3 Oct 2026 → Not eligible", async () => {
    const { data } = await demo();
    expect(byName(view(data, "J1006").evaluation.notEligible, "Clem Ashby")?.reason).toBe(
      "RSA or RMLV expired on 3 Oct 2026",
    );
  });
  it("13. PENDING at 64% missing food safety → Needs onboarding with the step and approval", async () => {
    const { data } = await demo();
    const c = byName(view(data, "J1001").evaluation.onboarding, "Rory Castellan");
    expect(c?.steps).toEqual(["Upload: Food Safety Certificate", APPROVAL_STEP]);
    expect(c?.progress).toBe("Signing up, 64% done");
  });
  it("14. no postcode or suburb and no past shifts → Location unknown at the end of Ready, not dropped", async () => {
    const { data } = await demo();
    data.bookings = data.bookings.filter((b) => b.worker_id !== "W-SOL");
    const v = view(data, "J1001");
    expect(names(v.evaluation.unknown)).toContain("Sol Everly");
    expect(readyInOrder(v.evaluation).at(-1)?.group).toBe("unknown");
  });

  it("14b. no address yet but past shifts in Cairns → placed as Cairns, not Location unknown", async () => {
    const { data } = await demo();
    const v = view(data, "J1001"); // Port Douglas shift
    const sol = readyInOrder(v.evaluation).find((c) => c.name === "Sol Everly");
    expect(sol?.group).toBe("ready");
    expect(sol?.region).toBe("Cairns");
    expect(sol?.reason).toMatch(/^Works in Cairns, travel \(no address yet\)/);
    expect(names(v.evaluation.unknown)).not.toContain("Sol Everly");
  });
});

describe("Test 15: texts, CSV, no sending", () => {
  it("has no 'zrec' in any text or CSV and nothing is sent", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { data } = await demo();
    const list = shiftList(data, WEEK_HOURS);
    let all = "";
    for (const g of list.groups) {
      const v = evaluateGroup(data, g);
      all += allCards(v).map((c) => c.text ?? "").join("\n") + v.booleanSearch + v.jobBrief;
      all += buildCsv(csvRows(v.evaluation, data.settings));
    }
    expect(all.length).toBeGreaterThan(1000);
    expect(all).not.toMatch(/zrec/i);
    expect(buildCsv([{ group: "x", name: "y", phone: "", text: "from zrec" }])).not.toMatch(/zrec/i);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe("Test 16: the Signature Staff App times out", () => {
  it("keeps the last good data, marks it stale and shows the source as failed", async () => {
    const { data, store } = await demo();
    const before = store.shifts.size;
    const later = data.now + 2 * 3_600_000;
    const { data: after } = await demo({ store, failing: true, now: later });
    expect(store.shifts.size).toBe(before);
    expect(after.shifts.filter((s) => s.status === "UNFILLED").length).toBeGreaterThan(0);
    const status = summarizeStatus({ runs: after.runs, shiftsRefreshedAt: null, modes: after.modes, now: later });
    expect(status.stale.shifts).toBe(true);
    expect(status.problems.join(" ")).toMatch(/Shift data is from .*the Signature Staff App didn't answer/);
  });
});

describe("Test 17: Stacey's chef case", () => {
  it("all 14 qualifying chefs are reachable, the count says 14, and the 12th can be offered", async () => {
    const { data } = await demo();
    const v = view(data, "J1010");
    const list = readyInOrder(v.evaluation);
    expect(list).toHaveLength(14);
    expect(v.evaluation.pool.total).toBe(14);
    expect(v.poolLine).toMatch(/^14 approved Chef de Partie staff: 13 in Port Douglas · 1 from Cairns \(travel\)$/);
    expect(list.slice(0, data.settings.top_ready)).toHaveLength(10);
    const twelfth = list[11]!;
    offer(data, "J1010", twelfth.worker_id);
    expect(readyInOrder(view(data, "J1010").evaluation).find((c) => c.worker_id === twelfth.worker_id)?.offerId).toBeTruthy();
  });
});

describe("Test 18: Port Douglas locals first", () => {
  it("lists every Port Douglas / Mossman local before Cairns; Cairns carry the charge; Townsville absent", async () => {
    const { data } = await demo();
    const ready = view(data, "J1004").evaluation.ready;
    const firstCairns = ready.findIndex((c) => c.region === "Cairns");
    const lastLocal = ready.map((c) => c.region).lastIndexOf("Port Douglas");
    expect(firstCairns).toBeGreaterThan(lastLocal);
    expect(ready.filter((c) => c.region === "Cairns").every((c) => c.notes.includes("Client pays 2hr travel"))).toBe(true);
    expect(names(ready)).toContain("Jasper Thorne"); // Mossman counts as Port Douglas
    expect(names(allCards(view(data, "J1004")))).not.toContain("Ava Thompson");
  });
});

describe("Test 19: pending reasons", () => {
  it("shows both real steps, Approval by Signature Staff, and a final-stage draft", async () => {
    const { data } = await demo();
    const onb = view(data, "J1006").evaluation.onboarding;
    const priya = byName(onb, "Priya Shah");
    // At 100%: invite them to join; we send the contract via JobAdder. No "sign in the app", no doc list.
    expect(priya?.steps).toEqual(["Contract to sign (we send it via JobAdder)", "Upload: RSA", APPROVAL_STEP]);
    expect(priya?.text).toMatch(/The final stage before we can approve your account in the app is to sign some documents, including your casual employment contract/);
    expect(priya?.text).not.toMatch(/sign your contract|finish your (profile|onboarding)/i);
    expect(priya?.text).not.toMatch(/book you in/i);
    expect(names(onb).indexOf("Priya Shah")).toBeLessThan(names(onb).indexOf("Leo Park")); // 100% first
  });
});

describe("Test 20: recruit copy", () => {
  it("every shift has a job brief and a Boolean string with its region", async () => {
    const { data } = await demo();
    for (const g of shiftList(data, WEEK_HOURS).groups) {
      const v = evaluateGroup(data, g);
      expect(v.jobBrief.length).toBeGreaterThan(20);
      expect(v.booleanSearch).toMatch(/ AND \(/);
      if (g.shift.region !== "Location unknown") {
        const word = { "Port Douglas": "Port Douglas", Cairns: "Cairns", Townsville: "Townsville" }[g.shift.region as string];
        if (word) expect(v.booleanSearch).toContain(word);
      }
    }
    const arcadia = view(data, "J1002");
    expect(arcadia.booleanSearch).toContain("Townsville");
    expect(arcadia.booleanSearch).toMatch(/chef de partie/);
    expect(arcadia.jobBrief).toMatch(/Pay: ___/);
  });
});

describe("Test 22: no write calls", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("the Signature Staff App adapters expose only the read operations", () => {
    for (const adapter of [createDemoSignatureAdapter(), createLiveSignatureAdapter()]) {
      const ops = Object.keys(adapter).filter((k) => k !== "mode");
      expect(ops.sort()).toEqual([...SIGNATURE_STAFF_READ_OPERATIONS].sort());
    }
  });
  it("any other operation name throws before a request is sent", async () => {
    vi.stubEnv("SIGNATURE_STAFF_API_KEY", "dummy-test-value");
    vi.stubEnv("SIGNATURE_STAFF_TRANSPORT", "mcp");
    const fetcher = vi.fn();
    for (const op of ["assignWorkerToShift", "setWorkerStatus", "notifySelectedWorkersAboutShift", "createShift"]) {
      expect(() => assertReadOperation(op)).toThrow(WriteOperationBlocked);
      await expect(call(op, {}, fetcher)).rejects.toThrow(WriteOperationBlocked);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("the live adapter only ever sends read operations", async () => {
    vi.stubEnv("SIGNATURE_STAFF_API_KEY", "dummy-test-value");
    vi.stubEnv("SIGNATURE_STAFF_TRANSPORT", "mcp");
    resetMcpSession();
    const sent: string[] = [];
    const methods = new Set<string>();
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      methods.add(body.method);
      if (body.method === "tools/call") sent.push(body.params.name);
      return new Response(JSON.stringify({ id: body.id, result: { structuredContent: { shifts: [], workers: [], blockers: [], address: {} } } }));
    });
    const a = createLiveSignatureAdapter(fetcher);
    await a.listUnfilledShifts(0, 1, 1);
    await a.getSiteDetails("s");
    await a.findWorkers("c", ["ACTIVE"]);
    await a.listShiftsForTenant(0, 1, ["FILLED"]);
    await a.recommendWorkersForUnfilledShifts(["j"], 25);
    await a.getWorkerDetails("w");
    await a.getWorkerOnboardingSummary("w");
    await a.verifyWorkerContractStatus("w");
    await a.listWorkersMissingRequiredDocuments();
    await a.listClassifications();
    expect(new Set(sent)).toEqual(new Set(SIGNATURE_STAFF_READ_OPERATIONS));
    // Besides the reads, only the MCP handshake is ever sent.
    expect([...methods].sort()).toEqual(["initialize", "notifications/initialized", "tools/call"]);
  });
  it("the JobAdder adapter exposes only reads and blocks any write request", async () => {
    const demoJa = getJobAdderAdapter("demo")!;
    expect(Object.keys(demoJa).filter((k) => k !== "mode").sort()).toEqual([...JOBADDER_READ_OPERATIONS].sort());
    const inner = vi.fn(async () => new Response("{}"));
    const guarded = guardJobAdderFetch(inner);
    expect(() => guarded("https://api.jobadder.com/v2/candidates/1", { method: "PUT" })).toThrow(/Blocked/);
    expect(() => guarded("https://api.jobadder.com/v2/candidates", { method: "POST" })).toThrow(/Blocked/);
    expect(() => guarded("https://api.jobadder.com/v2/placements", { method: "GET" })).toThrow(/Blocked/);
    expect(inner).not.toHaveBeenCalled();
    await guarded("https://api.jobadder.com/v2/candidates?limit=100", { method: "GET" });
    await guarded("https://id.jobadder.com/connect/token", { method: "POST" });
    expect(inner).toHaveBeenCalledTimes(2);
  });
  it("JobAdder is off by default", async () => {
    const { data } = await demo();
    expect(data.modes.jobadder).toBe("off");
    expect(data.workers.some((w) => w.source === "jobadder")).toBe(false);
  });
});
