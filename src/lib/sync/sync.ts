import type {
  SignatureStaffAdapter,
  RawShift,
  RawFoundWorker,
  RawContractStatus,
  RawMissingDocuments,
  Page,
} from "../adapters/signature-staff/types";
import type { JobAdderAdapter } from "../adapters/jobadder";
import type { BookingRow, FavouriteRow, JobAdderMode, ShiftRow, SiteRow, SyncRunRow, WorkerRow, SourceMode } from "../domain/types";
import { regionFor } from "../domain/regions";
import { CLASSIFICATIONS_KEY, relatedClassificationIds, type Classification } from "../domain/related";
import { venueRegion } from "../domain/sites";
import { DAY, HOUR, formatClock, formatAgo, formatDate } from "../domain/time";
import { scrub } from "../domain/roles";
import type { SyncStore } from "./store";

export const CALL_TIMEOUT_MS = 45_000;
/** Worker details (phone, postcode, suburb) are re-read at most this often. */
export const DETAILS_MAX_AGE_MS = 7 * DAY;
/**
 * Lookups saved before this read the wrong part of the reply (it's wrapped as { worker }) and
 * stored nothing. Anyone saved with no phone, postcode or suburb before then is looked up again.
 */
export const DETAILS_VALID_SINCE = Date.parse("2026-11-08T00:00:00Z");
/** History is read in windows this long (the source caps a range at 30 days and a page at 500 rows). */
export const HISTORY_CHUNK_MS = 7 * DAY;

export function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label} didn't answer in time`)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

/** Error text safe to store/show: no candidate data, never the old system name. */
export function safeError(e: unknown): string {
  const msg = e instanceof Error ? e.message : "Unknown error";
  return scrub(msg).slice(0, 200);
}

const iso = (ms: number | string) => new Date(Number(ms)).toISOString();
const SIG = "The Signature Staff App";

interface Ctx {
  sig: SignatureStaffAdapter;
  store: SyncStore;
  now: number;
  timeoutMs?: number | undefined;
}

/** Follow page tokens until the source stops returning one. */
async function allPages<T>(fetchPage: (token: string | null) => Promise<Page<T>>, t: number): Promise<T[]> {
  const out: T[] = [];
  let token: string | null = null;
  let guard = 0;
  do {
    const page: Page<T> = await withTimeout(fetchPage(token), t, SIG);
    out.push(...page.items);
    token = page.nextPageToken ?? null;
  } while (token && ++guard < 100);
  return out;
}

function toShiftRow(s: RawShift, sites: SiteRow[], postcode: string | null, suburb: string | null, at: string): ShiftRow {
  return {
    job_id: s.jobId,
    role: s.classificationName || s.title,
    classification_id: s.classificationId,
    client_id: s.clientId,
    client_name: s.clientName ?? "",
    site_id: s.siteId ?? "",
    site_name: s.siteName || s.clientName || "",
    site_postcode: postcode,
    region: venueRegion({ siteId: s.siteId ?? "", sites, postcode, suburb, clientName: s.clientName ?? "", siteName: s.siteName ?? "" }).region,
    start_at: iso(s.startDate),
    end_at: iso(s.endDate),
    needed: s.numberOfWorkersRequired ?? 1,
    status: "UNFILLED",
    refreshed_at: at,
  };
}

/** An unfinished run older than this was cut off by the host; a younger one may still be running. */
export const STALE_RUN_MS = 90_000;
export const CUT_OFF_ERROR = "Stopped before finishing (the server cut the sync off). Anything read before then was saved.";

async function runStep(
  store: SyncStore,
  source: SyncRunRow["source"],
  now: number,
  fn: () => Promise<number>,
  opts: { guard?: boolean } = {},
): Promise<boolean> {
  if (opts.guard) {
    // Close runs the host cut off, so they don't sit open; don't start on top of one still going.
    let running = false;
    for (const r of await store.getOpenRuns(source)) {
      if (now - Date.parse(r.started_at) >= STALE_RUN_MS)
        await store.finishRun(r.id, { finished_at: iso(now), rows_read: 0, ok: false, error: CUT_OFF_ERROR });
      else running = true;
    }
    if (running) return false;
  }
  const id = await store.startRun(source, iso(now));
  const t0 = Date.now();
  const finished = () => iso(now + (Date.now() - t0));
  try {
    const rows = await fn();
    await store.finishRun(id, { finished_at: finished(), rows_read: rows, ok: true, error: null });
    return true;
  } catch (e) {
    // Keep the last good data: nothing is deleted when a step fails.
    await store.finishRun(id, { finished_at: finished(), rows_read: 0, ok: false, error: safeError(e) });
    return false;
  }
}

