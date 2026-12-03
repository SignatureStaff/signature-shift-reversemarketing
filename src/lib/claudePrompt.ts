// Builds the employer research prompt used by the "Find employers with Claude"
// and "Open in ChatGPT" buttons. The reply comes back as one fenced json block,
// read by parseResearchReply in outreachResearch.shared. Anonymised input only:
// first name plus profile details — never surname, contact details, referees or
// resume text. Do-not-contact notes stay internal and are not sent.
import type { ProfileData } from "./types";
import { dncForPrompt, type DncEntry } from "./outreachResearch.shared";

/** Longest encoded prompt URL we will turn into a clickable link. */
export const AI_URL_LIMIT = 6000;

export interface PromptInput {
  firstName: string;
  profile: Pick<ProfileData, "target_titles" | "skills" | "locations" | "industries">;
  dreamCompanies?: string[];
  doNotContact?: DncEntry[];
}

export const OUTPUT_STRUCTURE =
  '{"employers":[{"employer_name":"","employer_url":"","is_existing_client":false,"contact_first_name":"","contact_last_name":"","contact_role":"","contact_email":"","contact_source_url":"","contact_verified_current":true,"personalisation_note":"","personalisation_source_url":"","reason":""}],"excluded_dnc_count":0,"notes":[""]}';

function buildPrompt({
  firstName,
  profile,
  dreamCompanies = [],
  doNotContact = [],
  zRec,
}: PromptInput & { zRec: boolean }): string {
  const list = (v: string[], fallback: string) =>
    v.filter(Boolean).length ? v.filter(Boolean).join(", ") : fallback;
  const area = list(profile.locations, "Far North Queensland");
  const dream = dreamCompanies.filter(Boolean);
  const contactSources = zRec
    ? 'Use only contact details the employer has published (website, job ad, LinkedIn post) or that are in Z Rec. For a contact taken from Z Rec, put "Z Rec" in contact_source_url; otherwise give the page where the email is published.'
    : "Use only contact details the employer has published (website, job ad, LinkedIn post). Give the page where the email is published in contact_source_url.";
  const tasks = [
    `Find employers in ${area} that are advertising similar roles now, or that commonly hire them. For recruitment agencies, the agency is the employer.${dream.length ? ` Prioritise these if suitable: ${dream.join(", ")}.` : ""}`,
    `For each employer, find ONE decision-maker, in this order:
   a. the hiring manager for the role (Spa or Wellness Director, Fitness Manager, Studio Owner, or the specialist/interior recruiter at a crew agency)
   b. otherwise HR, People & Culture or Talent Acquisition
   c. otherwise the General Manager or owner
   Confirm they are current: a LinkedIn position or a post from the last 12 months.`,
    `${contactSources} Never guess or build email addresses. If the named person has no published email, give their name and role, put the employer's published careers or general email in contact_email, and say so in the notes.`,
    "Write a personalisation_note: one factual sentence the recruiter can open with (e.g. a recent hiring post, a new opening, something specific in their ad), with its source URL. Do not invent anything.",
  ];
  if (zRec) {
    tasks.push(
      'If the Z Rec Portal connector is available, check Signature Staff\'s existing clients. For matches, set is_existing_client to true and start the reason with "Existing client". Pull contacts with listClientUsers and getClientDetails, and skip test accounts. If the Z Rec email is the wrong department, use a better published contact.',
    );
  }
  const numbered = tasks.map((t, i) => `${i + 1}. ${t}`).join("\n");
  return `If you have the Exa search tool connected, use Exa first for finding employers, job ads, company details and decision-maker contacts (use category:people for LinkedIn profiles). Then use normal web search to fill gaps or check anything recent.

I'm a recruiter at Signature Staff, a Cairns recruitment agency. Find employers, and the decision-maker at each, to approach about a screened candidate.

Candidate: ${firstName || "the candidate"}
Target roles: ${list(profile.target_titles, "not specified")}
Key skills: ${list(profile.skills.slice(0, 8), "not specified")}
Preferred locations: ${area}
Industries: ${list(profile.industries, "any")}
DO NOT CONTACT (JSON list from screening): ${JSON.stringify(dncForPrompt(doNotContact))}

DO NOT CONTACT rules:
- Leave out every employer on the list, including its sister properties, parent brand and email domain.
- Never use a listed person as the contact, even if they have moved to another employer. Choose a different contact at that employer instead.
- If unsure whether an employer matches, leave it out.
- Report only the number of exclusions, never their names.

Tasks:
${numbered}

Output: reply with ONE fenced json block only, matching this structure exactly. Use "" for unknown text fields, and put exactly one email or "" in contact_email.
${OUTPUT_STRUCTURE}
In notes, add up to five short points to check before outreach (stale ads, contacts who may have moved on, work-rights or language requirements).`;
}

/** Claude version — includes the Z Rec Portal existing-client check. */
export function buildClaudePrompt(input: PromptInput): string {
  return buildPrompt({ ...input, zRec: true });
}

/** ChatGPT version — no Z Rec Portal step, ChatGPT has no such connection. */
export function buildChatGptPrompt(input: PromptInput): string {
  return buildPrompt({ ...input, zRec: false });
}

export function claudeUrl(prompt: string): string {
  return `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;
}

export function chatgptUrl(prompt: string): string {
  return `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
}
