// Row shapes mirror the database tables (timestamps as ISO strings).

export interface ShiftRow {
  job_id: string;
  role: string;
  classification_id: string;
  client_id: string;
  client_name: string;
  site_id: string;
  site_name: string;
  site_postcode: string | null;
  /** Venue region, or "Location unknown" when the venue's region isn't known. */
  region: string;
  start_at: string;
  end_at: string;
  needed: number;
  status: string; // UNFILLED | FILLED | GONE
  refreshed_at: string;
}

export interface WorkerRow {
  worker_id: string;
  source: "app" | "jobadder";
  first_name: string;
  last_name: string;
  phone: string | null;
  postcode: string | null;
  suburb: string | null;
  region: string;
  status: string | null;
  classification_ids: string[];
  rating: number | null;
  onboarding_pct: number | null;
  onboarding_steps: string[];
  refreshed_at: string;
  /** JobAdder import leads: role families matched from Ideal (or Current) Position. */
  role_families?: string[];
  /** JobAdder import leads: what the card shows. */
  lead?: { ideal_position: string; current_position: string; status_label: string; work_rights: string | null };
}

export interface BookingRow {
  worker_id: string;
  job_id: string;
  client_id: string;
  client_name: string;
  site_id: string | null;
  site_name: string | null;
  classification_id: string;
  /** Role name of the booked shift, used to spot chef classifications. */
  role: string | null;
  start_at: string;
  end_at: string;
  region: string | null;
}

export interface SiteRow {
  site_id: string;
  name: string;
  postcode: string | null;
  region: string;
  region_set_by: string | null;
}

export interface FavouriteRow {
  worker_id: string;
  client_id: string;
}

export const AUDIT_ISSUES = [
  "NSW competency card",
  "Victorian RSA",
  "Unaccredited provider",
  "Other",
] as const;
export type AuditIssue = (typeof AUDIT_ISSUES)[number];

export interface AuditFlagRow {
  id: string;
  worker_id: string;
  issue: string;
  note: string | null;
  active: boolean;
  flagged_by: string | null;
  flagged_at: string;
}

export interface ClearanceRow {
  worker_id: string;
  ccc_cleared: boolean;
  rsa_or_rmlv_expiry: string | null; // YYYY-MM-DD
  note: string | null;
  updated_by: string | null;
  updated_at: string;
}

export type OfferStatus = "offered" | "accepted" | "declined" | "lapsed";

export interface OfferRow {
  id: string;
  job_id: string;
  worker_id: string;
  offered_by: string | null;
  offered_at: string;
  status: OfferStatus;
}

export interface SyncRunRow {
  id: string;
  source: "shifts" | "staff" | "jobadder";
  started_at: string;
  finished_at: string | null;
  rows_read: number;
  ok: boolean;
  error: string | null;
}

export type SourceMode = "demo" | "live" | "off";
/** JobAdder also has "import": leads from an uploaded Candidates export, no API calls. */
export type JobAdderMode = SourceMode | "import";

export interface Settings {
  min_gap_hours: number;
  max_paid_hours: number;
  max_span_hours: number;
  break_after_hours: number;
  break_minutes: number;
  split_across_venues: "same_region" | "any";
  offer_hold_hours: number;
  top_ready: number;
  pending_min_onboarding_pct: number;
  exclude_name_pattern: string;
  boolean_templates: Record<RoleFamily, string>;
  /** Comma-separated keywords that map a JobAdder Ideal Position to each role family. */
  role_keywords: Record<RoleFamily, string>;
  /** Import JobAdder candidates with status Inactive (default off). */
  jobadder_include_inactive: boolean;
}

export const ROLE_FAMILIES = ["exhibitions", "chef", "cook", "steward", "fnb", "housekeeping", "labour"] as const;
export type RoleFamily = (typeof ROLE_FAMILIES)[number];

export const ROLE_FAMILY_LABELS: Record<RoleFamily, string> = {
  exhibitions: "Exhibitions",
  chef: "Chef",
  cook: "Cook",
  steward: "Steward / kitchen hand",
  fnb: "Food and beverage",
  housekeeping: "Housekeeping",
  labour: "Labour",
};

export const DEFAULT_BOOLEAN_TEMPLATES: Record<RoleFamily, string> = {
  exhibitions: '("general hand" OR "event crew" OR "exhibition" OR "bump in") AND {location}',
  chef: '("chef de partie" OR "CDP" OR "sous chef" OR "commis chef" OR cook) AND {location}',
  cook: '("cook" OR "catering assistant" OR "kitchen hand" OR canteen) AND {location}',
  steward: '("kitchen steward" OR "kitchen hand" OR dishwasher OR "marine steward" OR "camp attendant") AND {location}',
  fnb: '("food and beverage" OR "F&B" OR waiter OR waitress OR "wait staff" OR bartender) AND {location}',
  housekeeping: '(housekeeper OR "room attendant" OR "housekeeping attendant" OR cleaner) AND {location}',
  labour: '("labourer" OR "general hand" OR "event crew" OR "trade assistant") AND {location}',
};

