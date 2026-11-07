import type {
  AuditFlagRow,
  BookingRow,
  ClearanceRow,
  FavouriteRow,
  OfferRow,
  Settings,
  ShiftRow,
  WorkerRow,
} from "./types";
import { checkHours, type HoursShift } from "./hours";
import { travelFor, UNKNOWN } from "./regions";
import {
  APPROVAL_STEP,
  CCC_STEP,
  SIGNUP_STEP,
  isChefRole,
  isLicensedRole,
} from "./roles";
import { DAY, HOUR, formatDate, formatLongDate, isoDate, parseIsoDate } from "./time";
import { firstNameOf, leadText, onboardingText, readyText, venueName } from "./texts";
import { roleFamily } from "./recruit";
import { classificationLabel, relatedClassificationIds, type Classification } from "./related";

export type Group = "ready" | "unknown" | "onboarding" | "not_eligible";

export interface Card {
  worker_id: string;
  name: string;
  phone: string | null;
  region: string;
  suburb: string | null;
  group: Group;
  /** Visible reasons, joined by " · ". */
  reason: string;
  notes: string[];
  steps: string[];
  progress: string | null;
  score: number;
  /** 0 local, 1 travel, 9 location unknown. */
  tier: number;
  /** 2 worked at this venue, 1 worked for this client, 0 neither. */
  venueTier: 0 | 1 | 2;
  travel: boolean;
  travelCharge: boolean;
  chef: boolean;
  pdHistory: boolean;
  onboardingPct: number | null;
  dormant: boolean;
  text: string | null;
  offerId: string | null;
  /** Needs onboarding only: holds a related role, not this one (e.g. "Labourer (Building & Construction)"). */
  relatedRole: string | null;
}

export interface PoolCount {
  local: number;
  travel: number;
  unknown: number;
  total: number;
}

export interface ShiftEvaluation {
  ready: Card[];
  unknown: Card[];
  onboarding: Card[];
  notEligible: Card[];
  pool: PoolCount;
}

export interface EvaluateInput {
  shift: ShiftRow;
  workers: WorkerRow[];
  bookings: BookingRow[];
  offers: OfferRow[];
  /** Shifts referenced by offers, so active offers can count as bookings. */
  offerShifts: ShiftRow[];
  flags: AuditFlagRow[];
  clearances: ClearanceRow[];
  favourites: FavouriteRow[];
  settings: Settings;
  now: number;
  /** Known classification names (id → name), used to spot chef classifications. */
  classificationNames?: Record<string, string>;
  /** Every role in the Signature Staff App, for related-role suggestions under Needs onboarding. */
  catalogue?: Classification[];
}

const ms = (iso: string) => Date.parse(iso);

const STATUS_LABEL: Record<string, string> = {
  DOCS_EXPIRED: "documents expired",
  ON_HOLD: "on hold",
  SUSPENDED: "suspended",
  TERMINATED: "terminated",
};

const PD_TEXT = /port douglas|mossman/i;

/** Reserved hook for no-show / dropout data, weighted to recent events. */
export function reliabilityPenalty(_worker: WorkerRow): number {
  return 0;
}

export function isActiveOffer(o: OfferRow, settings: Settings, now: number): boolean {
  return o.status === "offered" && now - ms(o.offered_at) < settings.offer_hold_hours * HOUR;
}

/** Placeholder / test records, matched on whole words so "Testa" is kept. */
export function isExcludedName(first: string, last: string, pattern: string): boolean {
  if (!pattern.trim()) return false;
  try {
    return new RegExp(pattern, "i").test(`${first} ${last}`);
  } catch {
    return false;
  }
}

/** Classification ids whose name marks a chef role. */
export function chefClassificationIds(names: Record<string, string>): Set<string> {
  return new Set(Object.entries(names).filter(([, n]) => isChefRole(n)).map(([id]) => id));
}

