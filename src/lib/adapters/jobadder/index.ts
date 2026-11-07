// JobAdder adapter (read-only). Off until approved.
// Live mode: OAuth 2.0 via id.jobadder.com, API at api.jobadder.com/v2.
// Secrets: JOBADDER_CLIENT_ID, JOBADDER_CLIENT_SECRET. The current refresh token
// lives in the locked jobadder_auth table; it rotates on every refresh, so the
// new one is saved straight back. Never writes to JobAdder.
import type { JobAdderMode } from "../../domain/types";
import { DEMO_JOBADDER } from "../../demo/seed";

export interface JobAdderCandidate {
  candidateId: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  postcode: string | null;
  suburb: string | null;
  roleInterests: string[];
}

export interface TokenStore {
  getRefreshToken(): Promise<string | null>;
  saveRefreshToken(token: string): Promise<void>;
}

export interface JobAdderAdapter {
  mode: "demo" | "live";
  listCandidates(): Promise<JobAdderCandidate[]>;
  refreshToken(): Promise<void>;
}

/** The only things the JobAdder adapter does. Both are reads (refreshing the sign-in token writes nothing to JobAdder). */
export const JOBADDER_READ_OPERATIONS = ["listCandidates", "refreshToken"] as const;

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

/** Lets through only the token refresh and GETs of candidates. Anything else throws before a request is sent. */
export function guardJobAdderFetch(fetcher: Fetcher): Fetcher {
  return (url, init) => {
    const method = (init?.method ?? "GET").toUpperCase();
    const okToken = method === "POST" && url === "https://id.jobadder.com/connect/token";
    const okRead = method === "GET" && url.startsWith("https://api.jobadder.com/v2/candidates");
    if (!okToken && !okRead) throw new Error(`Blocked: ${method} ${url.split("?")[0]} isn't a read. Shift Matcher never changes anything in JobAdder.`);
    return fetcher(url, init);
  };
}

/** "import" makes no API calls at all: leads come from an uploaded Candidates export (lib/jobadder/import.ts). */
export function getJobAdderAdapter(mode: JobAdderMode, tokens?: TokenStore, fetcher: Fetcher = fetch): JobAdderAdapter | null {
  if (mode === "off" || mode === "import") return null;
  if (mode === "demo") {
    return {
      mode: "demo",
      listCandidates: async () => structuredClone(DEMO_JOBADDER),
      refreshToken: async () => {},
    };
  }
  if (!tokens) throw new Error("JobAdder token store missing");
  return createLive(tokens, guardJobAdderFetch(fetcher));
}

function createLive(tokens: TokenStore, fetch: Fetcher): JobAdderAdapter {
  let accessToken: string | null = null;

  async function refresh() {
    const clientId = process.env["JOBADDER_CLIENT_ID"];
    const clientSecret = process.env["JOBADDER_CLIENT_SECRET"];
    const refreshToken = await tokens.getRefreshToken();
    if (!clientId || !clientSecret || !refreshToken) throw new Error("JobAdder connection isn't set up yet");
    const res = await fetch("https://id.jobadder.com/connect/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      }),
    });
    if (!res.ok) throw new Error(`JobAdder sign-in failed (${res.status})`);
    const body = (await res.json()) as { access_token: string; refresh_token: string };
    accessToken = body.access_token;
    await tokens.saveRefreshToken(body.refresh_token);
  }

  return {
    mode: "live",
    refreshToken: refresh,
    async listCandidates() {
      if (!accessToken) await refresh();
      const out: JobAdderCandidate[] = [];
      let url: string | null = "https://api.jobadder.com/v2/candidates?limit=100";
      while (url) {
        const res: Response = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` } });
        if (!res.ok) throw new Error(`JobAdder answered ${res.status}`);
        const body = (await res.json()) as {
          items: {
            candidateId: number;
            firstName: string;
            lastName: string;
            mobile?: string;
            phone?: string;
            address?: { postalCode?: string; city?: string };
            employment?: { ideal?: { position?: string } };
          }[];
          links?: { next?: string };
        };
        for (const c of body.items) {
          out.push({
            candidateId: String(c.candidateId),
            firstName: c.firstName,
            lastName: c.lastName,
            phone: c.mobile ?? c.phone ?? null,
            postcode: c.address?.postalCode ?? null,
            suburb: c.address?.city ?? null,
            roleInterests: c.employment?.ideal?.position ? [c.employment.ideal.position] : [],
          });
        }
        url = body.links?.next ?? null;
      }
      return out;
    },
  };
}
