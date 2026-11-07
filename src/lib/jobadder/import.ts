// JobAdder "import" mode: leads from an uploaded Candidates export. No JobAdder API calls.
// Pure functions; runs in the browser. Only the columns in KEPT_COLUMNS are ever read
// out of the file — every other column (email, address, date of birth, emergency
// contact, salaries, notes…) is never copied into any object, stored or sent.
import { ROLE_FAMILIES, type RoleFamily, type Settings, type WorkerRow } from "../domain/types";
import { regionFor, regionFromText, UNKNOWN } from "../domain/regions";
import { ImportFileError } from "./table";

export const KEPT_COLUMNS = [
  "candidate_id",
  "first_name",
  "last_name",
  "mobile",
  "phone",
  "suburb",
  "state",
  "postcode",
  "ideal_position",
  "current_position",
  "status",
  "date_updated",
  "work_rights",
] as const;
type Kept = (typeof KEPT_COLUMNS)[number];
export type KeptRow = Record<Kept, string>;

const HEADERS: Record<Kept, string[]> = {
  candidate_id: ["candidateid", "candidatenumber", "candidateno", "id"],
  first_name: ["firstname", "givenname"],
  last_name: ["lastname", "surname", "familyname"],
  mobile: ["mobile", "mobilephone", "mobilenumber"],
  phone: ["phone", "phonenumber"],
  suburb: ["suburb", "city", "town"],
  state: ["state"],
  postcode: ["postcode", "postalcode", "zip", "zipcode"],
  ideal_position: ["idealposition"],
  current_position: ["currentposition", "currentjobtitle", "currenttitle"],
  status: ["status", "candidatestatus"],
  date_updated: ["dateupdated", "updated", "lastupdated", "updatedat"],
  work_rights: [],
};
const REQUIRED: Kept[] = ["candidate_id", "first_name", "status"];
const LABEL: Record<Kept, string> = {
  candidate_id: "Candidate ID",
  first_name: "First Name",
  last_name: "Last Name",
  mobile: "Mobile",
  phone: "Phone",
  suburb: "Suburb",
  state: "State",
  postcode: "Postcode",
  ideal_position: "Ideal Position",
  current_position: "Current Position",
  status: "Status",
  date_updated: "Date Updated",
  work_rights: "Work rights in Australia",
};

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Header row → column index for each kept field (−1 when absent). */
export function mapHeaders(header: string[]): Record<Kept, number> {
  const n = header.map((h) => norm(h ?? ""));
  const out = {} as Record<Kept, number>;
  for (const k of KEPT_COLUMNS) {
    out[k] = k === "work_rights" ? n.findIndex((h) => h.includes("workrights")) : n.findIndex((h) => HEADERS[k].includes(h));
  }
  const missing = REQUIRED.filter((k) => out[k] < 0);
  if (missing.length)
    throw new ImportFileError(
      `This doesn't look like a JobAdder Candidates export. Missing column${missing.length > 1 ? "s" : ""}: ${missing.map((k) => LABEL[k]).join(", ")}.`,
    );
  return out;
}

/** Only the kept columns, trimmed. Nothing else is copied out of the file. */
export function keepColumns(table: string[][]): KeptRow[] {
  if (!table.length) throw new ImportFileError("This file is empty.");
  const idx = mapHeaders(table[0]!);
  return table.slice(1).map((r) => {
    const row = {} as KeptRow;
    for (const k of KEPT_COLUMNS) row[k] = idx[k] >= 0 ? String(r[idx[k]] ?? "").trim() : "";
    return row;
  });
}

// ---- Status ----

export const PLACED_TEMP_LABEL = "Placed (Temp) – check the Signature Staff App";

export type StatusDecision = { keep: true; label: string } | { keep: false; doNotContact: boolean };

