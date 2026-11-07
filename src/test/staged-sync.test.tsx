import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryStore } from "@/lib/sync/store";
import {
  CUT_OFF_ERROR,
  historyWindows,
  HISTORY_CHUNK_MS,
  needsLookup,
  pendingSteps,
  STALE_RUN_MS,
  syncStaff,
} from "@/lib/sync/sync";
import { createLiveSignatureAdapter, resetMcpSession } from "@/lib/adapters/signature-staff/live";
import { onboardingText } from "@/lib/domain/texts";
import { evaluateShift, regionFromBookings } from "@/lib/domain/eligibility";
import {
  DEFAULT_SETTINGS,
  type BookingRow,
  type ShiftRow,
  type WorkerRow,
} from "@/lib/domain/types";
import type { SignatureStaffAdapter, RawFoundWorker } from "@/lib/adapters/signature-staff/types";
import { DAY } from "@/lib/domain/time";

const NOW = Date.UTC(2026, 10, 6, 10, 0, 0);
const CLS = "housekeeper";

function bigTenant(n: number, opts: { findDelayMs?: number; findHangs?: boolean } = {}) {
  const workers: RawFoundWorker[] = Array.from({ length: n }, (_, i) => ({
    id: `w${i}`,
    firstName: `First${i}`,
    lastName: `Last${i}`,
    classificationIds: [CLS],
    status: "ACTIVE",
    onboardingPercentage: 100,
  }));
  const calls = { details: 0, history: 0, find: 0, recommend: 0, detailIds: [] as string[] };
  const sig: SignatureStaffAdapter = {
    mode: "live",
    listUnfilledShifts: async () => [],
    getSiteDetails: async () => ({ address: {} }),
    findWorkers: async (_cid, statuses) => {
      calls.find++;
      if (opts.findHangs) await new Promise(() => undefined);
      if (opts.findDelayMs) await new Promise((r) => setTimeout(r, opts.findDelayMs));
      return { items: statuses.includes("ACTIVE") ? workers : [], nextPageToken: null };
    },
    listShiftsForTenant: async () => {
      calls.history++;
      return { items: [], nextPageToken: null };
    },
    recommendWorkersForUnfilledShifts: async () => {
      calls.recommend++;
      return [];
    },
    getWorkerDetails: async (id) => {
      calls.details++;
      calls.detailIds.push(id);
      return {
        id,
        status: "ACTIVE",
        phoneNumber: "0400000000",
        address: { postcode: "4870", suburb: "Cairns" },
      };
    },
    getWorkerOnboardingSummary: async () => ({ blockers: [] }),
    verifyWorkerContractStatus: async () => ({ contractStatuses: [] }),
    listWorkersMissingRequiredDocuments: async () => ({ workers: [], nextPageToken: null }),
    listClassifications: async () => [],
  };
  return { sig, calls };
}

const openShifts = [{ job_id: "j1", client_id: "c1", classification_id: CLS }];

