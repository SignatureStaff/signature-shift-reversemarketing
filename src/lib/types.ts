// Shared types for Signature Reverse Marketing.

// Must match the app_users_roles_check constraint in the database (admin, sender, tester).
// "sender" is the recruiter role: automatic sign-up gives it to every Signature Staff account.
export type Role = "admin" | "sender" | "tester";
export const DB_ROLES: readonly Role[] = ["admin", "sender", "tester"];
export const ROLE_OPTIONS: { id: Role; label: string }[] = [
  { id: "sender", label: "Recruiter" },
  { id: "admin", label: "Admin" },
];
export function roleLabel(role: string): string {
  return ROLE_OPTIONS.find((r) => r.id === role)?.label ?? (role === "tester" ? "Tester" : role);
}

export interface AppUser {
  id: string;
  name: string;
  email: string | null;
  roles: Role[];
}

/** The editable profile details extracted from a resume. */
export interface ProfileData {
  [key: string]: string | string[];
  skills: string[];
  experience: string;
  target_titles: string[];
  locations: string[];
  industries: string[];
  availability: string;
}

export const EMPTY_PROFILE: ProfileData = {
  skills: [],
  experience: "",
  target_titles: [],
  locations: [],
  industries: [],
  availability: "",
};

export interface CandidateRow {
  id: string;
  first_name: string;
  surname: string | null;
  phone: string | null;
  email: string | null;
  status: string;
  resume_path: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
}

export interface ConsentRow {
  id: string;
  candidate_id: string;
  confirmed_by: string | null;
  confirmed_by_name: string | null;
  confirmed_at: string;
}

export interface ProfileRow {
  candidate_id: string;
  extracted: ProfileData | null;
  edited: ProfileData | null;
  summary: string | null;
  generalised: boolean;
  approved_at: string | null;
  approved_by: string | null;
}

export interface LinkRow {
  candidate_id: string;
  token: string;
  first_name: string;
  headline: string | null;
  summary: string;
  details: ProfileData | null;
  active: boolean;
  activated_at: string | null;
  deactivated_at: string | null;
}

export interface EmployerRow {
  id: string;
  name: string;
  source: string;
  job_title: string | null;
  location: string | null;
  ad_url: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export type MatchStatus = "drafted" | "sent" | "interested" | "placed" | "declined";
export const MATCH_STATUSES: MatchStatus[] = ["drafted", "sent", "interested", "placed", "declined"];

export interface MatchRow {
  id: string;
  candidate_id: string;
  employer_id: string;
  fit_score: number | null;
  fit_reason: string | null;
  status: MatchStatus;
  status_updated_by: string | null;
  status_updated_at: string | null;
  created_at: string;
}

export interface DraftRow {
  id: string;
  match_id: string;
  subject: string | null;
  body: string | null;
  generated_at: string;
  edited_by: string | null;
  edited_at: string | null;
}