export async function syncShifts(ctx: Ctx): Promise<boolean> {
  const t = ctx.timeoutMs ?? CALL_TIMEOUT_MS;
  return runStep(ctx.store, "shifts", ctx.now, async () => {
    const at = iso(ctx.now);
    const sites = await ctx.store.getSites();
    const raw = await withTimeout(ctx.sig.listUnfilledShifts(ctx.now - 6 * HOUR, ctx.now + 8 * DAY, 500), t, SIG);
    const siteCache = new Map<string, { postcode: string | null; suburb: string | null }>();
    const rows: ShiftRow[] = [];
    for (const s of raw) {
      let addr: { postcode: string | null; suburb: string | null } = { postcode: null, suburb: null };
      // Some shifts have no site: their region comes from the client and site name instead.
      const siteId = s.siteId;
      if (siteId && !sites.some((x) => x.site_id === siteId)) {
        let cachedAddr = siteCache.get(siteId);
        if (!cachedAddr) {
          try {
            const site = await withTimeout(ctx.sig.getSiteDetails(siteId), t, SIG);
            cachedAddr = { postcode: site.address?.postcode ?? null, suburb: site.address?.suburb ?? null };
          } catch {
            // One venue that can't be looked up doesn't stop the sync: its region shows as unknown
            // (or guessed from the name) and an admin can set it on Data status.
            cachedAddr = { postcode: null, suburb: null };
          }
          siteCache.set(siteId, cachedAddr);
        }
        addr = cachedAddr;
      }
      rows.push(toShiftRow(s, sites, addr.postcode, addr.suburb, at));
    }
    await ctx.store.upsertShifts(rows);
    await ctx.store.markShiftsGone(rows.map((r) => r.job_id), at);
    return rows.length;
  });
}

/** Blocker → the step shown to staff. Contract blockers read as the source words them. */
export function blockerToStep(b: { pageKey: string; questionTitle: string }): string {
  if (/contract/i.test(b.pageKey)) return b.questionTitle;
  return `${/doc|upload|cert/i.test(b.pageKey) ? "Upload" : "Complete"}: ${b.questionTitle}`;
}

/** Profile questions the onboarding summary lists that never block approval. */
const OPTIONAL_QUESTIONS = new Set(["middleName", "preferredName"]);

