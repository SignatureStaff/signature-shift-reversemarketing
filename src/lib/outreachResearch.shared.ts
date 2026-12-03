// Employer research results: do-not-contact (DNC) matching, Claude's JSON reply,
// contact validation and greeting rules. Pure functions, safe on client and server,
// so the same checks run when results are pasted, when they are saved and again
// just before a draft is written.
import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Do-not-contact entries                                              */
/* ------------------------------------------------------------------ */

export type DncType = "employer" | "person";

export interface DncEntry {
  type: DncType;
  name: string;
  aliases: string[];
  email: string;
  domain: string;
  note: string;
}

/** One email address, nothing else (no lists, names or angle brackets). */
export const SINGLE_EMAIL =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}$/i;

export function isSingleEmail(value: string): boolean {
  return SINGLE_EMAIL.test(value.trim());
}

/** "https://www.Example.com/jobs" or "www.example.com" → "example.com". */
export function cleanDomain(value: string): string {
  const v = value.trim().toLowerCase();
  if (!v) return "";
  const host = v.includes("@") ? (v.split("@").pop() ?? "") : hostOf(v);
  return host.replace(/^www\./, "").replace(/\.$/, "");
}

export const dncEntrySchema = z.object({
  type: z.enum(["employer", "person"]),
  name: z.string().trim().min(1, "Enter a name.").max(200),
  aliases: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  email: z
    .string()
    .trim()
    .max(320)
    .default("")
    .refine((v) => !v || isSingleEmail(v), "Enter one valid email address."),
  domain: z
    .string()
    .trim()
    .max(253)
    .default("")
    .transform(cleanDomain)
    .refine(
      (v) => !v || /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(v),
      "Enter a domain like example.com.",
    ),
  note: z.string().trim().max(500).default(""),
});

/** The candidate's own "employers we must not contact" registration answers. */
export function registrationDncEntries(companies: string[]): DncEntry[] {
  return companies.map((name) => ({
    type: "employer",
    name,
    aliases: [],
    email: "",
    domain: "",
    note: "From the candidate's registration",
  }));
}

/** What goes into the prompt: notes stay internal. */
export function dncForPrompt(entries: DncEntry[]): Omit<DncEntry, "note">[] {
  return entries.map(({ type, name, aliases, email, domain }) => ({
    type,
    name,
    aliases,
    email,
    domain,
  }));
}

/** Short fingerprint of the list, so the server can tell if it changed after a preview. */
export function dncSignature(entries: DncEntry[]): string {
  const text = JSON.stringify(
    dncForPrompt(entries)
      .map((e) => [e.type, e.name, [...e.aliases].sort(), e.email, e.domain])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  );
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${entries.length}-${hash.toString(36)}`;
}

/* ------------------------------------------------------------------ */
/* Normalising names, hosts and emails                                 */
/* ------------------------------------------------------------------ */

const EMPLOYER_STOP_WORDS = new Set([
  "the",
  "hotel",
  "hotels",
  "resort",
  "resorts",
  "spa",
  "spas",
  "group",
  "pty",
  "ltd",
  "limited",
  "proprietary",
  "inc",
  "incorporated",
  "sl",
]);

function words(value: string): string[] {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/** Lowercase, no accents or punctuation, without hotel/resort/spa/the/group/Pty Ltd/S.L. */
export function normaliseEmployerName(value: string): string {
  return words(value)
    .filter((w) => !EMPLOYER_STOP_WORDS.has(w))
    .join(" ");
}

export function normalisePersonName(value: string): string {
  return words(value).join(" ");
}

function containsPhrase(haystack: string, needle: string): boolean {
  return Boolean(haystack && needle) && ` ${haystack} `.includes(` ${needle} `);
}

export function hostOf(url: string): string {
  const v = url.trim();
  if (!v) return "";
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`).hostname
      .toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function emailDomain(email: string): string {
  const at = email.trim().lastIndexOf("@");
  return at > 0
    ? email
        .trim()
        .slice(at + 1)
        .toLowerCase()
    : "";
}

const SECOND_LEVEL = /\.(com|net|org|edu|gov|asn|id|co|ac|or|ne|go)\.[a-z]{2}$/;

/** The registrable part of a host: "careers.accor.com" → "accor.com", "x.com.au" stays. */
export function baseDomain(host: string): string {
  const labels = host.split(".").filter(Boolean);
  return labels.slice(SECOND_LEVEL.test(host) ? -3 : -2).join(".");
}

function sameDomain(host: string, domain: string): boolean {
  if (!host || !domain) return false;
  return host === domain || host.endsWith(`.${domain}`) || baseDomain(host) === baseDomain(domain);
}

