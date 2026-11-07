import type { ShiftRow } from "./types";

export interface ShiftGroup {
  /** Stable key: the first job id in the group (used in the URL). */
  key: string;
  jobIds: string[];
  /** The group's representative shift (all members share client, site, role, start and end). */
  shift: ShiftRow;
  /** Sum of workers required across identical jobs. */
  short: number;
}

export interface ShiftList {
  groups: ShiftGroup[];
  labourHidden: number;
  startedSkipped: number;
}

const ms = (iso: string) => Date.parse(iso);

/**
 * Unfilled shifts in the window, as shown on the Shifts screen: shifts already
 * started are skipped, identical jobs (same client, site, role, start and end)
 * are grouped with "short N". Every unfilled role is shown, labour and trades included.
 */
export function groupShifts(rows: ShiftRow[], now: number, windowEnd: number): ShiftList {
  const open = rows.filter((s) => s.status === "UNFILLED" && ms(s.start_at) < windowEnd && ms(s.end_at) > now);
  const startedSkipped = open.filter((s) => ms(s.start_at) <= now).length;
  const upcoming = open.filter((s) => ms(s.start_at) > now);
  // Labour and trade shifts used to be hidden; every unfilled shift in Z Rec is shown now.
  const labourHidden = 0;

  const map = new Map<string, ShiftGroup>();
  for (const s of [...upcoming].sort((a, b) => ms(a.start_at) - ms(b.start_at) || a.job_id.localeCompare(b.job_id))) {
    const k = [s.client_id, s.site_id, s.classification_id, s.start_at, s.end_at].join("|");
    const g = map.get(k);
    if (g) {
      g.jobIds.push(s.job_id);
      g.short += s.needed;
    } else map.set(k, { key: s.job_id, jobIds: [s.job_id], shift: s, short: s.needed });
  }
  return { groups: [...map.values()], labourHidden, startedSkipped };
}

/** The group a job belongs to (for the Shift detail URL), even if it was grouped under another job id. */
export function findGroup(list: ShiftList, jobId: string): ShiftGroup | undefined {
  return list.groups.find((g) => g.jobIds.includes(jobId));
}