export function scoreWorker(
  worker: WorkerRow,
  history: BookingRow[],
  shift: ShiftRow,
  favourite: boolean,
  now: number,
) {
  const past = history.filter((b) => ms(b.start_at) < now);
  const atSite = past.filter((b) => b.site_id && b.site_id === shift.site_id);
  const atClient = past.filter((b) => b.client_id === shift.client_id);
  const inRole = past.filter((b) => b.classification_id === shift.classification_id).length;
  const last = past.length ? Math.max(...past.map((b) => ms(b.start_at))) : null;
  const daysAgo = last === null ? null : Math.floor((now - last) / DAY);
  const recency = daysAgo === null ? 0 : daysAgo <= 30 ? 3 : daysAgo <= 90 ? 1 : 0;
  const score =
    4 * Math.min(atClient.length, 10) +
    1.5 * Math.min(inRole, 10) +
    recency +
    Math.max(0, Math.min(5, worker.rating ?? 0)) +
    (favourite ? 3 : 0) -
    reliabilityPenalty(worker);
  const dormant = daysAgo === null || daysAgo > 90;
  const venueTier: 0 | 1 | 2 = atSite.length ? 2 : atClient.length ? 1 : 0;
  const lastOf = (xs: BookingRow[]) => (xs.length ? Math.max(...xs.map((b) => ms(b.start_at))) : null);
  const pdHistory = past.some((b) => b.region === "Port Douglas" || PD_TEXT.test(`${b.client_name} ${b.site_name ?? ""}`));
  return {
    score,
    atSite: atSite.length,
    atClient: atClient.length,
    lastAtSite: lastOf(atSite),
    lastAtClient: lastOf(atClient),
    inRole,
    daysAgo,
    dormant,
    venueTier,
    pdHistory,
  };
}

/** "JobAdder lead (Active) · Ideal position: Chef de Partie" — the candidate's own words. */
function leadProgress(w: WorkerRow): string {
  if (!w.lead) return "JobAdder lead, not signed up yet";
  const l = w.lead;
  const pos = l.ideal_position ? `Ideal position: ${l.ideal_position}` : l.current_position ? `Current position: ${l.current_position}` : "";
  return [`JobAdder lead (${l.status_label})`, pos].filter(Boolean).join(" · ");
}