/** "foodSafetyCertificate" → "Food Safety Certificate"; acronyms such as RSA kept. */
export function documentLabel(tag: string): string {
  const known: Record<string, string> = {
    rsa: "RSA",
    rmlv: "RMLV",
    foodSafetyCertificate: "Food Safety Certificate",
    blueCardWwcc: "Blue Card (WWCC)",
    whiteCard: "White Card",
    nationalPoliceClearance: "National Police Clearance",
  };
  if (known[tag]) return known[tag];
  const words = tag.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Shown on the card for staff; contracts are sent through JobAdder, so texts never ask for one. */
export const CONTRACT_STEP = "Contract to sign (we send it via JobAdder)";

/**
 * What's actually left for a pending worker. At 100% the onboarding summary's leftovers are
 * optional profile questions, so only a contract still to sign and missing required documents count.
 */
export function pendingSteps(input: {
  pct: number | null;
  blockers: { pageKey: string; questionKey?: string; questionTitle: string }[] | null;
  contract: RawContractStatus | null;
  missingDocs: string[];
}): string[] {
  const steps: string[] = [];
  if (input.contract?.contractStatuses.some((c) => c.requiresAction && !c.isAgreedTo)) steps.push(CONTRACT_STEP);
  for (const tag of input.missingDocs) steps.push(`Upload: ${documentLabel(tag)}`);
  if ((input.pct ?? 0) < 100)
    for (const b of input.blockers ?? []) {
      if (b.questionKey && OPTIONAL_QUESTIONS.has(b.questionKey)) continue;
      const step = blockerToStep(b);
      if (/contract/i.test(step) && steps.includes(CONTRACT_STEP)) continue;
      steps.push(step);
    }
  return [...new Set(steps)];
}

/** Due a phone/address lookup: never looked up, older than a week, or saved empty by the old reply reader. */
export function needsLookup(w: WorkerRow, now: number): boolean {
  const at = Date.parse(w.refreshed_at);
  if (now - at >= DETAILS_MAX_AGE_MS) return true;
  return !w.phone && !w.postcode && !w.suburb && at < DETAILS_VALID_SINCE;
}

/** 0 never looked up, 1 nothing saved yet, 2 everyone else (then oldest first). */
function lookupRank(w: WorkerRow): number {
  if (Date.parse(w.refreshed_at) <= 0) return 0;
  return !w.phone && !w.postcode && !w.suburb ? 1 : 2;
}

export interface OpenShiftRef {
  job_id: string;
  client_id: string;
  classification_id: string;
  /** Role name, used to find related roles. */
  role?: string;
}

/** Run fn over items, at most `limit` at a time. */
async function eachLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await fn(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

//   1. Roles pool (findWorkers) → saved straight away, with any details already cached.
//   2. Phone/address and onboarding lookups, never-looked-up first, in small saved batches,
//      until this stage's own budget runs out. The rest happen on later syncs.
//   3. Booking history in 7-day windows, each saved as soon as it's read: the windows
//      around today first, then older ones in a rotating order.
//
// Everything runs against one hard deadline per staff sync, well inside the host's request
// limit, so the run always finishes (and its sync_runs row is closed) with progress saved.
// Order: list the pool (parallel, capped) → save it → phone/address lookups → history → ratings.

export interface StageBudget {
  calls: number;
  ms: number;
}
export interface StaffBudgets {
  /** Listing the pool: time cap only (calls run 4 at a time). Roles not listed keep their saved staff. */
  listing: StageBudget;
  details: StageBudget;
  /** The tenant-wide missing-documents list, read once per sync when pending staff are looked up. */
  documents: StageBudget;
  history: StageBudget;
  ratings: StageBudget;
}
/** The whole staff sync stops starting work after this long and stops waiting on calls at it. */
export const STAFF_DEADLINE_MS = 20_000;
export const STAFF_BUDGETS: StaffBudgets = {
  listing: { calls: 400, ms: 8_000 },
  // Phone and address: the reserved bulk of each sync. Runs straight after listing.
  details: { calls: 150, ms: 10_000 },
  documents: { calls: 4, ms: 3_000 },
  // History: the windows around today first, older ones over later syncs.
  history: { calls: 16, ms: 4_000 },
  // Ratings and favourites are extras: only with time to spare.
  ratings: { calls: 3, ms: 2_000 },
};
/** Detail lookups are saved in batches this size. */
export const DETAIL_BATCH = 20;
const LIST_CONCURRENCY = 4;
const DETAIL_CONCURRENCY = 8;

class Budget {
  private calls = 0;
  private readonly deadline: number;
  constructor(
    private readonly maxCalls: number,
    ms: number,
    hardDeadline: number,
  ) {
    this.deadline = Math.min(Date.now() + ms, hardDeadline);
  }
  use(n = 1) {
    this.calls += n;
  }
  left(): boolean {
    return this.calls < this.maxCalls && Date.now() < this.deadline;
  }
  /** Time a call may take before we stop waiting for it (never past this stage's end). */
  callTimeout(t: number): number {
    return Math.max(1, Math.min(t, this.deadline - Date.now()));
  }
}

/** History windows in [from, to): the ones touching [nearFrom, nearTo) first, then the rest rotated by `seed`. */
export function historyWindows(from: number, to: number, nearFrom: number, nearTo: number, seed: number): [number, number][] {
  const all: [number, number][] = [];
  for (let a = from; a < to; a += HISTORY_CHUNK_MS) all.push([a, Math.min(a + HISTORY_CHUNK_MS, to)]);
  const near = all.filter(([a, b]) => a < nearTo && b > nearFrom);
  const far = all.filter(([a, b]) => !(a < nearTo && b > nearFrom));
  const k = far.length ? seed % far.length : 0;
  return [...near, ...far.slice(k), ...far.slice(0, k)];
}

/** Filled and completed shifts across the tenant in [from, to) → booking rows. One window, all pages. */
async function bookingsInWindow(ctx: Ctx, a: number, b: number, sites: SiteRow[]): Promise<BookingRow[]> {
  const t = ctx.timeoutMs ?? CALL_TIMEOUT_MS;
  const byJob = new Map<string, BookingRow>();
  const rows = await allPages((token) => ctx.sig.listShiftsForTenant(a, b, ["FILLED", "COMPLETED"], token), t);
  for (const s of rows) {
    if (!s.userId || (s.status !== "FILLED" && s.status !== "COMPLETED")) continue;
    const region = venueRegion({ siteId: s.siteId ?? "", sites, clientName: s.clientName, siteName: s.siteName ?? "" });
    byJob.set(`${s.jobId}|${s.userId}`, {
      worker_id: s.userId,
      job_id: s.jobId,
      client_id: s.clientId,
      client_name: s.clientName,
      site_id: s.siteId ?? null,
      site_name: s.siteName ?? null,
      classification_id: s.classificationId,
      role: s.classificationName ?? null,
      start_at: iso(s.startDate),
      end_at: iso(s.endDate),
      region: region.from === "unknown" ? null : region.region,
    });
  }
  return [...byJob.values()];
}

/** Filled and completed shifts across the tenant in [from, to), read in short windows (used by refreshShift). */
async function tenantBookings(ctx: Ctx, from: number, to: number): Promise<BookingRow[]> {
  const sites = await ctx.store.getSites();
  const out: BookingRow[] = [];
  for (let a = from; a < to; a += HISTORY_CHUNK_MS) out.push(...(await bookingsInWindow(ctx, a, Math.min(a + HISTORY_CHUNK_MS, to), sites)));
  return out;
}

type Found = { first: string; last: string; status: string; cls: Set<string>; pct: number | null };
const isPendingStatus = (st: string | null) => st === "PENDING" || st === "PENDING_REVIEW";

export async function syncStaff(
  ctx: Ctx & {
    openShifts: OpenShiftRef[];
    budgets?: Partial<StaffBudgets>;
    /** Absolute time (ms) the staff sync must be done by. Defaults to STAFF_DEADLINE_MS from now. */
    deadline?: number;
  },
): Promise<boolean> {
  const t = ctx.timeoutMs ?? CALL_TIMEOUT_MS;
  const limits = { ...STAFF_BUDGETS, ...ctx.budgets };
  return runStep(
    ctx.store,
    "staff",
    ctx.now,
    async () => {
      const hard = ctx.deadline ?? Date.now() + STAFF_DEADLINE_MS;
      const stage = (b: StageBudget) => new Budget(b.calls, b.ms, hard);
      const at = iso(ctx.now);
      const seed = Math.floor(ctx.now / HOUR);
      const classificationIds = [...new Set(ctx.openShifts.map((s) => s.classification_id))];

      // ---- 1. Pool: everyone holding each needed role, approved and pending. Never by name. ----
      // Parallel and time-capped; roles are rotated so any left out this time come first next time.
      const k = classificationIds.length ? seed % classificationIds.length : 0;
      const roleOrder = [...classificationIds.slice(k), ...classificationIds.slice(0, k)];
      const pairs: { cid: string; statuses: string[] }[] = roleOrder.flatMap((cid) => [
        { cid, statuses: ["ACTIVE"] },
        { cid, statuses: ["PENDING", "PENDING_REVIEW"] },
      ]);
      const listing = stage(limits.listing);

      // Related roles: pending sign-ups who could be given a shift's role (Needs onboarding only).
      // The role list is read once per sync and saved for the shift pages.
      if (classificationIds.length) {
        listing.use();
        try {
          const raw = await withTimeout(ctx.sig.listClassifications(), listing.callTimeout(t), SIG);
          const catalogue: Classification[] = raw.map((c) => ({ id: c.id, name: c.name, group: c.classificationGroupName ?? null }));
          if (catalogue.length) await ctx.store.saveSetting(CLASSIFICATIONS_KEY, JSON.stringify(catalogue));
          const shiftRole = new Map(ctx.openShifts.map((s) => [s.classification_id, s.role ?? ""]));
          const related = new Set<string>();
          for (const cid of classificationIds)
            for (const r of relatedClassificationIds(shiftRole.get(cid) ?? catalogue.find((c) => c.id === cid)?.name ?? "", cid, catalogue))
              if (!classificationIds.includes(r)) related.add(r);
          const rel = [...related].sort();
          const rk = rel.length ? seed % rel.length : 0;
          for (const cid of [...rel.slice(rk), ...rel.slice(0, rk)]) pairs.push({ cid, statuses: ["PENDING", "PENDING_REVIEW"] });
        } catch {
          /* related roles are extras; exact roles still list */
        }
      }
      const found = new Map<string, Found>();
      const listedOk = new Map<string, number>(); // role → status lists read in full
      let listErrors = 0;
      let firstListError: unknown = null;
      await eachLimit(pairs, LIST_CONCURRENCY, async ({ cid, statuses }) => {
        if (!listing.left()) return;
        listing.use();
        try {
          const rows: RawFoundWorker[] = [];
          let token: string | null = null;
          let guard = 0;
          do {
            const page: Page<RawFoundWorker> = await withTimeout(
              ctx.sig.findWorkers(cid, statuses, token),
              listing.callTimeout(t),
              SIG,
            );
            rows.push(...page.items);
            token = page.nextPageToken ?? null;
          } while (token && ++guard < 100);
          for (const w of rows) {
            const f = found.get(w.id) ?? {
              first: w.firstName,
              last: w.lastName,
              status: w.status,
              cls: new Set<string>(),
              pct: w.onboardingPercentage ?? null,
            };
            for (const c of w.classificationIds ?? []) f.cls.add(c);
            f.cls.add(cid);
            found.set(w.id, f);
          }
          listedOk.set(cid, (listedOk.get(cid) ?? 0) + 1);
        } catch (e) {
          listErrors++;
          firstListError ??= e;
        }
      });
      const fullyListed = new Set([...listedOk].filter(([, n]) => n === 2).map(([cid]) => cid));

      // Save the pool now, with whatever details are already cached.
      const cached = new Map((await ctx.store.getWorkers()).map((w) => [w.worker_id, w]));
      if (!found.size && listErrors && !cached.size) throw firstListError;
      const rowFor = (id: string, f: Found): WorkerRow => {
        const prev = cached.get(id);
        const app = prev?.source === "app" ? prev : undefined;
        const postcode = app?.postcode ?? null;
        const suburb = app?.suburb ?? null;
        return {
          worker_id: id,
          source: "app",
          first_name: f.first,
          last_name: f.last,
          phone: app?.phone ?? null,
          postcode,
          suburb,
          region: regionFor(postcode, suburb),
          status: f.status,
          classification_ids: [...new Set([...(app?.classification_ids ?? []), ...f.cls])],
          rating: app?.rating ?? null,
          onboarding_pct: f.pct,
          onboarding_steps: isPendingStatus(f.status) ? (app?.onboarding_steps ?? []) : [],
          // Never looked up yet → epoch, so it sorts first and counts as stale.
          refreshed_at: app?.refreshed_at ?? new Date(0).toISOString(),
        };
      };
      const rows = new Map([...found].map(([id, f]) => [id, rowFor(id, f)]));
      const gone: WorkerRow[] = [];
      // Anyone cached in a fully listed role who is no longer approved or pending drops out of every list.
      for (const prev of cached.values()) {
        if (prev.source !== "app" || found.has(prev.worker_id) || prev.status === "NOT_FOUND") continue;
        const inListedRole = prev.classification_ids.some((c) => fullyListed.has(c));
        const inUnlistedRole = prev.classification_ids.some((c) => classificationIds.includes(c) && !fullyListed.has(c));
        if (inListedRole && !inUnlistedRole) gone.push({ ...prev, status: "NOT_FOUND" });
      }
      if (rows.size || gone.length) await ctx.store.upsertWorkers([...rows.values(), ...gone]);

      // ---- 2. Phone and address, saved every DETAIL_BATCH. Never looked up first, then missing a phone, then oldest. ----
      // Includes saved staff in roles that weren't listed this time, so lookups never wait on listing.
      const goneIds = new Set(gone.map((g) => g.worker_id));
      const pool = new Map(rows);
      for (const w of cached.values())
        if (
          w.source === "app" &&
          !pool.has(w.worker_id) &&
          !goneIds.has(w.worker_id) &&
          w.status !== "NOT_FOUND" &&
          w.classification_ids.some((c) => classificationIds.includes(c))
        )
          pool.set(w.worker_id, w);
      const stale = [...pool.values()]
        .filter((w) => needsLookup(w, ctx.now))
        .sort((a, b) => lookupRank(a) - lookupRank(b) || a.refreshed_at.localeCompare(b.refreshed_at));

      // Missing required documents, tenant-wide (a few pages), only if pending staff are due a lookup.
      const missingDocs = new Map<string, string[]>();
      if (stale.some((w) => isPendingStatus(w.status))) {
        const docs = stage(limits.documents);
        let token: string | null = null;
        do {
          if (!docs.left()) break;
          docs.use();
          try {
            const pg: RawMissingDocuments = await withTimeout(
              ctx.sig.listWorkersMissingRequiredDocuments(token),
              docs.callTimeout(t),
              SIG,
            );
            for (const d of pg.workers) if (d.missingRequiredTags.length) missingDocs.set(d.workerId, d.missingRequiredTags);
            token = pg.nextPageToken ?? null;
          } catch {
            break; // steps still show the contract; documents next time
          }
        } while (token);
      }
      let attempts = 0;
      let failures = 0;
      let firstError: unknown = null;
      const details = stage(limits.details);
      for (let i = 0; i < stale.length && details.left(); i += DETAIL_BATCH) {
        const updated: WorkerRow[] = [];
        await eachLimit(stale.slice(i, i + DETAIL_BATCH), DETAIL_CONCURRENCY, async (w) => {
          if (!details.left()) return;
          const pending = isPendingStatus(w.status);
          details.use(pending ? 2 : 1);
          attempts++;
          const next = { ...w };
          try {
            const d = await withTimeout(ctx.sig.getWorkerDetails(w.worker_id), details.callTimeout(t), SIG);
            next.phone = d.phoneNumber ?? null;
            next.postcode = d.address?.postcode ?? null;
            next.suburb = d.address?.suburb ?? null;
            next.region = regionFor(next.postcode, next.suburb);
            next.refreshed_at = at;
          } catch (e) {
            // One worker's details failing keeps their last known details (or Location unknown).
            firstError ??= e;
            failures++;
            return;
          }
          if (pending) {
            details.use(1);
            const [summary, contract] = await Promise.all([
              withTimeout(ctx.sig.getWorkerOnboardingSummary(w.worker_id), details.callTimeout(t), SIG).catch(() => null),
              withTimeout(ctx.sig.verifyWorkerContractStatus(w.worker_id), details.callTimeout(t), SIG).catch(() => null),
            ]);
            next.onboarding_steps = pendingSteps({
              pct: w.onboarding_pct,
              blockers: summary?.blockers ?? null,
              contract,
              missingDocs: missingDocs.get(w.worker_id) ?? [],
            });
          }
          updated.push(next);
        });
        if (updated.length) await ctx.store.upsertWorkers(updated);
      }
      // If every lookup failed, something is wrong with the connection, not one worker: say so.
      if (attempts > 0 && failures === attempts && firstError) throw firstError;

      // ---- 3. History, one saved window at a time: around today first, older windows rotate across runs. ----
      const from = ctx.now - 90 * DAY;
      const to = ctx.now + 14 * DAY;
      const sites = await ctx.store.getSites();
      const history = stage(limits.history);
      for (const [a, b] of historyWindows(from, to, ctx.now - 14 * DAY, to, seed)) {
        if (!history.left()) break;
        history.use();
        try {
          const bookings = await withTimeout(bookingsInWindow(ctx, a, b, sites), history.callTimeout(t), SIG);
          await ctx.store.replaceBookingsInWindow(iso(a), iso(b), bookings);
        } catch {
          break; // later syncs read the rest
        }
      }

      // ---- 4. Ratings and favourites (extras), only with time to spare. ----
      const ratings = new Map<string, number | null>();
      const favourites: FavouriteRow[] = [];
      const clientOf = new Map(ctx.openShifts.map((s) => [s.job_id, s.client_id]));
      const jobIds = ctx.openShifts.map((s) => s.job_id);
      const extras = stage(limits.ratings);
      for (let i = 0; i < jobIds.length && extras.left(); i += 20) {
        extras.use();
        try {
          const recs = await withTimeout(
            ctx.sig.recommendWorkersForUnfilledShifts(jobIds.slice(i, i + 20), 25),
            extras.callTimeout(t),
            SIG,
          );
          for (const r of recs ?? [])
            for (const w of r.workers) {
              ratings.set(w.workerId, w.rating);
              const c = clientOf.get(r.jobId);
              if (w.isFavourite && c) favourites.push({ worker_id: w.workerId, client_id: c });
            }
        } catch {
          break;
        }
      }
      const rated = [...ratings]
        .map(([id, rating]) => {
          const w = rows.get(id);
          return w ? { ...w, rating } : null;
        })
        .filter((w): w is WorkerRow => !!w);
      // Ratings ride on the latest saved copy of each worker (details may have changed since).
      if (rated.length) {
        const latest = new Map((await ctx.store.getWorkers()).map((w) => [w.worker_id, w]));
        await ctx.store.upsertWorkers(
          rated.map((r) => ({ ...(latest.get(r.worker_id) ?? r), rating: r.rating })),
        );
      }
      if (favourites.length) await ctx.store.upsertFavourites(favourites);
      return pool.size;
    },
    { guard: ctx.sig.mode === "live" },
  );
}

export async function syncJobAdder(ctx: {
  ja: JobAdderAdapter;
  store: SyncStore;
  now: number;
  classifications: Map<string, string>;
  timeoutMs?: number | undefined;
}) {
  const t = ctx.timeoutMs ?? CALL_TIMEOUT_MS;
  return runStep(ctx.store, "jobadder", ctx.now, async () => {
    const list = await withTimeout(ctx.ja.listCandidates(), t, "JobAdder");
    const at = iso(ctx.now);
    const rows: WorkerRow[] = list.map((c) => ({
      worker_id: `ja-${c.candidateId}`,
      source: "jobadder",
      first_name: c.firstName,
      last_name: c.lastName,
      phone: c.phone,
      postcode: c.postcode,
      suburb: c.suburb,
      region: regionFor(c.postcode, c.suburb),
      status: null,
      classification_ids: c.roleInterests
        .map((r) => ctx.classifications.get(r.trim().toLowerCase()))
        .filter((x): x is string => !!x),
      rating: null,
      onboarding_pct: null,
      onboarding_steps: [],
      refreshed_at: at,
    }));
    await ctx.store.upsertWorkers(rows);
    return rows.length;
  });
}

export interface KnownShift extends OpenShiftRef {
  role: string;
  status: string;
}

/** Scheduled full sync: shifts, then staff and history, then JobAdder (if switched on). */
export async function runFullSync(opts: {
  sig: SignatureStaffAdapter | null;
  ja: JobAdderAdapter | null;
  store: SyncStore;
  now: number;
  timeoutMs?: number | undefined;
  /** The app's shift rows after the shift step, for the role list and JobAdder mapping. */
  shiftsForMapping?: () => Promise<KnownShift[]>;
}) {
  const result: Record<"shifts" | "staff" | "jobadder", boolean | "off"> = { shifts: "off", staff: "off", jobadder: "off" };
  let known: KnownShift[] = [];
  if (opts.sig) {
    const ctx = { sig: opts.sig, store: opts.store, now: opts.now, timeoutMs: opts.timeoutMs };
    result.shifts = await syncShifts(ctx);
    known = opts.shiftsForMapping ? await opts.shiftsForMapping() : [];
    result.staff = await syncStaff({ ...ctx, openShifts: known.filter((s) => s.status === "UNFILLED") });
  }
  if (opts.ja) {
    const map = new Map(known.map((s) => [s.role.toLowerCase(), s.classification_id]));
    result.jobadder = await syncJobAdder({ ja: opts.ja, store: opts.store, now: opts.now, classifications: map, timeoutMs: opts.timeoutMs });
  }
  return result;
}

/** On opening a shift: re-check it's unfilled and refresh tenant bookings around it (one history read). */
export async function refreshShift(opts: {
  sig: SignatureStaffAdapter;
  store: SyncStore;
  shift: ShiftRow;
  now: number;
  timeoutMs?: number | undefined;
}): Promise<{ ok: true; unfilled: boolean } | { ok: false; error: string }> {
  const t = opts.timeoutMs ?? CALL_TIMEOUT_MS;
  const at = iso(opts.now);
  try {
    const s = Date.parse(opts.shift.start_at);
    const e = Date.parse(opts.shift.end_at);
    const list = await withTimeout(opts.sig.listUnfilledShifts(s - 1, e + 1, 200), t, SIG);
    if (!list.some((x) => x.jobId === opts.shift.job_id)) {
      await opts.store.setShiftStatus(opts.shift.job_id, "FILLED", at);
      return { ok: true, unfilled: false };
    }
    const ctx = { sig: opts.sig, store: opts.store, now: opts.now, timeoutMs: t };
    const bookings = await tenantBookings(ctx, s - DAY, e + DAY);
    await opts.store.replaceBookingsInWindow(iso(s - DAY), iso(e + DAY), bookings);
    await opts.store.setShiftStatus(opts.shift.job_id, "UNFILLED", at);
    return { ok: true, unfilled: true };
  } catch (err) {
    const error = safeError(err);
    const id = await opts.store.startRun("shifts", at);
    await opts.store.finishRun(id, { finished_at: at, rows_read: 0, ok: false, error });
    return { ok: false, error };
  }
}

const SOURCE_LABEL = { shifts: "Shift data", staff: "Staff data", jobadder: "JobAdder data" } as const;
const SOURCE_SYSTEM = { shifts: "the Signature Staff App", staff: "the Signature Staff App", jobadder: "JobAdder" } as const;

export interface StatusSummary {
  line: string;
  problems: string[];
  stale: { shifts: boolean; staff: boolean; jobadder: boolean };
}

/** "Shifts refreshed 4 min ago · Staff refreshed 6:02am · JobAdder off" plus stale warnings. */
export function summarizeStatus(input: {
  runs: SyncRunRow[];
  shiftsRefreshedAt: string | null;
  modes: { signature: SourceMode; jobadder: JobAdderMode };
  /** JobAdder import mode: when the uploaded export was made. */
  jobadderExportedAt?: string | null;
  now: number;
}): StatusSummary {
  const latest = (src: SyncRunRow["source"]) =>
    input.runs.filter((r) => r.source === src).sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
  const lastOk = (src: SyncRunRow["source"]) =>
    input.runs.filter((r) => r.source === src && r.ok).sort((a, b) => b.started_at.localeCompare(a.started_at))[0];

  const parts: string[] = [];
  const problems: string[] = [];
  const stale = { shifts: false, staff: false, jobadder: false };

  if (input.modes.signature === "off") {
    parts.push("Signature Staff App off");
  } else {
    const okShift = lastOk("shifts");
    const shiftsAt = input.shiftsRefreshedAt ?? okShift?.finished_at ?? null;
    parts.push(shiftsAt ? `Shifts refreshed ${formatAgo(Date.parse(shiftsAt), input.now)}` : "Shifts not refreshed yet");
    const okStaff = lastOk("staff");
    parts.push(okStaff?.finished_at ? `Staff refreshed ${formatClock(Date.parse(okStaff.finished_at), input.now)}` : "Staff not refreshed yet");
  }
  if (input.modes.jobadder === "off") parts.push("JobAdder off");
  else if (input.modes.jobadder === "import")
    parts.push(input.jobadderExportedAt ? `JobAdder import from ${formatDate(Date.parse(input.jobadderExportedAt))}` : "JobAdder import not loaded");
  else {
    const ok = lastOk("jobadder");
    parts.push(ok?.finished_at ? `JobAdder refreshed ${formatClock(Date.parse(ok.finished_at), input.now)}` : "JobAdder not refreshed yet");
  }

  for (const src of ["shifts", "staff", "jobadder"] as const) {
    if (src === "jobadder" ? input.modes.jobadder === "off" || input.modes.jobadder === "import" : input.modes.signature === "off") continue;
    const l = latest(src);
    if (l && !l.ok) {
      stale[src] = true;
      const good = lastOk(src);
      const from = good?.finished_at ? `is from ${formatClock(Date.parse(good.finished_at), input.now)}` : "hasn't loaded yet";
      problems.push(
        `${SOURCE_LABEL[src]} ${from}; ${SOURCE_SYSTEM[src]} didn't answer at ${formatClock(Date.parse(l.started_at), input.now)}. Try Refresh now.`,
      );
    }
  }
  return { line: parts.join(" · "), problems, stale };
}
