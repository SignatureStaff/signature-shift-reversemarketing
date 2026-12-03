import { useState } from "react";
import { addDoNotContact, removeDoNotContact } from "@/lib/doNotContact.functions";
import type { DncType } from "@/lib/outreachResearch.shared";
import { btn, input, Chip, Empty, Section } from "./bits";

export interface DncManualRow {
  id: string;
  type: DncType;
  name: string;
  aliases: string[];
  email: string | null;
  domain: string | null;
  note: string | null;
  created_by_name: string | null;
}

const BLANK = {
  type: "employer" as DncType,
  name: "",
  aliases: "",
  email: "",
  domain: "",
  note: "",
};

/** The candidate's do-not-contact list: their registration answers plus recruiter entries. */
export function DoNotContactSection({
  candidateId,
  manual,
  registration,
  pendingMigration,
  act,
  busy,
}: {
  candidateId: string;
  manual: DncManualRow[];
  registration: string[];
  pendingMigration: boolean;
  act: (key: string, fn: () => Promise<unknown>, ok?: string) => Promise<void>;
  busy: string | null;
}) {
  const [form, setForm] = useState(BLANK);
  const total = manual.length + registration.length;
  return (
    <Section title="Do not contact" count={total} id="do-not-contact">
      <p className="text-sm text-muted-foreground">
        Employers and people that must never be approached for this candidate. Employer entries also
        block sister properties, the parent brand and their email domain. Person entries block only
        that person, and the employer can still be approached through someone else. The list goes
        into the research prompt, and the app checks every result and draft against it.
      </p>
      {pendingMigration && (
        <p
          role="status"
          className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
        >
          Recruiter entries need a database update that hasn't been applied yet. Ask Lovable to
          apply pending database migrations. Until then, only the candidate's own registration list
          is used.
        </p>
      )}
      {total === 0 ? (
        <div className="mt-3">
          <Empty>Nothing on the list yet.</Empty>
        </div>
      ) : (
        <ul className="mt-3 grid gap-2">
          {registration.map((name, i) => (
            <li
              key={`reg-${i}`}
              className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm"
            >
              <Chip tone="warn">Employer</Chip>
              <strong>{name}</strong>
              <span className="text-muted-foreground">From the candidate's registration</span>
            </li>
          ))}
          {manual.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-3 text-sm"
            >
              <div className="grid gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Chip tone="warn">{row.type === "employer" ? "Employer" : "Person"}</Chip>
                  <strong>{row.name}</strong>
                </div>
                {(row.aliases.length > 0 || row.email || row.domain) && (
                  <span className="text-muted-foreground">
                    {[
                      row.aliases.length ? `Also: ${row.aliases.join(", ")}` : "",
                      row.email ?? "",
                      row.domain ?? "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
                {row.note && <span className="text-muted-foreground">{row.note}</span>}
                {row.created_by_name && (
                  <span className="text-xs text-muted-foreground">
                    Added by {row.created_by_name}
                  </span>
                )}
              </div>
              <button
                type="button"
                className={btn}
                disabled={busy !== null}
                onClick={() =>
                  void act(
                    `dnc-remove-${row.id}`,
                    () => removeDoNotContact({ data: { id: row.id } }),
                    "Removed from the do-not-contact list.",
                  )
                }
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <details className="mt-3 rounded-md border p-3">
        <summary className="cursor-pointer text-sm font-semibold">
          Add to the do-not-contact list
        </summary>
        <form
          className="mt-3 grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const entry = {
              type: form.type,
              name: form.name,
              aliases: form.aliases
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
              email: form.email,
              domain: form.domain,
              note: form.note,
            };
            void act(
              "dnc-add",
              () => addDoNotContact({ data: { candidateId, entry } }).then(() => setForm(BLANK)),
              "Added to the do-not-contact list.",
            );
          }}
        >
          <label className="grid gap-1 text-sm">
            <span className="font-semibold">Type</span>
            <select
              className={input}
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as DncType })}
            >
              <option value="employer">Employer (blocks the whole employer)</option>
              <option value="person">Person (blocks only this person)</option>
            </select>
          </label>
          <input
            className={input}
            placeholder={
              form.type === "employer"
                ? "Employer name, e.g. Four Seasons"
                : "Full name, e.g. Gaetana Marmo"
            }
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <input
            className={input}
            placeholder={
              form.type === "employer"
                ? "Other names, sister properties or parent brand (comma-separated, optional)"
                : "Other spellings of their name (comma-separated, optional)"
            }
            value={form.aliases}
            onChange={(e) => setForm({ ...form, aliases: e.target.value })}
          />
          <input
            className={input}
            type="email"
            placeholder="Email (optional)"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          {form.type === "employer" && (
            <input
              className={input}
              placeholder="Website or email domain, e.g. fourseasons.com (optional)"
              value={form.domain}
              onChange={(e) => setForm({ ...form, domain: e.target.value })}
            />
          )}
          <input
            className={input}
            placeholder="Internal note (optional, never sent to Claude)"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
          <button type="submit" className={btn} disabled={busy !== null || pendingMigration}>
            {busy === "dnc-add" ? "Adding…" : "Add to list"}
          </button>
        </form>
      </details>
    </Section>
  );
}