const FREE_MAIL = new Set([
  "gmail.com",
  "googlemail.com",
  "hotmail.com",
  "hotmail.co.uk",
  "outlook.com",
  "live.com",
  "live.com.au",
  "msn.com",
  "yahoo.com",
  "yahoo.com.au",
  "yahoo.co.uk",
  "ymail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "bigpond.com",
  "bigpond.net.au",
  "bigpond.com.au",
  "optusnet.com.au",
  "iinet.net.au",
  "tpg.com.au",
  "protonmail.com",
  "proton.me",
  "gmx.com",
  "gmx.net",
  "mail.com",
  "zoho.com",
  "yandex.com",
]);

export function isFreeMail(email: string): boolean {
  return FREE_MAIL.has(emailDomain(email));
}

/** Sites whose links say nothing about the employer's own email domain. */
const LISTING_SITES = [
  "seek.com.au",
  "linkedin.com",
  "indeed.com",
  "indeed.com.au",
  "glassdoor.com",
  "jora.com",
  "facebook.com",
  "instagram.com",
  "hospitalityjobs.com.au",
  "hotelcareer.com",
  "caterer.com",
  "spa-jobs.com",
  "google.com",
];

function isListingSite(host: string): boolean {
  return LISTING_SITES.some((site) => sameDomain(host, site));
}

/* ------------------------------------------------------------------ */
/* Matching against the do-not-contact list                            */
/* ------------------------------------------------------------------ */

function entryNames(entry: DncEntry): string[] {
  return [entry.name, ...entry.aliases].filter((n) => n.trim());
}

function entryDomains(entry: DncEntry): string[] {
  const out = [cleanDomain(entry.domain)];
  if (entry.email && !isFreeMail(entry.email)) out.push(emailDomain(entry.email));
  return out.filter((d) => d && !FREE_MAIL.has(d));
}

export interface EmployerFacts {
  employer_name: string;
  employer_url?: string;
  contact_email?: string;
}

/** The employer entry that blocks this employer, if any. */
export function employerDncMatch(row: EmployerFacts, entries: DncEntry[]): DncEntry | undefined {
  const name = normaliseEmployerName(row.employer_name);
  const site = hostOf(row.employer_url ?? "");
  const email = (row.contact_email ?? "").trim().toLowerCase();
  const mailDomain = isSingleEmail(email) ? emailDomain(email) : "";
  return entries.find((entry) => {
    if (entry.type !== "employer") return false;
    const nameHit = entryNames(entry).some((n) => {
      const target = normaliseEmployerName(n);
      return (
        Boolean(target && name) &&
        (name === target || containsPhrase(name, target) || containsPhrase(target, name))
      );
    });
    if (nameHit) return true;
    const domains = entryDomains(entry);
    if (domains.some((d) => sameDomain(site, d) || sameDomain(mailDomain, d))) return true;
    return Boolean(entry.email && email && entry.email.trim().toLowerCase() === email);
  });
}

export interface ContactFacts {
  first_name: string;
  last_name: string;
  email: string;
}

/** The person entry that matches this contact, if any. */
export function personDncMatch(contact: ContactFacts, entries: DncEntry[]): DncEntry | undefined {
  const first = normalisePersonName(contact.first_name);
  const full = normalisePersonName(`${contact.first_name} ${contact.last_name}`);
  const tokens = new Set(full.split(" ").filter(Boolean));
  const email = contact.email.trim().toLowerCase();
  return entries.find((entry) => {
    if (entry.type !== "person") return false;
    if (entry.email && email && entry.email.trim().toLowerCase() === email) return true;
    if (!full) return false;
    return entryNames(entry).some((n) => {
      const target = normalisePersonName(n);
      if (!target) return false;
      if (target === full) return true;
      const parts = target.split(" ");
      // Middle names or a different order still match: every listed name part is present.
      if (parts.length > 1 && parts.every((p) => tokens.has(p))) return true;
      // Only a first name given: treat a matching first name as the listed person (safer).
      return !normalisePersonName(contact.last_name) && first === parts[0];
    });
  });
}

/** True when free text names any listed employer or person. */
export function mentionsDnc(text: string, entries: DncEntry[]): boolean {
  if (!text.trim()) return false;
  const asEmployer = normaliseEmployerName(text);
  const asPerson = normalisePersonName(text);
  const lower = text.toLowerCase();
  return entries.some((entry) => {
    if (entry.email && lower.includes(entry.email.trim().toLowerCase())) return true;
    return entryNames(entry).some((n) =>
      entry.type === "employer"
        ? containsPhrase(asEmployer, normaliseEmployerName(n))
        : containsPhrase(asPerson, normalisePersonName(n)),
    );
  });
}

