const LICENSED =
  /\b(bar|bartender|waiter|waitress|food and beverage|f&b|runner|gaming|bottle|banquet|function|sommelier)\b/i;
const LABOUR =
  /\b(labour|labourer|laborer|trade|trades|tradesperson|carpenter|electrician|plumber|forklift|traffic|construction|warehouse|scaffold\w*|concret\w*)\b/i;

/** Chef classifications (from Fill-rate rescue): chef, sous, commis, cook — not "cook or …". */
const CHEF = /chef|sous|commis|\bcook\b(?! or)/i;
export const isChefRole = (role: string) => CHEF.test(role);

export const isLicensedRole = (role: string) => LICENSED.test(role);
export const isLabourRole = (role: string) => LABOUR.test(role);
export const isConventionCentre = (clientName: string) => /convention centre/i.test(clientName);

/** The Convention Centre document check applies to every Convention Centre site except Operations. */
export const needsConventionCentreCheck = (clientName: string, siteName: string | null | undefined) =>
  isConventionCentre(clientName) && !/\boperations\b/i.test(siteName ?? "");

export const CCC_STEP = "Convention Centre document check (every document current and on file)";
export const APPROVAL_STEP = "Approval by Signature Staff";
export const SIGNUP_STEP = "Sign up in the Signature Staff App";

const REGION_WORDS = new Set(["the", "cairns", "townsville", "port"]);

/** "Sheraton Grand Mirage" → "Sheraton"; "Oaks Port Douglas Resort" → "Oaks". */
export function shortVenue(name: string): string {
  const w = name.trim().split(/\s+/);
  if (w.length > 1 && REGION_WORDS.has((w[0] ?? "").toLowerCase())) return `${w[0]} ${w[1]}`;
  return w[0] ?? name;
}

/** The source system is only ever named "the Signature Staff App". */
export function scrub(s: string): string {
  // Web links are left exactly as written: the Android app's store link contains the old name
  // in its package id, and changing it would break the link.
  return s.replace(/https?:\/\/\S+|zrec/gi, (m) => (/^https?:/i.test(m) ? m : "the Signature Staff App"));
}
