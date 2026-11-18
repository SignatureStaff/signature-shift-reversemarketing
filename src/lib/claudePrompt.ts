// Builds the employer research prompt used by the "Find employers with Claude"
// and "Open in ChatGPT" buttons, and parses the employer list the recruiter
// pastes back. Anonymised input only: first name plus profile details — never
// surname, contact details, referees or resume text.
import type { ProfileData } from "./types";

/** Longest encoded prompt URL we will turn into a clickable link. */
export const AI_URL_LIMIT = 6000;

export interface PromptInput {
  firstName: string;
  profile: Pick<ProfileData, "target_titles" | "skills" | "locations" | "industries">;
  dreamCompanies?: string[];
  blockedCompanies?: string[];
}

function buildPrompt({ firstName, profile, dreamCompanies = [], blockedCompanies = [], includeExistingClients }: PromptInput & { includeExistingClients: boolean }): string {
  const list = (v: string[], fallback: string) => (v.filter(Boolean).length ? v.filter(Boolean).join(", ") : fallback);
  const area = list(profile.locations, "Far North Queensland");
  const steps = [
    `Search the web for employers in ${area} likely to hire for these roles — both businesses currently advertising similar roles and businesses that commonly hire this type of role.`,
  ];
  if (includeExistingClients) {
    steps.push('If the Z Rec Portal connector is available, also check Signature Staff\'s existing clients and mark any matches by starting the reason with "Existing client".');
  }
  steps.push(`Reply with a plain list, one employer per line, in exactly this format:
Employer name | website or job ad link | one-line reason
No other text in the list block.`);
  const numbered = steps.map((s, i) => `${i + 1}. ${s}`).join("\n");
  return `If you have the Exa search tool connected, use Exa first for finding employers, job ads and company details, then use normal web search to fill gaps or check anything recent. For every suggestion, include the source URL.

I'm a recruiter at Signature Staff, a Cairns recruitment agency. Help me find employers to approach about a screened candidate.

Candidate: ${firstName || "the candidate"}
Target roles: ${list(profile.target_titles, "not specified")}
Key skills: ${list(profile.skills.slice(0, 8), "not specified")}
Preferred locations: ${area}
Industries: ${list(profile.industries, "any")}
${dreamCompanies.length ? `\nDream companies to prioritise: ${dreamCompanies.join(", ")}` : ""}${blockedCompanies.length ? `\nDo not contact or suggest these companies (including trading-name/Pty Ltd variations): ${blockedCompanies.join(", ")}` : ""}

Please:
${numbered}`;
}

/** Claude version — includes the Z Rec Portal existing-client check. */
export function buildClaudePrompt(input: PromptInput): string {
  return buildPrompt({ ...input, includeExistingClients: true });
}

/** ChatGPT version — no Z Rec Portal step, ChatGPT has no such connection. */
export function buildChatGptPrompt(input: PromptInput): string {
  return buildPrompt({ ...input, includeExistingClients: false });
}

export function claudeUrl(prompt: string): string {
  return `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;
}

export function chatgptUrl(prompt: string): string {
  return `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
}

export interface PastedEmployer {
  name: string;
  link: string;
  reason: string;
}

/** Parse "Name | link | reason" lines. Blank lines skipped; link and reason optional. */
export function parseEmployerLines(text: string): PastedEmployer[] {
  const out: PastedEmployer[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim();
    if (!line || /^`{3}/.test(line)) continue;
    const [name = "", second = "", ...rest] = line.split("|").map((s) => s.trim());
    if (!name || /^employer name$/i.test(name)) continue;
    let link = second;
    let reason = rest.join(" | ");
    if (link && !/^(https?:\/\/|www\.)|\.[a-z]{2,}(\/|$)/i.test(link)) {
      reason = [link, reason].filter(Boolean).join(" | ");
      link = "";
    }
    if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;
    out.push({ name, link, reason });
  }
  return out;
}
