// app_settings rows (key, value) ⇄ Settings. parseSettings / parseModes read them.
import { ROLE_FAMILIES, type JobAdderMode, type Settings, type SourceMode } from "./types";

export type SettingRow = { key: string; value: string };

/** Every Settings field as rows, matching the keys parseSettings reads. */
export function settingsToRows(s: Settings): SettingRow[] {
  const rows: SettingRow[] = [
    { key: "min_gap_hours", value: String(s.min_gap_hours) },
    { key: "max_paid_hours", value: String(s.max_paid_hours) },
    { key: "max_span_hours", value: String(s.max_span_hours) },
    { key: "break_after_hours", value: String(s.break_after_hours) },
    { key: "break_minutes", value: String(s.break_minutes) },
    { key: "split_across_venues", value: s.split_across_venues },
    { key: "offer_hold_hours", value: String(s.offer_hold_hours) },
    { key: "top_ready", value: String(s.top_ready) },
    { key: "pending_min_onboarding_pct", value: String(s.pending_min_onboarding_pct) },
    { key: "exclude_name_pattern", value: s.exclude_name_pattern },
    { key: "jobadder_include_inactive", value: s.jobadder_include_inactive ? "true" : "false" },
  ];
  for (const f of ROLE_FAMILIES) {
    rows.push({ key: `boolean_${f}`, value: s.boolean_templates[f] });
    rows.push({ key: `keywords_${f}`, value: s.role_keywords[f] });
  }
  return rows;
}

/** Only the rows a patch changes. */
export function changedRows(before: Settings, after: Settings): SettingRow[] {
  const prev = new Map(settingsToRows(before).map((r) => [r.key, r.value]));
  return settingsToRows(after).filter((r) => prev.get(r.key) !== r.value);
}

export const modeRows = (modes: { signature?: SourceMode; jobadder?: JobAdderMode }): SettingRow[] => [
  ...(modes.signature ? [{ key: "mode_signature", value: modes.signature }] : []),
  ...(modes.jobadder ? [{ key: "mode_jobadder", value: modes.jobadder }] : []),
];

/** Demo check: job ids treated as filled in the Signature Staff App (demo mode only). */
export function parseDemoFilled(rows: SettingRow[]): string[] {
  try {
    const v = JSON.parse(rows.find((r) => r.key === "demo_filled")?.value ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