describe("staged staff sync", () => {
  it("saves the whole staff list even when the budget only covers some detail lookups", async () => {
    const { sig, calls } = bigTenant(180);
    const store = new MemoryStore();
    const ok = await syncStaff({
      sig,
      store,
      now: NOW,
      openShifts,
      budgets: { details: { calls: 50, ms: 60_000 } },
    });
    expect(ok).toBe(true);
    expect(store.workers.size).toBe(180);
    expect(calls.details).toBeLessThan(180);
    expect(calls.details).toBeGreaterThan(0);
    const withPhone = [...store.workers.values()].filter((w) => w.phone).length;
    expect(withPhone).toBe(calls.details);
    expect(store.runs.at(-1)).toMatchObject({ source: "staff", ok: true, rows_read: 180 });
  });

  it("later syncs pick up where the last one stopped, oldest lookups first", async () => {
    const { sig } = bigTenant(180);
    const store = new MemoryStore();
    for (let i = 0; i < 6; i++)
      await syncStaff({
        sig,
        store,
        now: NOW + i * 60_000,
        openShifts,
        budgets: { details: { calls: 50, ms: 60_000 } },
      });
    expect([...store.workers.values()].every((w) => w.phone === "0400000000")).toBe(true);
  });

  it("with every stage's budget at zero nothing but the list is read, and it is still saved", async () => {
    const { sig, calls } = bigTenant(30);
    const store = new MemoryStore();
    const none = { calls: 0, ms: 0 };
    await syncStaff({
      sig,
      store,
      now: NOW,
      openShifts,
      budgets: { ratings: none, details: none, history: none },
    });
    expect(store.workers.size).toBe(30);
    expect(calls.details).toBe(0);
    expect(calls.history).toBe(0);
  });

  it("a slow pool listing (many roles) doesn't use up the phone/address lookups", async () => {
    // 40 roles → 80 slow findWorkers calls (~1.6s), 300 open shifts → many recommendation batches.
    // Under the old shared budget this left nothing for lookups; each stage now has its own.
    const { sig, calls } = bigTenant(120, { findDelayMs: 20 });
    const store = new MemoryStore();
    const manyShifts = Array.from({ length: 300 }, (_, i) => ({
      job_id: `j${i}`,
      client_id: "c1",
      classification_id: i < 40 ? `role${i}` : CLS,
    }));
    const ok = await syncStaff({
      sig,
      store,
      now: NOW,
      openShifts: manyShifts,
      budgets: { details: { calls: 60, ms: 1_000 } },
    });
    expect(ok).toBe(true);
    expect(calls.find).toBe(82);
    expect(calls.recommend).toBeLessThanOrEqual(3); // ratings capped, not 15 batches
    expect(calls.details).toBeGreaterThanOrEqual(40);
    expect([...store.workers.values()].filter((w) => w.phone).length).toBe(calls.details);
  });

  it("people already saved with no phone are looked up before anyone else", async () => {
    const { sig, calls } = bigTenant(60);
    const store = new MemoryStore();
    // 40 looked up 8 days ago (stale, have a phone); 20 saved earlier but never looked up.
    for (let i = 0; i < 60; i++)
      store.workers.set(`w${i}`, {
        worker_id: `w${i}`,
        source: "app",
        first_name: `First${i}`,
        last_name: `Last${i}`,
        phone: i < 40 ? "0411111111" : null,
        postcode: i < 40 ? "4870" : null,
        suburb: null,
        region: null,
        status: "ACTIVE",
        classification_ids: [CLS],
        rating: null,
        onboarding_pct: 100,
        onboarding_steps: [],
        refreshed_at: i < 40 ? new Date(NOW - 8 * DAY).toISOString() : new Date(0).toISOString(),
      } as never);
    await syncStaff({
      sig,
      store,
      now: NOW,
      openShifts,
      budgets: { details: { calls: 20, ms: 60_000 } },
    });
    expect(calls.detailIds.slice(0, 20).sort()).toEqual(
      Array.from({ length: 20 }, (_, i) => `w${i + 40}`).sort(),
    );
  });

  it("history windows: around today first, older ones rotate between runs", () => {
    const from = NOW - 90 * DAY;
    const to = NOW + 14 * DAY;
    const a = historyWindows(from, to, NOW - 14 * DAY, to, 0);
    const b = historyWindows(from, to, NOW - 14 * DAY, to, 3);
    expect(a.length).toBe(Math.ceil((to - from) / HISTORY_CHUNK_MS));
    expect(new Set(a.map(([x]) => x))).toEqual(new Set(b.map(([x]) => x)));
    const near = a.filter(([x, y]) => x < to && y > NOW - 14 * DAY).length;
    expect(a.slice(0, near).every(([x, y]) => x < to && y > NOW - 14 * DAY)).toBe(true);
    expect(a[near]).not.toEqual(b[near]);
  });
});

