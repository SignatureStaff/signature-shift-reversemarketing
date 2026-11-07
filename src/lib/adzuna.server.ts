// Adzuna job search (Australia). Server-only: the App ID and App Key live in
// backend secrets and never reach the browser.
import type { ScoredJob } from "./fit";

export interface AdzunaJob extends ScoredJob {
  id: string;
  url: string;
  description: string;
}

interface AdzunaResult {
  id?: string | number;
  title?: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  redirect_url?: string;
  created?: string;
  description?: string;
}

const TIMEOUT_MS = 45_000;

async function searchOnce(appId: string, appKey: string, what: string, where: string): Promise<AdzunaJob[]> {
  const params = new URLSearchParams({
    app_id: appId,
    app_key: appKey,
    results_per_page: "20",
    what,
    where,
  });
  const res = await fetch(`https://api.adzuna.com/v1/api/jobs/au/search/1?${params}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Adzuna answered with ${res.status}`);
  const data = (await res.json()) as { results?: AdzunaResult[] };
  return (data.results ?? [])
    .filter((r) => r.title && r.company?.display_name)
    .map((r) => ({
      id: String(r.id ?? ""),
      title: r.title ?? "",
      company: r.company?.display_name ?? "",
      location: r.location?.display_name ?? "",
      url: r.redirect_url ?? "",
      created: r.created ?? "",
      description: (r.description ?? "").slice(0, 500),
    }));
}

/** Search advertised Australian roles for the candidate's titles and locations. */
export async function searchAdzuna(titles: string[], locations: string[]): Promise<AdzunaJob[]> {
  const appId = process.env["ADZUNA_APP_ID"];
  const appKey = process.env["ADZUNA_APP_KEY"];
  if (!appId || !appKey) {
    throw new Error("Adzuna isn't connected yet — an admin needs to add the Adzuna keys in the project secrets.");
  }
  const useTitles = titles.filter(Boolean).slice(0, 3);
  const useLocations = (locations.length ? locations : ["Queensland"]).filter(Boolean).slice(0, 2);
  if (!useTitles.length) throw new Error("Add at least one target job title before searching.");

  const seen = new Set<string>();
  const out: AdzunaJob[] = [];
  for (const what of useTitles) {
    for (const where of useLocations) {
      try {
        for (const job of await searchOnce(appId, appKey, what, where)) {
          const key = job.id || `${job.title}|${job.company}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push(job);
        }
      } catch {
        // One failing title/location pair shouldn't lose the rest.
      }
    }
  }
  if (!out.length) throw new Error("Adzuna didn't return any roles for those titles and locations. Try broader titles, or add an employer manually.");
  return out;
}