/* ------------------------------------------------------------------ */
/* Claude's reply                                                      */
/* ------------------------------------------------------------------ */

const text = z
  .preprocess(
    (v) => (v === null || v === undefined ? "" : v),
    z.string({ invalid_type_error: "must be text" }).max(2000),
  )
  .transform((s) => s.trim());
// A list of emails is kept (joined) so the row-level check can reject it and mark "needs contact".
const emailText = z
  .preprocess(
    (v) => (v === null || v === undefined ? "" : Array.isArray(v) ? v.map(String).join(", ") : v),
    z.string({ invalid_type_error: "must be text" }).max(1000),
  )
  .transform((s) => s.trim());
const flag = z.preprocess(
  (v) => (v === null || v === undefined ? false : v),
  z.boolean({ invalid_type_error: "must be true or false" }),
);

export const replyEmployerSchema = z.object({
  employer_name: z
    .string({ required_error: "is missing", invalid_type_error: "must be text" })
    .trim()
    .min(1, "is empty")
    .max(200),
  employer_url: text,
  is_existing_client: flag,
  contact_first_name: text,
  contact_last_name: text,
  contact_role: text,
  contact_email: emailText,
  contact_source_url: text,
  contact_verified_current: flag,
  personalisation_note: text,
  personalisation_source_url: text,
  reason: text,
});

export const replySchema = z.object({
  employers: z
    .array(replyEmployerSchema, {
      required_error: "is missing",
      invalid_type_error: "must be a list",
    })
    .max(50, "has more than 50 employers"),
  excluded_dnc_count: z.preprocess(
    (v) => (v === null || v === undefined ? 0 : v),
    z.number({ invalid_type_error: "must be a number" }).int().min(0),
  ),
  notes: z.preprocess(
    (v) => (v === null || v === undefined ? [] : v),
    z.array(z.string({ invalid_type_error: "must be text" }).max(500)),
  ),
});

export type ReplyEmployer = z.infer<typeof replyEmployerSchema>;
export type ResearchReply = z.infer<typeof replySchema>;

export type ParseResult = { ok: true; reply: ResearchReply } | { ok: false; error: string };

function jsonCandidate(raw: string): string | null {
  const blocks = [...raw.matchAll(/```[ \t]*([a-zA-Z]*)[ \t]*\r?\n?([\s\S]*?)```/g)];
  const json = blocks.filter(
    (b) => /^json$/i.test(b[1] ?? "") || (b[2] ?? "").trim().startsWith("{"),
  );
  if (json.length) return (json[0]?.[2] ?? "").trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  return start >= 0 && end > start ? raw.slice(start, end + 1) : null;
}

/** Read the fenced json block from Claude's reply and check it against the structure. */
export function parseResearchReply(raw: string): ParseResult {
  if (!raw.trim()) return { ok: false, error: "The reply is empty." };
  const candidate = jsonCandidate(raw);
  if (!candidate) return { ok: false, error: "No JSON block was found in the reply." };
  let value: unknown;
  try {
    value = JSON.parse(candidate);
  } catch (e) {
    return {
      ok: false,
      error: `The JSON couldn't be read (${e instanceof Error ? e.message : "syntax error"}).`,
    };
  }
  const result = replySchema.safeParse(value);
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.length ? i.path.join(".") : "reply"} ${i.message}`);
    return {
      ok: false,
      error: `The JSON doesn't match the required structure: ${issues.join("; ")}.`,
    };
  }
  return { ok: true, reply: result.data };
}

/** The message the recruiter pastes back into the same Claude chat for the one retry. */
export function retryMessage(error: string): string {
  return `Your reply couldn't be used: ${error}
Please reply again with ONE fenced json block only, matching this structure exactly. Use "" for unknown text fields, and put exactly one email or "" in contact_email.
{"employers":[{"employer_name":"","employer_url":"","is_existing_client":false,"contact_first_name":"","contact_last_name":"","contact_role":"","contact_email":"","contact_source_url":"","contact_verified_current":true,"personalisation_note":"","personalisation_source_url":"","reason":""}],"excluded_dnc_count":0,"notes":[""]}`;
}

/* ------------------------------------------------------------------ */
/* Screening rows                                                      */
/* ------------------------------------------------------------------ */

export interface ResearchContact {
  first_name: string;
  last_name: string;
  role: string;
  email: string;
  source_url: string;
  verified_current: boolean;
}