/** Which JobAdder statuses become leads. Do Not Contact is never imported, whatever the settings. */
export function statusDecision(status: string, includeInactive: boolean): StatusDecision {
  const s = status.toLowerCase().replace(/[‒-―]/g, "-").replace(/\s+/g, " ").trim();
  if (/do\s*not\s*contact|\bdnc\b/.test(s)) return { keep: false, doNotContact: true };
  if (s === "active") return { keep: true, label: "Active" };
  if (s === "active - interviewing" || s === "active-interviewing") return { keep: true, label: "Active - Interviewing" };
  if (s === "placed (temp)") return { keep: true, label: PLACED_TEMP_LABEL };
  if (s === "inactive" && includeInactive) return { keep: true, label: "Inactive" };
  return { keep: false, doNotContact: false };
}

// ---- Roles ----

const words = (s: string) => ` ${s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()} `;

export function keywordList(csv: string): string[] {
  return csv
    .split(/[,\n]/)
    .map((k) => words(k).trim())
    .filter(Boolean);
}

/** Role families whose keywords appear (as whole words) in the text. */
export function matchFamilies(text: string, keywords: Record<RoleFamily, string>): RoleFamily[] {
  const t = words(text.replace(/f&b/gi, "fnb"));
  if (!t.trim()) return [];
  return ROLE_FAMILIES.filter((f) => keywordList(keywords[f].replace(/f&b/gi, "fnb")).some((k) => t.includes(` ${k} `)));
}

// ---- Location, phone, work rights, dates ----

const QLD = /^(qld|queensland)$/i;

/** Queensland if the state says so, else a 4xxx postcode, else a known Queensland suburb. */
export function isQueensland(r: Pick<KeptRow, "state" | "postcode" | "suburb">): boolean {
  if (r.state) return QLD.test(r.state.trim());
  if (r.postcode) return /^4\d{3}$/.test(r.postcode.trim());
  const g = regionFromText(r.suburb);
  return !!g && g !== "Elsewhere";
}

/** Comparable mobile: the last 9 digits (drops 0 / +61 / 61 prefixes and spaces). */
export function mobileKey(p: string | null | undefined): string | null {
  const d = String(p ?? "").replace(/\D/g, "");
  return d.length >= 9 ? d.slice(-9) : null;
}

/** A short card label for the Work rights column. */
export function workRightsLabel(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  if (/citizen/i.test(s)) return "Citizen";
  if (/permanent|\bpr\b/i.test(s)) return "Permanent resident";
  if (/working holiday|\b417\b|\b462\b|\bwhv\b/i.test(s)) return "Working holiday visa";
  if (/student|\b500\b/i.test(s)) return "Student visa";
  if (/no\b|none|not/i.test(s)) return "No work rights";
  return s.length > 24 ? `${s.slice(0, 23)}…` : s;
}

/** Excel serial dates become ISO dates; text dates are kept as given. */
export function dateText(v: string): string {
  if (/^\d{4,5}(\.\d+)?$/.test(v)) {
    const ms = Math.round((Number(v) - 25569) * 86_400_000);
    return new Date(ms).toISOString().slice(0, 10);
  }
  return v;
}

// ---- Build ----

export interface ImportedLead {
  candidate_id: string;
  first_name: string;
  last_name: string;
  mobile: string | null;
  suburb: string | null;
  state: string | null;
  postcode: string | null;
  region: string;
  ideal_position: string;
  current_position: string;
  status_label: string;
  date_updated: string | null;
  work_rights: string | null;
  role_families: RoleFamily[];
}

export interface ImportPreview {
  rowsRead: number;
  qldLeads: number;
  skippedInApp: number;
  skippedStatus: number;
  skippedDoNotContact: number;
  skippedNonQld: number;
  skippedNoId: number;
  noRoleMatched: number;
}

export interface JobAdderImport {
  leads: ImportedLead[];
  preview: ImportPreview;
  /** When the export was made (ISO date). */
  exported_at: string;
  imported_at: string;
  imported_by: string;
}

