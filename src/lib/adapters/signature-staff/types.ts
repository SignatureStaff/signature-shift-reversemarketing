// Shapes returned by the Signature Staff App today. Dates are Unix ms as strings.

export interface RawShift {
  jobId: string;
  title: string;
  status: string;
  clientId: string;
  clientName: string;
  /** Missing on some real shifts (no site attached). */
  siteId?: string | null;
  siteName?: string | null;
  startDate: string;
  endDate: string;
  classificationId: string;
  classificationName: string;
  numberOfWorkersRequired: number;
  workersShouldApplyToJob?: boolean;
}

export interface RawSiteDetails {
  address: { postcode?: string | null; suburb?: string | null };
}

export interface RawRecommendedWorker {
  workerId: string;
  firstName: string;
  lastName: string;
  isFavourite: boolean;
  rating: number | null;
  overlappingJobCount: number;
}

export interface RawRecommendation {
  jobId: string;
  workers: RawRecommendedWorker[];
}

export interface RawWorkerDetails {
  id: string;
  firstName?: string;
  lastName?: string;
  phoneNumber?: string | null;
  address?: { postcode?: string | null; suburb?: string | null } | null;
  status: string;
}

/** A filled or completed shift from listShiftsForTenant. */
export interface RawTenantShift {
  jobId: string;
  userId: string | null;
  clientId: string;
  clientName: string;
  siteId?: string | null;
  siteName?: string | null;
  classificationId: string;
  classificationName?: string | null;
  startDate: string;
  endDate: string;
  status: string;
}

export interface RawFoundWorker {
  id: string;
  firstName: string;
  lastName: string;
  classificationIds: string[];
  status: string;
  onboardingPercentage?: number | null;
}

export interface Page<T> {
  items: T[];
  nextPageToken?: string | null;
}

/** verifyWorkerContractStatus: one entry per contract; requiresAction means not signed yet. */
export interface RawContractStatus {
  contractStatuses: { requiresAction: boolean; requiresActionDescription?: string | null; isAgreedTo?: boolean }[];
}

/** listWorkersMissingRequiredDocuments: one page, tenant-wide. */
export interface RawMissingDocuments {
  workers: { workerId: string; missingRequiredTags: string[] }[];
  nextPageToken?: string | null;
}

export interface RawOnboardingSummary {
  blockers: { pageKey: string; questionKey?: string; questionTitle: string }[];
}

/**
 * The only operations Shift Matcher may call on the Signature Staff App.
 * Every one of them is a read. Anything else throws before a call is made.
 */
export const SIGNATURE_STAFF_READ_OPERATIONS = [
  "listUnfilledShifts",
  "getSiteDetails",
  "findWorkers",
  "listShiftsForTenant",
  "recommendWorkersForUnfilledShifts",
  "getWorkerDetails",
  "getWorkerOnboardingSummary",
  "verifyWorkerContractStatus",
  "listWorkersMissingRequiredDocuments",
  "listClassifications",
] as const;
export type SignatureStaffOperation = (typeof SIGNATURE_STAFF_READ_OPERATIONS)[number];

export class WriteOperationBlocked extends Error {
  constructor(name: string) {
    super(`Blocked: "${name}" isn't a read operation. Shift Matcher never changes anything in the Signature Staff App.`);
    this.name = "WriteOperationBlocked";
  }
}

export function assertReadOperation(name: string): asserts name is SignatureStaffOperation {
  if (!(SIGNATURE_STAFF_READ_OPERATIONS as readonly string[]).includes(name)) throw new WriteOperationBlocked(name);
}

export interface SignatureStaffAdapter {
  mode: "demo" | "live";
  listUnfilledShifts(startMs: number, endMs: number, limit: number): Promise<RawShift[]>;
  getSiteDetails(siteId: string): Promise<RawSiteDetails>;
  /** One page of workers holding a classification, by status. Never by name. Max 500 per page. */
  findWorkers(classificationId: string, statuses: string[], pageToken?: string | null): Promise<Page<RawFoundWorker>>;
  /** One page of FILLED / COMPLETED shifts across the tenant in a date window. */
  listShiftsForTenant(
    startMs: number,
    endMs: number,
    statuses: ("FILLED" | "COMPLETED")[],
    pageToken?: string | null,
  ): Promise<Page<RawTenantShift>>;
  /** Used only for rating and client favourite; never as the candidate pool (max 25 per shift). */
  recommendWorkersForUnfilledShifts(jobIds: string[], limitPerShift: number): Promise<RawRecommendation[]>;
  getWorkerDetails(workerId: string): Promise<RawWorkerDetails>;
  getWorkerOnboardingSummary(workerId: string): Promise<RawOnboardingSummary>;
  /** Whether the worker still has a contract to sign. Read-only: never agrees to anything. */
  verifyWorkerContractStatus(workerId: string): Promise<RawContractStatus>;
  /** One page of workers missing required documents (tenant-wide). */
  listWorkersMissingRequiredDocuments(pageToken?: string | null): Promise<RawMissingDocuments>;
  /** Every role (classification) in the tenant: id, name and group. */
  listClassifications(): Promise<{ id: string; name: string; classificationGroupName?: string | null }[]>;
}

export const WORKER_STATUSES = [
  "ACTIVE",
  "PENDING",
  "PENDING_REVIEW",
  "DOCS_EXPIRED",
  "ON_HOLD",
  "SUSPENDED",
  "TERMINATED",
] as const;
