// Shared helpers for employer matching (safe to import from client or server).
import type { ProfileData } from "./types";

export type { ProfileData, MatchStatus } from "./types";
export { MATCH_STATUSES } from "./types";

export function asProfileData(v: unknown): ProfileData {
  const p = (v ?? {}) as Partial<ProfileData>;
  return {
    skills: Array.isArray(p.skills) ? p.skills.map(String) : [],
    experience: typeof p.experience === "string" ? p.experience : "",
    target_titles: Array.isArray(p.target_titles) ? p.target_titles.map(String) : [],
    locations: Array.isArray(p.locations) ? p.locations.map(String) : [],
    industries: Array.isArray(p.industries) ? p.industries.map(String) : [],
    availability: typeof p.availability === "string" ? p.availability : "",
  };
}