/**
 * Kept rows → leads. Order: Do Not Contact and status, then Queensland, then
 * mobiles already in the Signature Staff App, then role (unmatched kept, counted).
 * A Candidate ID that appears twice keeps its last row.
 */
export function buildLeads(
  rows: KeptRow[],
  ctx: { appMobiles: Set<string>; settings: Pick<Settings, "role_keywords" | "jobadder_include_inactive"> },
): { leads: ImportedLead[]; preview: ImportPreview } {
  const p: ImportPreview = {
    rowsRead: rows.length,
    qldLeads: 0,
    skippedInApp: 0,
    skippedStatus: 0,
    skippedDoNotContact: 0,
    skippedNonQld: 0,
    skippedNoId: 0,
    noRoleMatched: 0,
  };
  const byId = new Map<string, ImportedLead>();
  for (const r of rows) {
    const st = statusDecision(r.status, ctx.settings.jobadder_include_inactive);
    if (!st.keep) {
      p.skippedStatus++;
      if (st.doNotContact) p.skippedDoNotContact++;
      continue;
    }
    if (!r.candidate_id) {
      p.skippedNoId++;
      continue;
    }
    if (!isQueensland(r)) {
      p.skippedNonQld++;
      continue;
    }
    const mobile = r.mobile || r.phone || null;
    const key = mobileKey(mobile);
    if (key && ctx.appMobiles.has(key)) {
      p.skippedInApp++;
      continue;
    }
    let fams = matchFamilies(r.ideal_position, ctx.settings.role_keywords);
    if (!fams.length) fams = matchFamilies(r.current_position, ctx.settings.role_keywords);
    byId.set(r.candidate_id, {
      candidate_id: r.candidate_id,
      first_name: r.first_name,
      last_name: r.last_name,
      mobile,
      suburb: r.suburb || null,
      state: r.state || null,
      postcode: r.postcode || null,
      region: regionFor(r.postcode, r.suburb),
      ideal_position: r.ideal_position,
      current_position: r.current_position,
      status_label: st.label,
      date_updated: r.date_updated ? dateText(r.date_updated) : null,
      work_rights: workRightsLabel(r.work_rights),
      role_families: fams,
    });
  }
  const leads = [...byId.values()];
  p.qldLeads = leads.length;
  p.noRoleMatched = leads.filter((l) => !l.role_families.length).length;
  return { leads, preview: p };
}

/** Mobiles of everyone already in the Signature Staff App. */
export function appMobileKeys(workers: WorkerRow[]): Set<string> {
  const s = new Set<string>();
  for (const w of workers) if (w.source === "app") {
    const k = mobileKey(w.phone);
    if (k) s.add(k);
  }
  return s;
}

/** Leads as workers for the shift pages. Role-unknown leads and app duplicates are left out. */
export function leadsToWorkers(imp: JobAdderImport, appWorkers: WorkerRow[]): WorkerRow[] {
  const app = appMobileKeys(appWorkers);
  return imp.leads
    .filter((l) => l.role_families.length && !(mobileKey(l.mobile) && app.has(mobileKey(l.mobile)!)))
    .map((l) => ({
      worker_id: `ja-${l.candidate_id}`,
      source: "jobadder" as const,
      first_name: l.first_name,
      last_name: l.last_name,
      phone: l.mobile,
      postcode: l.postcode,
      suburb: l.suburb,
      region: l.region || UNKNOWN,
      status: null,
      classification_ids: [],
      rating: null,
      onboarding_pct: null,
      onboarding_steps: [],
      refreshed_at: imp.imported_at,
      role_families: l.role_families,
      lead: { ideal_position: l.ideal_position, current_position: l.current_position, status_label: l.status_label, work_rights: l.work_rights },
    }));
}

/** Whole days between the export and now. */
export function exportAgeDays(imp: Pick<JobAdderImport, "exported_at">, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(imp.exported_at)) / 86_400_000));
}

export const STALE_EXPORT_DAYS = 14;
