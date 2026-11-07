// Pure, unit-tested rules: employer fit scoring and the anonymised public payload.
import type { CandidateRow, ProfileData } from "./types";

export interface ScoredJob {
  title: string;
  company: string;
  location: string;
  created: string;
}

const DAY = 24 * 3_600_000;

function words(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9 ]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

/**
 * Fit score 0–100: target-title overlap (up to 50), location match (30),
 * ad recency (up to 20, decaying over 30 days). Reason names the top factors.
 */
export function scoreJob(job: ScoredJob, profile: ProfileData, now = Date.now()): { score: number; reason: string } {
  const titleWords = words(job.title);
  let titleScore = 0;
  let matchedTitle = "";
  for (const t of profile.target_titles) {
    const tw = words(t);
    if (tw.size === 0) continue;
    const hits = [...tw].filter((w) => titleWords.has(w)).length;
    const s = (hits / tw.size) * 50;
    if (s > titleScore) {
      titleScore = s;
      matchedTitle = t;
    }
  }

  const locWords = words(job.location);
  let locationScore = 0;
  let matchedLocation = "";
  for (const loc of profile.locations) {
    const lw = words(loc);
    if (lw.size === 0) continue;
    if ([...lw].some((w) => locWords.has(w))) {
      locationScore = 30;
      matchedLocation = loc;
      break;
    }
  }

  const age = Math.max(0, now - Date.parse(job.created));
  const recencyScore = Number.isFinite(age) ? Math.max(0, 20 * (1 - age / (30 * DAY))) : 0;

  const score = Math.round(titleScore + locationScore + recencyScore);
  const parts: string[] = [];
  if (matchedTitle) parts.push(`matches “${matchedTitle}”`);
  if (matchedLocation) parts.push(`in ${matchedLocation}`);
  if (recencyScore > 13) parts.push("advertised this week");
  return { score, reason: parts.join(" · ") || "possible fit" };
}

/** Group jobs by employer, keeping the best-scoring job per employer. */
export function groupByEmployer(
  jobs: ScoredJob[],
  profile: ProfileData,
  now = Date.now(),
): { company: string; job: ScoredJob; score: number; reason: string }[] {
  const best = new Map<string, { company: string; job: ScoredJob; score: number; reason: string }>();
  for (const job of jobs) {
    const key = job.company.trim().toLowerCase();
    if (!key) continue;
    const { score, reason } = scoreJob(job, profile, now);
    const prev = best.get(key);
    if (!prev || score > prev.score) best.set(key, { company: job.company.trim(), job, score, reason });
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

/** The intake checkbox is mandatory: no consent, no candidate. */
export function requireConsent(checked: boolean): void {
  if (!checked) {
    throw new Error("Confirm the candidate has been screened and has authorised Signature Staff to approach employers on their behalf.");
  }
}

/**
 * What the public profile page may show: first name and the anonymised
 * summary/details only. Surname, phone and email never leave the internal tables.
 */
export function buildPublicPayload(
  candidate: Pick<CandidateRow, "first_name">,
  profile: ProfileData,
  summary: string,
  headline: string,
): { first_name: string; headline: string; summary: string; details: ProfileData } {
  return {
    first_name: candidate.first_name.trim(),
    headline: headline.trim(),
    summary: summary.trim(),
    details: {
      skills: profile.skills,
      experience: profile.experience,
      target_titles: profile.target_titles,
      locations: profile.locations,
      industries: profile.industries,
      availability: profile.availability,
    },
  };
}