describe("staff sync can't be cut off before lookups run", () => {
  const savedNoPhone = (id: string): WorkerRow => ({
    worker_id: id,
    source: "app",
    first_name: "Saved",
    last_name: id,
    phone: null,
    postcode: null,
    suburb: null,
    region: "Location unknown",
    status: "ACTIVE",
    classification_ids: [CLS],
    rating: null,
    onboarding_pct: 100,
    onboarding_steps: [],
    refreshed_at: new Date(0).toISOString(),
  });

  it("listing that would take far too long is capped; lookups still run and save in the same sync", async () => {
    // 40 roles × 2 status lists × 400ms each ≈ 8s of listing at 4 at a time; the whole sync has 2s.
    const { sig, calls } = bigTenant(120, { findDelayMs: 400 });
    const store = new MemoryStore();
    const shifts = Array.from({ length: 40 }, (_, i) => ({
      job_id: `j${i}`,
      client_id: "c1",
      classification_id: `role${i}`,
    }));
    shifts.push({ job_id: "jh", client_id: "c1", classification_id: CLS });
    const t0 = Date.now();
    const ok = await syncStaff({
      sig,
      store,
      now: NOW,
      openShifts: shifts,
      deadline: Date.now() + 2_000,
      budgets: { listing: { calls: 400, ms: 500 } },
    });
    expect(Date.now() - t0).toBeLessThan(2_600);
    expect(ok).toBe(true);
    expect(calls.find).toBeLessThan(82); // listing stopped early
    expect(calls.details).toBeGreaterThan(0); // …and lookups still ran
    expect([...store.workers.values()].filter((w) => w.phone).length).toBe(calls.details);
    expect(store.runs.at(-1)).toMatchObject({ source: "staff", ok: true });
    expect(store.runs.at(-1)?.finished_at).toBeTruthy();
  });

  it("a listing call that never answers doesn't stop lookups for staff already saved", async () => {
    const { sig, calls } = bigTenant(0, { findHangs: true });
    const store = new MemoryStore();
    for (let i = 0; i < 25; i++) store.workers.set(`s${i}`, savedNoPhone(`s${i}`));
    const ok = await syncStaff({
      sig,
      store,
      now: NOW,
      openShifts,
      deadline: Date.now() + 1_500,
      budgets: { listing: { calls: 400, ms: 300 } },
    });
    expect(ok).toBe(true);
    expect(calls.details).toBe(25);
    expect([...store.workers.values()].every((w) => w.phone === "0400000000")).toBe(true);
    expect([...store.workers.values()].every((w) => w.status === "ACTIVE")).toBe(true); // not dropped as gone
    expect(store.runs.at(-1)?.finished_at).toBeTruthy();
  });

  it("doesn't start a second staff sync on top of one still running", async () => {
    const { sig, calls } = bigTenant(10);
    const store = new MemoryStore();
    await store.startRun("staff", new Date(NOW - 60_000).toISOString()); // started a minute ago, still open
    const ok = await syncStaff({ sig, store, now: NOW, openShifts });
    expect(ok).toBe(false);
    expect(calls.find).toBe(0);
    expect(store.runs).toHaveLength(1);
  });

  it("closes a run the host cut off, then syncs", async () => {
    const { sig } = bigTenant(10);
    const store = new MemoryStore();
    const old = await store.startRun("staff", new Date(NOW - STALE_RUN_MS - 1).toISOString());
    const ok = await syncStaff({ sig, store, now: NOW, openShifts });
    expect(ok).toBe(true);
    expect(store.runs.find((r) => r.id === old)).toMatchObject({ ok: false, error: CUT_OFF_ERROR });
    expect(store.runs.find((r) => r.id === old)?.finished_at).toBeTruthy();
    expect(store.runs.at(-1)).toMatchObject({ ok: true, rows_read: 10 });
  });
});

describe("phone and address from the real reply shape", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reads phone and address from { worker: … }", async () => {
    vi.stubEnv("SIGNATURE_STAFF_API_KEY", "dummy-test-value");
    vi.stubEnv("SIGNATURE_STAFF_TRANSPORT", "mcp");
    resetMcpSession();
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const worker = {
        id: "w1",
        phoneNumber: "+61481575484",
        address: { postcode: "4870", suburb: "Cairns City" },
        status: "PENDING",
      };
      return new Response(
        JSON.stringify({ id: body.id, result: { structuredContent: { worker, tenantId: "t" } } }),
      );
    });
    const d = await createLiveSignatureAdapter(fetcher).getWorkerDetails("w1");
    expect(d.phoneNumber).toBe("+61481575484");
    expect(d.address?.suburb).toBe("Cairns City");
  });

  it("people saved empty by the old reader are due again; people with details aren't", () => {
    const base = {
      worker_id: "a",
      source: "app" as const,
      first_name: "A",
      last_name: "B",
      region: "Location unknown",
      status: "ACTIVE",
      classification_ids: [],
      rating: null,
      onboarding_pct: 100,
      onboarding_steps: [],
    };
    const empty = {
      ...base,
      phone: null,
      postcode: null,
      suburb: null,
      refreshed_at: new Date(NOW - DAY).toISOString(),
    };
    const filled = {
      ...base,
      phone: "0400000000",
      postcode: "4870",
      suburb: "Cairns",
      refreshed_at: empty.refreshed_at,
    };
    expect(needsLookup(empty, NOW)).toBe(true);
    expect(needsLookup(filled, NOW)).toBe(false);
    expect(
      needsLookup({ ...filled, refreshed_at: new Date(NOW - 8 * DAY).toISOString() }, NOW),
    ).toBe(true);
  });
});