function leadNotes(w: WorkerRow): string[] {
  return w.lead?.work_rights ? [`Work rights: ${w.lead.work_rights}`] : [];
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Sort for Ready to book (spec "Ranking"): group, chefs last, venue tier, PD history, points, name. */
export function compareReady(isPdShift: boolean) {
  return (a: Card, b: Card) =>
    a.tier - b.tier ||
    Number(a.chef) - Number(b.chef) ||
    b.venueTier - a.venueTier ||
    (isPdShift ? Number(b.pdHistory) - Number(a.pdHistory) : 0) ||
    b.score - a.score ||
    a.name.localeCompare(b.name);
}

/** Needs onboarding shows at most this many pending people per shift. */
export const ONBOARDING_SUGGESTIONS = 10;

/** How far back past shifts count when placing someone who has no address yet. */
export const PAST_REGION_WINDOW_MS = 180 * DAY;

/**
 * Where someone with no address on file has been working: the region of most of their past
 * shifts (latest wins a tie), or null if none of their past shifts has a known region.
 */
export function regionFromBookings(bookings: BookingRow[], now: number): string | null {
  const tally = new Map<string, { n: number; last: number }>();
  for (const b of bookings) {
    const start = ms(b.start_at);
    if (!b.region || b.region === UNKNOWN || start > now || now - start > PAST_REGION_WINDOW_MS) continue;
    const t = tally.get(b.region) ?? { n: 0, last: 0 };
    t.n++;
    t.last = Math.max(t.last, start);
    tally.set(b.region, t);
  }
  let best: [string, { n: number; last: number }] | null = null;
  for (const e of tally) if (!best || e[1].n > best[1].n || (e[1].n === best[1].n && e[1].last > best[1].last)) best = e;
  return best?.[0] ?? null;
}

export function evaluateShift(input: EvaluateInput): ShiftEvaluation {
  const { shift, settings, now } = input;
  const start = ms(shift.start_at);
  const end = ms(shift.end_at);
  const shiftForText = { role: shift.role, site_name: venueName(shift.client_name, shift.site_name), start, end };
  const candidate: HoursShift = {
    start,
    end,
    venue: shift.client_name,
    region: shift.region,
    jobId: shift.job_id,
  };
  const offerShiftMap = new Map(input.offerShifts.map((s) => [s.job_id, s]));
  const out: ShiftEvaluation = {
    ready: [],
    unknown: [],
    onboarding: [],
    notEligible: [],
    pool: { local: 0, travel: 0, unknown: 0, total: 0 },
  };
  const licensed = isLicensedRole(shift.role);
  const chefIds = chefClassificationIds({ ...(input.classificationNames ?? {}), [shift.classification_id]: shift.role });
  const chefShift = isChefRole(shift.role);
  const isPdShift = shift.region === "Port Douglas" || PD_TEXT.test(`${shift.client_name} ${shift.site_name}`);

  const catalogue = input.catalogue ?? [];
  const catalogueById = new Map(catalogue.map((c) => [c.id, c]));
  const relatedIds = relatedClassificationIds(shift.role, shift.classification_id, catalogue);

  const bookingsByWorker = new Map<string, BookingRow[]>();
  for (const b of input.bookings) {
    const list = bookingsByWorker.get(b.worker_id);
    if (list) list.push(b);
    else bookingsByWorker.set(b.worker_id, [b]);
  }

  for (const w of input.workers) {
    // 0. Placeholder / test records
    if (isExcludedName(w.first_name, w.last_name, settings.exclude_name_pattern)) continue;

    const name = `${w.first_name} ${w.last_name}`.trim();
    // No address yet: place them by where they've worked, so out-of-area staff don't show
    // under Location unknown. Only people with no address and no placed past shifts stay unknown.
    const pastRegion = w.region === UNKNOWN ? regionFromBookings(bookingsByWorker.get(w.worker_id) ?? [], now) : null;
    const workerRegion = pastRegion ?? w.region;
    const travel = travelFor(shift.region, workerRegion);
    const chef = !chefShift && w.classification_ids.some((c) => chefIds.has(c));
    const base = {
      worker_id: w.worker_id,
      name,
      phone: w.phone,
      region: workerRegion,
      suburb: w.suburb ?? null,
      notes: [] as string[],
      steps: [] as string[],
      progress: null as string | null,
      score: 0,
      tier: travel === "unknown" ? 9 : travel ? travel.tier : 0,
      venueTier: 0 as 0 | 1 | 2,
      travel: !!travel && travel !== "unknown" && travel.tier === 1,
      travelCharge: !!travel && travel !== "unknown" && travel.travelCharge,
      chef,
      pdHistory: false,
      onboardingPct: w.onboarding_pct ?? null,
      dormant: false,
      text: null as string | null,
      offerId: null as string | null,
      relatedRole: null as string | null,
    };
    const myOffer = input.offers.find(
      (o) => o.worker_id === w.worker_id && o.job_id === shift.job_id && isActiveOffer(o, settings, now),
    );
    base.offerId = myOffer?.id ?? null;
    const travelNotes = (): string[] =>
      base.travelCharge ? ["Client pays 2hr travel"] : base.travel ? ["Travel"] : [];

    // 1. Active audit flag
    const flag = input.flags.find((f) => f.worker_id === w.worker_id && f.active);
    const family = roleFamily(shift.role);
    const holdsRole =
      w.classification_ids.includes(shift.classification_id) || (!!family && !!w.role_families?.includes(family));
    if (flag) {
      if (!holdsRole) continue;
      out.notEligible.push({
        ...base,
        group: "not_eligible",
        reason: `Audit flag: ${flag.issue}${flag.flagged_by ? ` (flagged by ${flag.flagged_by})` : ""}`,
      });
      continue;
    }
    // 2. Blocking status
    if (w.status && STATUS_LABEL[w.status]) {
      if (!holdsRole) continue;
      out.notEligible.push({ ...base, group: "not_eligible", reason: `Status: ${STATUS_LABEL[w.status]}` });
      continue;
    }
    // 3. Role (or, for pending sign-ups only, a related role), 4. Region
    const pendingApp = w.source === "app" && (w.status === "PENDING" || w.status === "PENDING_REVIEW");
    const relatedId = !holdsRole && pendingApp ? w.classification_ids.find((c) => relatedIds.has(c)) : undefined;
    if (!holdsRole && !relatedId) continue;
    if (relatedId) {
      const c = catalogueById.get(relatedId);
      base.relatedRole = c ? classificationLabel(c) : "a related role";
    }
    if (travel === null) continue;

    // 5. Working hours (filled bookings + active offers on other shifts)
    const mine: HoursShift[] = input.bookings
      .filter((b) => b.worker_id === w.worker_id)
      .map((b) => ({ start: ms(b.start_at), end: ms(b.end_at), venue: b.client_name, region: b.region, jobId: b.job_id }));
    for (const o of input.offers) {
      if (o.worker_id !== w.worker_id || o.job_id === shift.job_id || !isActiveOffer(o, settings, now)) continue;
      const s = offerShiftMap.get(o.job_id);
      if (s) mine.push({ start: ms(s.start_at), end: ms(s.end_at), venue: s.client_name, region: s.region, jobId: s.job_id });
    }
    const hours = checkHours(candidate, mine, settings);
    if (!hours.ok) {
      out.notEligible.push({ ...base, group: "not_eligible", reason: hours.reason });
      continue;
    }

    const clearance = input.clearances.find((c) => c.worker_id === w.worker_id);

    // 6. Signing up / JobAdder lead
    if (w.source === "jobadder" || w.status === "PENDING" || w.status === "PENDING_REVIEW") {
      // Same area rule as Ready to book, but stricter: nobody is nudged to onboard for a shift
      // unless we know they're local or within travel. No address and no past shifts → left out.
      if (travel === "unknown" && shift.region !== UNKNOWN) continue;
      const profileComplete = w.source !== "jobadder" && (w.onboarding_pct ?? 0) >= 100;
      const steps =
        w.source === "jobadder"
          ? [SIGNUP_STEP, APPROVAL_STEP]
          : [
              // Steps saved before Nov 2026 said "Sign your contract"; contracts go out via JobAdder.
              ...(w.onboarding_steps ?? []).map((st) => (st === "Sign your contract" ? "Contract to sign (we send it via JobAdder)" : st)),
              APPROVAL_STEP,
            ];
      out.onboarding.push({
        ...base,
        group: "onboarding",
        reason: steps.join(" · "),
        steps,
        notes: [
          ...(base.relatedRole ? [`Holds ${base.relatedRole}. Add ${shift.role} in Z Rec before booking`] : []),
          ...travelNotes(),
          ...(chef ? ["Also a chef"] : []),
          ...leadNotes(w),
        ],
        progress:
          w.source === "jobadder" ? leadProgress(w) : `Signing up, ${w.onboarding_pct ?? 0}% done`,
        text:
          w.source === "jobadder"
            ? leadText(w.first_name, shiftForText)
            : onboardingText(w.first_name, shiftForText, steps, { profileComplete }),
      });
      continue;
    }
    // 7. Convention Centre (both centres, every site but Operations): being approved in the
    // Signature Staff App counts as the document check, since the app verifies documents
    // (RSA, food safety) before approval. Pending sign-ups stay under Needs onboarding and
    // become ready once approved. A manual "Convention Centre cleared" tick isn't needed.
    // 8. Licensed shift and expired RSA / RMLV
    const notes: string[] = [];
    if (licensed) {
      const exp = clearance?.rsa_or_rmlv_expiry;
      if (exp) {
        if (parseIsoDate(exp) < parseIsoDate(isoDate(start))) {
          out.notEligible.push({
            ...base,
            group: "not_eligible",
            reason: `RSA or RMLV expired on ${formatLongDate(parseIsoDate(exp))}`,
          });
          continue;
        }
      } else {
        notes.push("RSA expiry not recorded");
      }
    }
    // 9. Ready
    if (w.status !== "ACTIVE") continue;
    const favourite = input.favourites.some((f) => f.worker_id === w.worker_id && f.client_id === shift.client_id);
    const sc = scoreWorker(w, input.bookings.filter((b) => b.worker_id === w.worker_id), shift, favourite, now);

    const parts: string[] = [];
    if (travel === "unknown") parts.push("Location unknown");
    else if (pastRegion)
      parts.push(
        travel.tier === 0 ? `Works in ${pastRegion} (no address yet)` : `Works in ${pastRegion}, travel (no address yet)`,
      );
    else parts.push(travel.tier === 0 ? `${w.region} local` : `From ${w.region} (travel)`);
    if (sc.atSite) parts.push(`${plural(sc.atSite, "shift")} at this venue, last ${formatDate(sc.lastAtSite!)}`);
    else if (sc.atClient) parts.push(`${plural(sc.atClient, "shift")} for this client, last ${formatDate(sc.lastAtClient!)}`);
    else if (sc.inRole) parts.push(`${sc.inRole} past ${shift.role} shift${sc.inRole === 1 ? "" : "s"}`);
    if (sc.dormant) parts.push("Dormant");
    else if (sc.daysAgo !== null)
      parts.push(sc.daysAgo === 0 ? "worked today" : sc.daysAgo === 1 ? "worked yesterday" : `worked ${sc.daysAgo} days ago`);
    if (favourite) parts.push("client favourite");

    const cardNotes = [...travelNotes()];
    if (chef) cardNotes.push("Also a chef");
    cardNotes.push(hours.note ?? "No clash");
    cardNotes.push(...notes);

    const card: Card = {
      ...base,
      group: travel === "unknown" ? "unknown" : "ready",
      reason: parts.slice(0, 4).join(" · "),
      notes: cardNotes,
      score: sc.score,
      venueTier: sc.venueTier,
      pdHistory: sc.pdHistory,
      dormant: sc.dormant,
      text: readyText(w.first_name, shiftForText, settings),
    };
    (travel === "unknown" ? out.unknown : out.ready).push(card);
  }

  const cmp = compareReady(isPdShift);
  out.ready.sort(cmp);
  out.unknown.sort(cmp);
  const minPct = settings.pending_min_onboarding_pct;
  const pendingRank = (c: Card) =>
    c.progress?.startsWith("Approved") ? 0 : c.onboardingPct === null ? 3 : c.onboardingPct >= minPct ? 1 : 2;
  out.onboarding.sort(
    (a, b) =>
      Number(!!a.relatedRole) - Number(!!b.relatedRole) ||
      pendingRank(a) - pendingRank(b) ||
      a.tier - b.tier ||
      (b.onboardingPct ?? -1) - (a.onboardingPct ?? -1) ||
      a.name.localeCompare(b.name),
  );
  // Up to ONBOARDING_SUGGESTIONS per shift: exact role first, then related roles.
  out.onboarding = out.onboarding.slice(0, ONBOARDING_SUGGESTIONS);
  out.notEligible.sort((a, b) => a.name.localeCompare(b.name));

  const local = out.ready.filter((c) => c.tier === 0).length;
  const travelCount = out.ready.length - local;
  out.pool = { local, travel: travelCount, unknown: out.unknown.length, total: out.ready.length + out.unknown.length };
  return out;
}

/** Ready to book followed by the Location unknown group, as shown on the page. */
export const readyInOrder = (e: ShiftEvaluation) => [...e.ready, ...e.unknown];

/** "14 approved Chef de Partie staff: 13 in Port Douglas · 1 from Cairns (travel)" */
export function poolLine(e: ShiftEvaluation, role: string, region: string): string {
  const p = e.pool;
  const parts: string[] = [];
  if (region !== UNKNOWN) parts.push(`${p.local} in ${region}`);
  if (p.travel) {
    const from = [...new Set(e.ready.filter((c) => c.tier === 1).map((c) => c.region))].join(", ");
    parts.push(`${p.travel} from ${from} (travel)`);
  }
  if (p.unknown) parts.push(`${p.unknown} location unknown`);
  return `${p.total} approved ${role} staff${parts.length ? `: ${parts.join(" · ")}` : ""}`;
}

export function csvRows(e: ShiftEvaluation, settings: Settings) {
  return [
    ...readyInOrder(e)
      .slice(0, settings.top_ready)
      .map((c) => ({ group: "Ready to book", name: c.name, phone: c.phone ?? "", text: c.text ?? "" })),
    ...e.onboarding.map((c) => ({ group: "Needs onboarding", name: c.name, phone: c.phone ?? "", text: c.text ?? "" })),
  ];
}

export { firstNameOf, UNKNOWN };
