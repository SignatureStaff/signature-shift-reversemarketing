import type { Page, SignatureStaffAdapter } from "./types";
import { CL, DEMO_BOOKINGS, DEMO_NOW, DEMO_SHIFTS, DEMO_WORKERS, SITES } from "../../demo/seed";

export interface DemoOptions {
  /** Job ids to treat as filled (simulates a shift being booked in the source). */
  filled?: string[];
  /** Extra filled bookings, e.g. the person who took a filled shift. */
  extraBookings?: typeof DEMO_BOOKINGS;
  /** Page size for findWorkers / listShiftsForTenant (the live system caps at 500). */
  pageSize?: number;
  /** Make every call fail, to simulate the Signature Staff App not answering. */
  failing?: boolean;
}

function paginate<T>(all: T[], pageToken: string | null | undefined, size: number): Page<T> {
  const offset = pageToken ? Number(pageToken) : 0;
  const items = all.slice(offset, offset + size);
  const next = offset + items.length;
  return { items, nextPageToken: next < all.length ? String(next) : null };
}

export function createDemoSignatureAdapter(opts: DemoOptions = {}): SignatureStaffAdapter {
  const filled = new Set(opts.filled ?? []);
  const bookings = [...DEMO_BOOKINGS, ...(opts.extraBookings ?? [])];
  const size = Math.min(opts.pageSize ?? 500, 500);
  const p = <T>(v: T): Promise<T> =>
    opts.failing ? Promise.reject(new Error("The Signature Staff App didn't answer")) : Promise.resolve(structuredClone(v));

  return {
    mode: "demo",
    listUnfilledShifts: (startMs, endMs, limit) =>
      p(
        DEMO_SHIFTS.filter(
          (s) => !filled.has(s.jobId) && Number(s.endDate) > startMs && Number(s.startDate) < endMs,
        ).slice(0, limit),
      ),
    getSiteDetails: (siteId) => p({ address: SITES[siteId] ?? {} }),
    findWorkers: (classificationId, statuses, pageToken) =>
      p(
        paginate(
          DEMO_WORKERS.filter((w) => statuses.includes(w.status) && w.classificationIds.includes(classificationId)).map(
            (w) => ({
              id: w.id,
              firstName: w.firstName,
              lastName: w.lastName,
              classificationIds: w.classificationIds,
              status: w.status,
              onboardingPercentage: w.onboardingPercentage ?? null,
            }),
          ),
          pageToken,
          size,
        ),
      ),
    listShiftsForTenant: (startMs, endMs, statuses, pageToken) =>
      p(
        paginate(
          bookings
            .filter((b) => Number(b.startDate) < endMs && Number(b.endDate) > startMs)
            .map((b) => ({
              jobId: b.jobId,
              userId: b.workerId,
              clientId: b.clientId,
              clientName: b.clientName,
              siteId: b.siteId,
              siteName: b.siteName,
              classificationId: b.classificationId,
              classificationName: b.classificationName,
              startDate: b.startDate,
              endDate: b.endDate,
              status: Number(b.endDate) < DEMO_NOW ? "COMPLETED" : "FILLED",
            }))
            .filter((b) => (statuses as string[]).includes(b.status)),
          pageToken,
          size,
        ),
      ),
    recommendWorkersForUnfilledShifts: (jobIds, limitPerShift) =>
      p(
        jobIds.map((jobId) => {
          const s = DEMO_SHIFTS.find((x) => x.jobId === jobId);
          const workers = DEMO_WORKERS.filter(
            (w) => s && w.status === "ACTIVE" && w.classificationIds.includes(s.classificationId),
          )
            .slice(0, Math.min(limitPerShift, 25))
            .map((w) => ({
              workerId: w.id,
              firstName: w.firstName,
              lastName: w.lastName,
              isFavourite: !!s && (w.favouriteClients ?? []).includes(s.clientId),
              rating: w.rating ?? null,
              overlappingJobCount: 0,
            }));
          return { jobId, workers };
        }),
      ),
    getWorkerDetails: (workerId) => {
      const w = DEMO_WORKERS.find((x) => x.id === workerId);
      if (!w) return Promise.reject(new Error("Worker not found"));
      return p({
        id: w.id,
        firstName: w.firstName,
        lastName: w.lastName,
        phoneNumber: w.phone,
        address: { postcode: w.postcode ?? null, suburb: w.suburb ?? null },
        status: w.status,
      });
    },
    getWorkerOnboardingSummary: (workerId) =>
      p({ blockers: DEMO_WORKERS.find((w) => w.id === workerId)?.blockers ?? [] }),
    // Demo: contract and document steps come from each worker's blockers, the way live reports them.
    verifyWorkerContractStatus: (workerId) => {
      const unsigned = (DEMO_WORKERS.find((w) => w.id === workerId)?.blockers ?? []).some((b) => /contract/i.test(b.pageKey));
      return p({ contractStatuses: unsigned ? [{ requiresAction: true, isAgreedTo: false }] : [] });
    },
    listClassifications: () => p(Object.values(CL).map((c) => ({ id: c.id, name: c.name, classificationGroupName: null }))),
    listWorkersMissingRequiredDocuments: () =>
      p({
        workers: DEMO_WORKERS.map((w) => ({
          workerId: w.id,
          missingRequiredTags: (w.blockers ?? []).filter((b) => b.pageKey === "documents").map((b) => b.questionKey ?? b.questionTitle),
        })).filter((w) => w.missingRequiredTags.length),
        nextPageToken: null,
      }),
  };
}