describe("pending staff: real steps on the card, the right text for 100% and below", () => {
  const optional = [
    { pageKey: "tellUsAboutYou", questionKey: "middleName", questionTitle: "Middle Name" },
    { pageKey: "tellUsAboutYou", questionKey: "preferredName", questionTitle: "Preferred Name" },
    {
      pageKey: "workQualifications",
      questionKey: "blueCardWwcc",
      questionTitle: "Blue Card - WWCC",
    },
  ];
  const unsigned = { contractStatuses: [{ requiresAction: true, isAgreedTo: false }] };
  const shift = {
    role: "Housekeeper",
    site_name: "Townsville Lakes Holiday Park",
    start: NOW + DAY,
    end: NOW + DAY + 5.5 * 3_600_000,
  };

  it("at 100% only an unsigned contract and missing required documents count", () => {
    expect(
      pendingSteps({ pct: 100, blockers: optional, contract: unsigned, missingDocs: [] }),
    ).toEqual(["Contract to sign (we send it via JobAdder)"]);
    expect(
      pendingSteps({
        pct: 100,
        blockers: optional,
        contract: unsigned,
        missingDocs: ["rsa", "foodSafetyCertificate"],
      }),
    ).toEqual([
      "Contract to sign (we send it via JobAdder)",
      "Upload: RSA",
      "Upload: Food Safety Certificate",
    ]);
    expect(
      pendingSteps({
        pct: 100,
        blockers: optional,
        contract: { contractStatuses: [] },
        missingDocs: [],
      }),
    ).toEqual([]);
  });

  it("both templates: same shape, only the middle sentence changes", async () => {
    const { formatWhen } = await import("@/lib/domain/time");
    const when = formatWhen(shift.start, shift.end);
    const venue = "Pullman Cairns International – Kitchen";
    const s2 = { ...shift, role: "Commis Chef", site_name: venue };
    const full = onboardingText(
      "Massimo",
      s2,
      ["Contract to sign (we send it via JobAdder)", "Upload: RSA", "Approval by Signature Staff"],
      {
        profileComplete: true,
      },
    );
    expect(full).toBe(
      `Hi Massimo, it's Signature Staff. We have a Commis Chef shift at ${venue} on ${when}. ` +
        "The final stage before we can approve your account in the app is to sign some documents, including your casual employment contract, so you can claim shifts like this. " +
        "Reply here for the next steps. Thanks, Signature Staff.",
    );
    const partial = onboardingText("Leo", s2, [
      "Complete: Bank details",
      "Approval by Signature Staff",
    ]);
    expect(partial).toBe(
      `Hi Leo, it's Signature Staff. We have a Commis Chef shift at ${venue} on ${when}. ` +
        "Finish your onboarding in the Signature Staff App so you can claim shifts like this. " +
        "Reply here for the next steps. Thanks, Signature Staff.",
    );
    for (const t of [full, partial]) {
      expect(t).not.toMatch(/sign your contract in the Signature Staff App/i);
      expect(t).not.toMatch(/book you|you're booked|confirmed|we'll book/i);
    }
  });

  it("a staff sync saves those steps for a pending worker", async () => {
    const { sig } = bigTenant(0);
    sig.findWorkers = async (_cid, statuses) => ({
      items: statuses.includes("PENDING")
        ? [
            {
              id: "p1",
              firstName: "Andrea",
              lastName: "P",
              classificationIds: [CLS],
              status: "PENDING",
              onboardingPercentage: 100,
            },
          ]
        : [],
      nextPageToken: null,
    });
    sig.getWorkerOnboardingSummary = async () => ({ blockers: optional });
    sig.verifyWorkerContractStatus = async () => unsigned;
    sig.listWorkersMissingRequiredDocuments = async () => ({
      workers: [{ workerId: "p1", missingRequiredTags: ["rsa"] }],
      nextPageToken: null,
    });
    const store = new MemoryStore();
    await syncStaff({ sig, store, now: NOW, openShifts });
    expect(store.workers.get("p1")?.onboarding_steps).toEqual([
      "Contract to sign (we send it via JobAdder)",
      "Upload: RSA",
    ]);
  });
});

