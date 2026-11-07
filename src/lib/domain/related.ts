// Related roles: people who don't hold a shift's exact role but could be given it in the
// Signature Staff App. Used only for pending sign-ups ("Needs onboarding"), never for
// approved staff. Groupings agreed with Jack (Nov 2026); matched on role names.
import type { SettingRow } from "./settings-rows";

export interface Classification {
  id: string;
  name: string;
  group: string | null;
}

/** app_settings key holding the role list read from the Signature Staff App each sync. */
export const CLASSIFICATIONS_KEY = "classifications";

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

const LABOUR = [
  "labourer",
  "entry level labourer",
  "experienced labourer",
  "skilled labourer",
  "trade assistant",
  "warehouse labourer",
  "yard hand",
  "storeperson",
  "container unloader",
  "event crew",
  "general hand - exhibition",
  "landscaper",
];
const KITCHEN_SUPPORT = ["kitchen steward", "kitchen hand", "cook or catering assistant", "catering assistant"];
const FRONT_OF_HOUSE = ["f&b attendant", "event assistant", "f&b staff", "bar", "bar staff", "barista", "ushers"];

/** Shift role → roles whose holders could take it. Chefs only step down. */
const RELATED: { shift: string[]; also: string[] }[] = [
  { shift: ["labourer", "general hand - exhibition", "event crew"], also: LABOUR },
  { shift: ["housekeeper"], also: ["cleaners"] },
  { shift: ["kitchen steward", "kitchen hand"], also: KITCHEN_SUPPORT },
  { shift: ["commis chef"], also: ["chef de partie", "senior chef", "chef in charge"] },
  { shift: ["f&b attendant", "event assistant"], also: FRONT_OF_HOUSE },
];

/** Names of roles related to a shift role (not including the role itself). */
export function relatedRoleNames(shiftRole: string): string[] {
  const r = norm(shiftRole);
  const out = new Set<string>();
  for (const g of RELATED) if (g.shift.includes(r)) for (const a of g.also) if (a !== r) out.add(a);
  return [...out];
}

/** Ids of roles related to a shift (the shift's own classification excluded). */
export function relatedClassificationIds(shiftRole: string, shiftClassificationId: string, catalogue: Classification[]): Set<string> {
  const names = new Set(relatedRoleNames(shiftRole));
  return new Set(catalogue.filter((c) => c.id !== shiftClassificationId && names.has(norm(c.name))).map((c) => c.id));
}

/** "Labourer (Building & Construction)" */
export const classificationLabel = (c: Classification) => (c.group ? `${c.name} (${c.group})` : c.name);

export function parseClassifications(rows: SettingRow[]): Classification[] {
  try {
    const v = rows.find((r) => r.key === CLASSIFICATIONS_KEY)?.value;
    const list = v ? (JSON.parse(v) as unknown) : [];
    return Array.isArray(list)
      ? list.filter((c): c is Classification => !!c && typeof c.id === "string" && typeof c.name === "string")
      : [];
  } catch {
    return [];
  }
}
