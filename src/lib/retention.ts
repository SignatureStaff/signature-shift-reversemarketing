// Data retention: candidates with no placement are kept for 12 months, then flagged
// for a recruiter to delete. Nothing is deleted automatically.
import { DAY } from "./domain/time";

export const RETENTION_MONTHS = 12;
export const WARNING_DAYS = 30;

export type RetentionState = "placed" | "ok" | "due-soon" | "overdue";
export type Retention = { state: RetentionState; deleteBy: number };

/** Same day-of-month, 12 months on (clamped to the month's last day, e.g. 29 Feb -> 28 Feb). */
export function retentionDeadline(createdAt: number): number {
  const d = new Date(createdAt);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + RETENTION_MONTHS, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return target.getTime();
}

export function retentionStatus(createdAt: number, placed: boolean, now = Date.now()): Retention {
  const deleteBy = retentionDeadline(createdAt);
  if (placed) return { state: "placed", deleteBy };
  if (now >= deleteBy) return { state: "overdue", deleteBy };
  if (now >= deleteBy - WARNING_DAYS * DAY) return { state: "due-soon", deleteBy };
  return { state: "ok", deleteBy };
}

/** Private storage objects to remove when a candidate is deleted, grouped by bucket. */
export function candidateStorageObjects(
  candidate: { resume_path: string | null; source?: string | null },
  registrationFiles: { bucket: string; path: string }[],
): Record<string, string[]> {
  const byBucket: Record<string, string[]> = {};
  const add = (bucket: string, path: string) => {
    const list = (byBucket[bucket] ??= []);
    if (path && !list.includes(path)) list.push(path);
  };
  for (const f of registrationFiles) add(f.bucket, f.path);
  // Self-registered CVs live in the registration bucket (already listed above);
  // recruiter uploads live in the resumes bucket.
  const registered = registrationFiles.some((f) => f.path === candidate.resume_path);
  if (candidate.resume_path && !registered && candidate.source !== "self_registered") add("resumes", candidate.resume_path);
  return byBucket;
}