describe("staff with no address yet are placed by where they've worked", () => {
  const booking = (worker_id: string, region: string | null, daysAgo: number): BookingRow => ({
    worker_id,
    job_id: `b-${worker_id}-${daysAgo}`,
    client_id: "c-old",
    client_name: "Old Client",
    site_id: null,
    site_name: null,
    classification_id: CLS,
    role: "Housekeeper",
    start_at: new Date(NOW - daysAgo * DAY).toISOString(),
    end_at: new Date(NOW - daysAgo * DAY + 6 * 3_600_000).toISOString(),
    region,
  });
  const worker = (id: string): WorkerRow => ({
    worker_id: id,
    source: "app",
    first_name: id,
    last_name: "Worker",
    phone: null,
    postcode: null,
    suburb: null,
    region: "Location unknown",
    status: "ACTIVE",
    classification_ids: [CLS],
    rating: null,
    onboarding_pct: 100,
    onboarding_steps: [],
    refreshed_at: new Date(0).toISOString(),
  });
  const townsvilleShift: ShiftRow = {
    job_id: "tsv",
    role: "Housekeeper",
    classification_id: CLS,
    client_id: "c-eureka",
    client_name: "Eureka Holdings",
    site_id: "s1",
    site_name: "Townsville Lakes Holiday Park",
    site_postcode: "4814",
    region: "Townsville",
    start_at: new Date(NOW + 2 * DAY).toISOString(),
    end_at: new Date(NOW + 2 * DAY + 5.5 * 3_600_000).toISOString(),
    needed: 1,
    status: "UNFILLED",
    refreshed_at: new Date(NOW).toISOString(),
  };

  it("most past shifts wins; unplaced or future shifts don't count", () => {
    expect(
      regionFromBookings(
        [booking("a", "Cairns", 5), booking("a", "Cairns", 9), booking("a", "Townsville", 2)],
        NOW,
      ),
    ).toBe("Cairns");
    expect(
      regionFromBookings([booking("a", null, 5), booking("a", "Location unknown", 6)], NOW),
    ).toBeNull();
    expect(regionFromBookings([booking("a", "Cairns", -3)], NOW)).toBeNull();
  });

  it("a Townsville shift leaves out Cairns and Port Douglas people with no address, keeps Townsville ones", () => {
    const e = evaluateShift({
      shift: townsvilleShift,
      workers: [worker("cairns"), worker("pd"), worker("tsv"), worker("nohistory")],
      bookings: [
        booking("cairns", "Cairns", 10),
        booking("pd", "Port Douglas", 4),
        booking("tsv", "Townsville", 7),
      ],
      offers: [],
      offerShifts: [],
      flags: [],
      clearances: [],
      favourites: [],
      settings: DEFAULT_SETTINGS,
      now: NOW,
    });
    const all = [...e.ready, ...e.unknown, ...e.onboarding, ...e.notEligible].map(
      (c) => c.worker_id,
    );
    expect(all).not.toContain("cairns");
    expect(all).not.toContain("pd");
    expect(e.ready.map((c) => c.worker_id)).toEqual(["tsv"]);
    expect(e.ready[0]?.reason).toMatch(/^Works in Townsville \(no address yet\)/);
    expect(e.unknown.map((c) => c.worker_id)).toEqual(["nohistory"]); // nothing to place them by
  });
});

describe("Needs onboarding uses the same area rule", () => {
  it("a Townsville shift doesn't suggest Cairns or unplaced pending staff for onboarding", () => {
    const pending = (id: string, region: string): WorkerRow => ({
      worker_id: id,
      source: "app",
      first_name: id,
      last_name: "Worker",
      phone: null,
      postcode: null,
      suburb: null,
      region,
      status: "PENDING",
      classification_ids: [CLS],
      rating: null,
      onboarding_pct: 100,
      onboarding_steps: ["Contract to sign (we send it via JobAdder)"],
      refreshed_at: new Date(NOW).toISOString(),
    });
    const e = evaluateShift({
      shift: {
        job_id: "tsv",
        role: "Housekeeper",
        classification_id: CLS,
        client_id: "c",
        client_name: "Eureka Holdings",
        site_id: "s",
        site_name: "Townsville Lakes Holiday Park",
        site_postcode: "4814",
        region: "Townsville",
        start_at: new Date(NOW + DAY).toISOString(),
        end_at: new Date(NOW + DAY + 5.5 * 3_600_000).toISOString(),
        needed: 1,
        status: "UNFILLED",
        refreshed_at: new Date(NOW).toISOString(),
      },
      workers: [
        pending("cairns", "Cairns"),
        pending("pd", "Port Douglas"),
        pending("unplaced", "Location unknown"),
        pending("tsv", "Townsville"),
      ],
      bookings: [],
      offers: [],
      offerShifts: [],
      flags: [],
      clearances: [],
      favourites: [],
      settings: DEFAULT_SETTINGS,
      now: NOW,
    });
    expect(e.onboarding.map((c) => c.worker_id)).toEqual(["tsv"]);
    expect(e.onboarding[0]?.text).toMatch(/final stage before we can approve your account/);
  });
});