export const DEFAULT_ROLE_KEYWORDS: Record<RoleFamily, string> = {
  exhibitions: "exhibition, exhibitions, event crew, bump in, bump out",
  chef: "chef, chef de partie, cdp, sous, sous chef, commis, demi chef, head chef, pastry",
  cook: "cook, catering, catering assistant, canteen",
  steward: "steward, kitchen steward, kitchen hand, kitchenhand, dishwasher, kp",
  fnb: "bartender, bar attendant, barista, waiter, waitress, wait staff, food and beverage, f&b, fnb, runner, function attendant, banquet, sommelier",
  housekeeping: "housekeeper, housekeeping, room attendant, cleaner, cleaning, laundry",
  labour: "labourer, laborer, general hand, trade assistant",
};

export const DEFAULT_SETTINGS: Settings = {
  min_gap_hours: 8,
  max_paid_hours: 12,
  max_span_hours: 16,
  break_after_hours: 6,
  break_minutes: 30,
  split_across_venues: "same_region",
  offer_hold_hours: 24,
  top_ready: 10,
  pending_min_onboarding_pct: 100,
  exclude_name_pattern: "\\b(placeholder|test)\\b",
  boolean_templates: { ...DEFAULT_BOOLEAN_TEMPLATES },
  role_keywords: { ...DEFAULT_ROLE_KEYWORDS },
  jobadder_include_inactive: false,
};

/** A fresh copy of the defaults (nested records copied). */
export const defaultSettings = (): Settings => ({
  ...DEFAULT_SETTINGS,
  boolean_templates: { ...DEFAULT_BOOLEAN_TEMPLATES },
  role_keywords: { ...DEFAULT_ROLE_KEYWORDS },
});

export type NumericSettingKey = Exclude<
  keyof Settings,
  "split_across_venues" | "exclude_name_pattern" | "boolean_templates" | "role_keywords" | "jobadder_include_inactive"
>;

export const SETTING_LABELS: Record<Exclude<keyof Settings, "boolean_templates" | "role_keywords">, string> = {
  jobadder_include_inactive: "Import JobAdder candidates marked Inactive",
  min_gap_hours: "Minimum hours between separate shifts",
  max_paid_hours: "Most paid hours in one working day",
  max_span_hours: "Longest working day, first start to last finish (hours)",
  break_after_hours: "Unpaid break applies to shifts longer than (hours)",
  break_minutes: "Unpaid break length (minutes)",
  split_across_venues: "Split shifts across venues",
  offer_hold_hours: "Hold an offer for (hours) before it lapses",
  top_ready: "How many Ready to book to show before Show all (never a cap)",
  pending_min_onboarding_pct: "List pending sign-ups at or above this onboarding % first",
  exclude_name_pattern: "Leave out names matching (placeholder or test records)",
};

export function parseSettings(rows: { key: string; value: string }[]): Settings {
  const s: Settings = defaultSettings();
  for (const { key, value } of rows) {
    if (key === "split_across_venues") {
      s.split_across_venues = value === "any" ? "any" : "same_region";
    } else if (key === "jobadder_include_inactive") {
      s.jobadder_include_inactive = value === "true";
    } else if (key.startsWith("keywords_")) {
      const fam = key.slice("keywords_".length) as RoleFamily;
      if ((ROLE_FAMILIES as readonly string[]).includes(fam)) s.role_keywords[fam] = value;
    } else if (key === "exclude_name_pattern") {
      s.exclude_name_pattern = value;
    } else if (key.startsWith("boolean_")) {
      const fam = key.slice("boolean_".length) as RoleFamily;
      if ((ROLE_FAMILIES as readonly string[]).includes(fam) && value.trim()) s.boolean_templates[fam] = value;
    } else if (key in s) {
      const n = Number(value);
      if (Number.isFinite(n)) (s as unknown as Record<string, number>)[key] = n;
    }
  }
  return s;
}

export function parseModes(rows: { key: string; value: string }[]): { signature: SourceMode; jobadder: JobAdderMode } {
  const val = (k: string) => rows.find((r) => r.key === k)?.value;
  const sig = val("mode_signature");
  const ja = val("mode_jobadder");
  return {
    signature: sig === "demo" || sig === "live" || sig === "off" ? sig : "demo",
    jobadder: ja === "demo" || ja === "live" || ja === "off" || ja === "import" ? ja : "off",
  };
}