export interface ScreenedEmployer {
  employer_name: string;
  employer_url: string;
  is_existing_client: boolean;
  reason: string;
  contact: ResearchContact;
  personalisation_note: string;
  personalisation_source_url: string;
  needs_contact: boolean;
  /** Points for the recruiter to check. Never contains a do-not-contact name. */
  flags: string[];
}

export interface ScreenResult {
  rows: ScreenedEmployer[];
  /** Employers dropped by the app's own check (Claude should already have left them out). */
  employersExcluded: number;
  /** Contacts cleared because the person is on the list. */
  contactsExcluded: number;
  /** Claude's own count of exclusions. */
  claudeExcluded: number;
  notes: string[];
}

export const EMPTY_CONTACT: ResearchContact = {
  first_name: "",
  last_name: "",
  role: "",
  email: "",
  source_url: "",
  verified_current: false,
};

export function httpUrl(value: string): string {
  const v = value.trim();
  if (!v) return "";
  const withScheme = /^www\./i.test(v) ? `https://${v}` : v;
  try {
    const u = new URL(withScheme);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 1000) : "";
  } catch {
    return "";
  }
}

export const ZREC_SOURCE = "Z Rec Portal";

/** A contact's source: a web link, or Z Rec for contacts held there. Anything else is no source. */
export function contactSource(value: string): string {
  if (/^\s*z\s*-?\s*rec\b/i.test(value)) return ZREC_SOURCE;
  return httpUrl(value);
}

export const FLAG = {
  personRemoved: "Contact removed (do-not-contact list), so find a different contact",
  mentionRemoved: "Some text was removed because it named a do-not-contact entry",
  badEmail: "Claude gave more than one email, or an invalid one, so it was removed",
  noSource: "Claude gave an email with no source link, so it was removed",
  freeMail: "Free-mail address: check it really is the employer's",
  domainMismatch: "Email domain doesn't match the employer's website: check it",
  notCurrent: "Contact not confirmed as current",
  noPersonalisationSource: "Personalisation dropped: it had no source link",
} as const;

/** Review flags for a contact email that passed the hard checks. */
export function emailReviewFlags(email: string, employerUrl: string, source = ""): string[] {
  if (!email) return [];
  if (isFreeMail(email)) return [FLAG.freeMail];
  // Z Rec holds the client's own users, often on a parent-company domain.
  if (source === ZREC_SOURCE) return [];
  const site = hostOf(employerUrl);
  if (site && !isListingSite(site) && baseDomain(site) !== baseDomain(emailDomain(email)))
    return [FLAG.domainMismatch];
  return [];
}

/**
 * Validates and filters one parsed reply against the do-not-contact list.
 * Employer matches are dropped; person matches lose their contact and are marked
 * "needs contact". Emails must be single, valid and sourced.
 */
export function screenReply(reply: ResearchReply, entries: DncEntry[]): ScreenResult {
  const rows: ScreenedEmployer[] = [];
  let employersExcluded = 0;
  let contactsExcluded = 0;
  for (const raw of reply.employers) {
    if (employerDncMatch(raw, entries)) {
      employersExcluded += 1;
      continue;
    }
    const flags: string[] = [];
    let contact: ResearchContact = {
      first_name: raw.contact_first_name,
      last_name: raw.contact_last_name,
      role: raw.contact_role,
      email: raw.contact_email,
      source_url: contactSource(raw.contact_source_url),
      verified_current: raw.contact_verified_current,
    };
    if (personDncMatch(contact, entries)) {
      contactsExcluded += 1;
      contact = { ...EMPTY_CONTACT };
      flags.push(FLAG.personRemoved);
    }
    if (contact.email && !isSingleEmail(contact.email)) {
      contact = { ...contact, email: "" };
      flags.push(FLAG.badEmail);
    } else if (contact.email && !contact.source_url) {
      contact = { ...contact, email: "" };
      flags.push(FLAG.noSource);
    }
    contact.email = contact.email.toLowerCase();
    let reason = raw.reason;
    let note = raw.personalisation_note;
    let noteSource = httpUrl(raw.personalisation_source_url);
    if (
      mentionsDnc(reason, entries) ||
      mentionsDnc(note, entries) ||
      mentionsDnc(contact.role, entries)
    ) {
      if (mentionsDnc(reason, entries)) reason = "";
      if (mentionsDnc(note, entries)) {
        note = "";
        noteSource = "";
      }
      if (mentionsDnc(contact.role, entries)) contact.role = "";
      flags.push(FLAG.mentionRemoved);
    }
    if (note && !noteSource) {
      note = "";
      flags.push(FLAG.noPersonalisationSource);
    }
    flags.push(...emailReviewFlags(contact.email, raw.employer_url, contact.source_url));
    if ((contact.first_name || contact.last_name) && !contact.verified_current)
      flags.push(FLAG.notCurrent);
    rows.push({
      employer_name: raw.employer_name.slice(0, 200),
      employer_url: httpUrl(raw.employer_url),
      is_existing_client: raw.is_existing_client || /^existing client/i.test(reason),
      reason: reason.slice(0, 500),
      contact,
      personalisation_note: note.slice(0, 500),
      personalisation_source_url: noteSource,
      needs_contact: !contact.email,
      flags,
    });
  }
  const notes = reply.notes
    .map((n) => n.trim())
    .filter((n) => n && !mentionsDnc(n, entries))
    .slice(0, 5);
  return {
    rows,
    employersExcluded,
    contactsExcluded,
    claudeExcluded: reply.excluded_dnc_count,
    notes,
  };
}