describe("sign-in: email link only", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("emails a magic link back to this site and shows no code box", async () => {
    const { supabase } = await import("@/integrations/supabase/client");
    const send = vi
      .spyOn(supabase.auth, "signInWithOtp")
      .mockResolvedValue({ data: {}, error: null } as never);
    const { LoginScreen } = await import("@/components/app/LoginScreen");
    render(<LoginScreen />);
    fireEvent.change(screen.getByLabelText("Work email"), {
      target: { value: "Jack@SignatureStaff.com.au" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    expect(await screen.findByText(/we've sent a sign-in link to/)).toBeTruthy();
    expect(send).toHaveBeenCalledWith({
      email: "jack@signaturestaff.com.au",
      options: { emailRedirectTo: window.location.origin, shouldCreateUser: true },
    });
    expect(screen.queryByLabelText(/code/i)).toBeNull();
    expect(screen.queryByText(/code/i)).toBeNull();
  });
});

describe("venue name in texts: client, then site", () => {
  it("joins client and site, and doesn't repeat the client", async () => {
    const { venueName, readyText } = await import("@/lib/domain/texts");
    const { DEFAULT_SETTINGS: settings } = await import("@/lib/domain/types");
    expect(venueName("Pullman Cairns International", "Kitchen")).toBe(
      "Pullman Cairns International – Kitchen",
    );
    expect(venueName("Eureka Holdings", "Townsville Lakes Holiday Park")).toBe(
      "Eureka Holdings – Townsville Lakes Holiday Park",
    );
    expect(venueName("Cairns Harbour Lights", "Cairns Harbour Lights Site")).toBe(
      "Cairns Harbour Lights",
    );
    expect(venueName("Cairns Harbour Lights", "")).toBe("Cairns Harbour Lights");
    const t = readyText(
      "Massimo",
      {
        role: "Commis Chef",
        site_name: venueName("Pullman Cairns International", "Kitchen"),
        start: NOW,
        end: NOW + 7.5 * 3_600_000,
      },
      settings,
    );
    expect(t).toMatch(/a Commis Chef shift at Pullman Cairns International – Kitchen on /);
  });
});

describe("JobAdder lead text", () => {
  it("is the shift, then the app download message, with every link exactly as given", async () => {
    const { leadText } = await import("@/lib/domain/texts");
    const { formatWhen } = await import("@/lib/domain/time");
    const shift = {
      role: "Commis Chef",
      site_name: "Pullman Cairns International – Kitchen",
      start: NOW,
      end: NOW + 7.5 * 3_600_000,
    };
    expect(leadText("Pip Lead", shift)).toBe(
      `Hi Pip, it's Signature Staff. We have a Commis Chef shift at Pullman Cairns International – Kitchen on ${formatWhen(shift.start, shift.end)}.\n\n` +
        `Below is the link for our app where we can add you into the shifts. If you have issues attaching your documents in the "upload section" please take a screen shot of said document and upload it via your gallery.\n\n` +
        "Please click on the below app links to download:\n\n" +
        "1. Apple Candidate App Link (https://apps.apple.com/au/app/signature-staff-workforce/id6756941622)\n\n" +
        "2. Google Play Store App Link - Android (https://play.google.com/store/apps/details?id=com.zrec.signaturestaff.worker.prod.android&hl=en_AU)\n\n" +
        "📖 Your quick start guide\nTo make onboarding easy, we’ve created a step-by-step user guide:\n👉 https://bit.ly/SS_QuickGuide",
    );
  });

  it("the old-name filter still works on words but leaves links alone", async () => {
    const { scrub } = await import("@/lib/domain/roles");
    expect(scrub("from zrec")).toBe("from the Signature Staff App");
    expect(scrub("see https://play.google.com/store/apps/details?id=com.zrec.x and zrec")).toBe(
      "see https://play.google.com/store/apps/details?id=com.zrec.x and the Signature Staff App",
    );
  });
});

describe("ready-to-book text", () => {
  it("asks 'Are you available?'", async () => {
    const { readyText } = await import("@/lib/domain/texts");
    const t = readyText(
      "Arnaud",
      {
        role: "General Hand - Exhibition",
        site_name: "NQ Exhibitions",
        start: NOW,
        end: NOW + 6.5 * 3_600_000,
      },
      DEFAULT_SETTINGS,
    );
    expect(t).toMatch(/\. Are you available\? Reply YES and we'll confirm\.$/);
    expect(t).not.toMatch(/Would you like it/);
  });
});

describe("Needs onboarding: up to 10 pending people, exact role first, then related roles", () => {
  const GH = "b851a98b-6b54-4744-ac93-e52caa94dc68";
  const CONSTRUCTION_LAB = "b12ccb43-63a1-4346-bef3-c46aeda48ee3";
  const ACCOUNTS = "95b070c1-a383-476d-8c2f-ce604f27413f";
  const catalogue = [
    { id: GH, name: "General Hand - Exhibition", group: "Amusement Events" },
    { id: CONSTRUCTION_LAB, name: "Labourer", group: "Building & Construction" },
    { id: ACCOUNTS, name: "Accounts Officer", group: "Clerical & Administration" },
  ];
  const person = (id: string, status: string, cls: string): WorkerRow => ({
    worker_id: id,
    source: "app",
    first_name: id,
    last_name: "Person",
    phone: "0400000000",
    postcode: "4870",
    suburb: "Cairns",
    region: "Cairns",
    status,
    classification_ids: [cls],
    rating: null,
    onboarding_pct: 100,
    onboarding_steps: [],
    refreshed_at: new Date(NOW).toISOString(),
  });
  const ghShift: ShiftRow = {
    job_id: "gh",
    role: "General Hand - Exhibition",
    classification_id: GH,
    client_id: "c",
    client_name: "NQ Exhibitions",
    site_id: "s",
    site_name: "NQ Exhibitions",
    site_postcode: "4870",
    region: "Cairns",
    start_at: new Date(NOW + DAY).toISOString(),
    end_at: new Date(NOW + DAY + 6.5 * 3_600_000).toISOString(),
    needed: 1,
    status: "UNFILLED",
    refreshed_at: new Date(NOW).toISOString(),
  };
  const evaluate = (workers: WorkerRow[]) =>
    evaluateShift({
      shift: ghShift,
      workers,
      bookings: [],
      offers: [],
      offerShifts: [],
      flags: [],
      clearances: [],
      favourites: [],
      settings: DEFAULT_SETTINGS,
      now: NOW,
      catalogue,
    });

  it("a construction labourer who's pending is suggested, marked with the role to add; approved ones aren't", () => {
    const e = evaluate([
      person("exact", "PENDING", GH),
      person("builder", "PENDING", CONSTRUCTION_LAB),
      person("approvedBuilder", "ACTIVE", CONSTRUCTION_LAB),
      person("clerk", "PENDING", ACCOUNTS),
    ]);
    expect(e.onboarding.map((c) => c.worker_id)).toEqual(["exact", "builder"]);
    const b = e.onboarding[1]!;
    expect(b.relatedRole).toBe("Labourer (Building & Construction)");
    expect(b.notes[0]).toBe(
      "Holds Labourer (Building & Construction). Add General Hand - Exhibition in Z Rec before booking",
    );
    expect([...e.ready, ...e.unknown].map((c) => c.worker_id)).not.toContain("approvedBuilder");
  });

  it("caps at 10, exact-role people first", () => {
    const workers = [
      ...Array.from({ length: 3 }, (_, i) => person(`exact${i}`, "PENDING", GH)),
      ...Array.from({ length: 15 }, (_, i) => person(`rel${i}`, "PENDING", CONSTRUCTION_LAB)),
    ];
    const e = evaluate(workers);
    expect(e.onboarding).toHaveLength(10);
    expect(e.onboarding.slice(0, 3).every((c) => c.worker_id.startsWith("exact"))).toBe(true);
    expect(e.onboarding.slice(3).every((c) => c.relatedRole)).toBe(true);
  });

  it("the sync saves the role list and lists only pending people in related roles", async () => {
    const asked: { cid: string; statuses: string[] }[] = [];
    const { sig } = bigTenant(0);
    sig.listClassifications = async () =>
      catalogue.map((c) => ({ id: c.id, name: c.name, classificationGroupName: c.group }));
    sig.findWorkers = async (cid, statuses) => {
      asked.push({ cid, statuses });
      const items =
        cid === CONSTRUCTION_LAB && statuses.includes("PENDING")
          ? [
              {
                id: "builder",
                firstName: "B",
                lastName: "L",
                classificationIds: [CONSTRUCTION_LAB],
                status: "PENDING",
                onboardingPercentage: 100,
              },
            ]
          : [];
      return { items, nextPageToken: null };
    };
    const store = new MemoryStore();
    await syncStaff({
      sig,
      store,
      now: NOW,
      openShifts: [
        { job_id: "gh", client_id: "c", classification_id: GH, role: "General Hand - Exhibition" },
      ],
    });
    expect(JSON.parse(store.settings.get("classifications")!)).toHaveLength(3);
    expect(asked.filter((a) => a.cid === CONSTRUCTION_LAB).map((a) => a.statuses)).toEqual([
      ["PENDING", "PENDING_REVIEW"],
    ]);
    expect(asked.some((a) => a.cid === ACCOUNTS)).toBe(false);
    expect(store.workers.get("builder")?.classification_ids).toContain(CONSTRUCTION_LAB);
  });

  it("groupings: labour roles across industries; chefs only step down", async () => {
    const { relatedRoleNames } = await import("@/lib/domain/related");
    expect(relatedRoleNames("General Hand – Exhibition")).toEqual(
      expect.arrayContaining(["labourer", "trade assistant", "warehouse labourer", "event crew"]),
    );
    expect(relatedRoleNames("Commis Chef")).toEqual([
      "chef de partie",
      "senior chef",
      "chef in charge",
    ]);
    expect(relatedRoleNames("Chef de Partie")).toEqual([]);
    expect(relatedRoleNames("Housekeeper")).toEqual(["cleaners"]);
  });
});

describe("Convention Centre: approved in the app counts as the document check", () => {
  it("applies to Convention Centre sites, not Operations or other clients", async () => {
    const { needsConventionCentreCheck } = await import("@/lib/domain/roles");
    expect(needsConventionCentreCheck("Cairns Convention Centre", "Operations")).toBe(false);
    expect(needsConventionCentreCheck("Cairns Convention Centre", "Kitchen")).toBe(true);
    expect(needsConventionCentreCheck("Cairns Convention Centre", "")).toBe(true);
    expect(needsConventionCentreCheck("Pullman Cairns International", "Kitchen")).toBe(false);
  });

  it("approved staff are ready at every Convention Centre site, with no document-check note", () => {
    const worker: WorkerRow = {
      worker_id: "lab",
      source: "app",
      first_name: "Lab",
      last_name: "Worker",
      phone: "0400000000",
      postcode: "4870",
      suburb: "Cairns",
      region: "Cairns",
      status: "ACTIVE",
      classification_ids: ["LAB"],
      rating: null,
      onboarding_pct: 100,
      onboarding_steps: [],
      refreshed_at: new Date(NOW).toISOString(),
    };
    const shift = (site: string): ShiftRow => ({
      job_id: `j-${site}`,
      role: "Labourer",
      classification_id: "LAB",
      client_id: "ccc",
      client_name: "Cairns Convention Centre",
      site_id: site,
      site_name: site,
      site_postcode: "4870",
      region: "Cairns",
      start_at: new Date(NOW + DAY).toISOString(),
      end_at: new Date(NOW + DAY + 4 * 3_600_000).toISOString(),
      needed: 2,
      status: "UNFILLED",
      refreshed_at: new Date(NOW).toISOString(),
    });
    const run = (site: string) =>
      evaluateShift({
        shift: shift(site),
        workers: [worker],
        bookings: [],
        offers: [],
        offerShifts: [],
        flags: [],
        clearances: [],
        favourites: [],
        settings: DEFAULT_SETTINGS,
        now: NOW,
      });
    for (const site of ["Operations", "Halls", "Culinary Services"]) {
      const e = run(site);
      expect(e.ready.map((c) => c.worker_id)).toEqual(["lab"]);
      expect(e.ready[0]?.notes.some((n) => /Convention Centre/.test(n))).toBe(false);
      expect(e.onboarding).toHaveLength(0);
    }
  });
});
