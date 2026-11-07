// Stream 3: copy text for Recruit Assist / JobAdder. Copy only — no API calls.
import type { RoleFamily, Settings } from "./types";
import { HOUR, fmtHours, formatWhen } from "./time";
import { scrub } from "./roles";

const FAMILY_RULES: [RoleFamily, RegExp][] = [
  ["exhibitions", /exhib/i],
  ["chef", /chef|sous|commis/i],
  ["cook", /\bcook/i],
  ["steward", /steward|kitchen hand|dishwash/i],
  ["fnb", /f&b|food and beverage|\bbar|wait|runner|barista/i],
  ["housekeeping", /housekeep|room attendant|cleaner|cleaning/i],
  ["labour", /labour|laborer/i],
];

export function roleFamily(role: string): RoleFamily | null {
  for (const [fam, rx] of FAMILY_RULES) if (rx.test(role)) return fam;
  return null;
}

export const LOCATION_CLAUSE: Record<string, string> = {
  Cairns: '(Cairns OR "Far North")',
  "Port Douglas": '("Port Douglas" OR Mossman OR Cairns)',
  Tablelands: "(Atherton OR Mareeba OR Tablelands)",
  "Cassowary Coast": '(Innisfail OR Tully OR "Mission Beach")',
  Cooktown: '(Cooktown OR "Cape York")',
  Townsville: '(Townsville OR "Magnetic Island")',
};

export function locationClause(region: string): string {
  return LOCATION_CLAUSE[region] ?? '(Cairns OR "Far North")';
}

/** Boolean search string for the role family, with the location swapped for the shift's region. */
export function booleanSearch(role: string, region: string, settings: Pick<Settings, "boolean_templates">): string {
  const fam = roleFamily(role);
  const template = fam ? settings.boolean_templates[fam] : `("${role.replace(/"/g, "")}") AND {location}`;
  const loc = locationClause(region);
  const out = template.includes("{location}") ? template.replace(/\{location\}/g, loc) : `${template} AND ${loc}`;
  return scrub(out);
}

/** Job brief for Recruit Assist. Pay is left blank for a person to fill in. */
export function jobBrief(
  shift: { role: string; site_name: string; region: string; start: number; end: number; short: number },
  settings: Pick<Settings, "break_after_hours" | "break_minutes">,
): string {
  const len = (shift.end - shift.start) / HOUR;
  const brk = len > settings.break_after_hours ? `, includes a ${settings.break_minutes}-min unpaid break` : "";
  const where = shift.region === "Location unknown" ? shift.site_name : `${shift.site_name}, ${shift.region}`;
  return scrub(
    [
      `${shift.role} – ${where}`,
      `${formatWhen(shift.start, shift.end)} (${fmtHours(len)}h${brk})`,
      `Short ${shift.short}. Casual via Signature Staff.`,
      "Pay: ___",
    ].join("\n"),
  );
}