/** Re-check a saved contact against the list (used on load and right before drafting). */
export function contactSafety(
  employer: EmployerFacts,
  contact: ContactFacts,
  entries: DncEntry[],
): { employerBlocked: DncEntry | undefined; personBlocked: boolean } {
  return {
    employerBlocked: employerDncMatch(employer, entries),
    personBlocked: Boolean(personDncMatch(contact, entries)),
  };
}

export interface SavedContactFacts {
  employer_url: string | null;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
}

export interface MatchOutreachState {
  /** The employer entry that blocks this employer, if any. */
  employerBlocked: DncEntry | undefined;
  /** The saved contact is a listed person, so it must not be shown or used. */
  personBlocked: boolean;
  /** No usable contact email (none saved, or the saved contact is a listed person). */
  needsContact: boolean;
}

/**
 * One rule for a match's outreach state, shared by the candidate page, the
 * "Needs contact" heading count and the Clear Needs contact action.
 */
export function matchOutreachState(
  employer: { name: string; ad_url: string | null } | null,
  contact: SavedContactFacts | null,
  entries: DncEntry[],
): MatchOutreachState {
  const { employerBlocked, personBlocked } = contactSafety(
    {
      employer_name: employer?.name ?? "",
      employer_url: contact?.employer_url ?? employer?.ad_url ?? "",
      contact_email: contact?.email ?? "",
    },
    {
      first_name: contact?.first_name ?? "",
      last_name: contact?.last_name ?? "",
      email: contact?.email ?? "",
    },
    entries,
  );
  return { employerBlocked, personBlocked, needsContact: !contact?.email || personBlocked };
}

/** Counted under "Needs contact (N)" and removed by Clear Needs contact. Blocked employers stay. */
export function isClearableNeedsContact(state: MatchOutreachState): boolean {
  return state.needsContact && !state.employerBlocked;
}

/* ------------------------------------------------------------------ */
/* Drafts                                                              */
/* ------------------------------------------------------------------ */

/** Free text without emails, links or phone numbers (older rows kept contacts in the notes). */
export function plainText(value: string): string {
  return value
    .replace(/[^\s|;,<>()]+@[^\s|;,<>()]+/g, "")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "")
    .replace(/\+?\(?\d[\d\s()-]{7,}\d/g, "")
    .split("|")
    .map((part) =>
      part
        .replace(/\s*([,;])(?:\s*[,;])+/g, "$1")
        .replace(/^[\s,;:]+|[\s,;:]+$/g, "")
        .replace(/\s{2,}/g, " "),
    )
    .filter(Boolean)
    .join(" | ");
}

/** "Jenna Wray · Client Admin · jenna.wray@accor.com" for display. */
export function contactLine(c: {
  first_name?: string | null;
  last_name?: string | null;
  role?: string | null;
  email?: string | null;
}): string {
  const name = [c.first_name, c.last_name].filter(Boolean).join(" ");
  return [name, c.role, c.email].filter(Boolean).join(" · ");
}

export function greetingLine(firstName: string, employerName: string): string {
  const first = firstName.trim().split(/\s+/)[0] ?? "";
  return first ? `Hi ${first},` : `Hello ${employerName.trim()} team,`;
}

/** Replace whatever greeting the writer used with the required one. */
export function withGreeting(body: string, greeting: string): string {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  while (lines.length && !lines[0]!.trim()) lines.shift();
  if (
    lines.length &&
    /^(hi|hello|hey|dear|good (morning|afternoon|day)|g'day|greetings)\b[^\n]{0,80}[,!:]?\s*$/i.test(
      lines[0]!.trim(),
    )
  )
    lines.shift();
  while (lines.length && !lines[0]!.trim()) lines.shift();
  return `${greeting}\n\n${lines.join("\n")}`;
}
