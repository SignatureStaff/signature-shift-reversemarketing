import { useApp } from "@/lib/app/context";
import {
  ROLE_FAMILIES,
  ROLE_FAMILY_LABELS,
  SETTING_LABELS,
  type NumericSettingKey,
  type Settings,
} from "@/lib/domain/types";
import { AdminOnly } from "./Shell";
import { Section, btn, input } from "./bits";

const NUMERIC: NumericSettingKey[] = [
  "top_ready",
  "pending_min_onboarding_pct",
  "min_gap_hours",
  "max_paid_hours",
  "max_span_hours",
  "break_after_hours",
  "break_minutes",
  "offer_hold_hours",
];

export function SettingsScreen() {
  return (
    <AdminOnly>
      <SettingsForm />
    </AdminOnly>
  );
}

function SettingsForm() {
  const { data, setSettings, resetSettings } = useApp();
  if (!data) return null;
  const s = data.settings;

  return (
    <div key={JSON.stringify(s)}>
      <h1 className="mt-4 text-3xl font-extrabold">Settings</h1>
      <Section title="Rules">
        <div className="grid gap-3">
          {NUMERIC.map((k) => (
            <label key={k} className="grid gap-1 text-sm">
              <span>{SETTING_LABELS[k]}</span>
              <input
                type="number"
                min={0}
                className={input}
                defaultValue={s[k]}
                onBlur={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 0) setSettings({ [k]: n } as Partial<Settings>);
                }}
              />
            </label>
          ))}
          <label className="grid gap-1 text-sm">
            <span>{SETTING_LABELS.split_across_venues}</span>
            <select
              className={input}
              value={s.split_across_venues}
              onChange={(e) => setSettings({ split_across_venues: e.target.value === "any" ? "any" : "same_region" })}
            >
              <option value="same_region">Only within the same region</option>
              <option value="any">Any venues</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>{SETTING_LABELS.exclude_name_pattern}</span>
            <input
              className={`${input} font-mono`}
              defaultValue={s.exclude_name_pattern}
              onBlur={(e) => setSettings({ exclude_name_pattern: e.target.value })}
            />
          </label>
        </div>
      </Section>

      <Section title="Role families">
        <p className="mb-2 text-sm text-muted-foreground">
          Boolean search: {"{location}"} is replaced with the shift's region. JobAdder keywords: comma-separated words that match a
          candidate's Ideal Position (or Current Position) to this family.
        </p>
        <div className="grid gap-4">
          {ROLE_FAMILIES.map((f) => (
            <fieldset key={f} className="grid gap-2 rounded-md border p-3 text-sm">
              <legend className="px-1 font-semibold">{ROLE_FAMILY_LABELS[f]}</legend>
              <label className="grid gap-1">
                <span>Boolean search template</span>
                <textarea
                  rows={2}
                  className="w-full rounded-md border border-input bg-background p-2 font-mono text-sm"
                  defaultValue={s.boolean_templates[f]}
                  onBlur={(e) => setSettings({ boolean_templates: { ...s.boolean_templates, [f]: e.target.value } })}
                />
              </label>
              <label className="grid gap-1">
                <span>JobAdder keywords</span>
                <textarea
                  rows={2}
                  className="w-full rounded-md border border-input bg-background p-2 font-mono text-sm"
                  defaultValue={s.role_keywords[f]}
                  aria-label={`JobAdder keywords for ${ROLE_FAMILY_LABELS[f]}`}
                  onBlur={(e) => setSettings({ role_keywords: { ...s.role_keywords, [f]: e.target.value } })}
                />
              </label>
            </fieldset>
          ))}
        </div>
        <label className="mt-4 flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={s.jobadder_include_inactive}
            onChange={(e) => setSettings({ jobadder_include_inactive: e.target.checked })}
          />
          {SETTING_LABELS.jobadder_include_inactive} (Do Not Contact is never imported)
        </label>
      </Section>

      <button type="button" className={`${btn} mt-6`} onClick={resetSettings}>
        Reset to defaults
      </button>
    </div>
  );
}
