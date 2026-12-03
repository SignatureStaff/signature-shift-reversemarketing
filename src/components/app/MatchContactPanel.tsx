import { useState } from "react";
import { saveMatchContact } from "@/lib/employers.functions";
import { btn, input, Chip } from "./bits";
import { contactLine } from "@/lib/outreachResearch.shared";
import { SourceLinks } from "./ResearchPaste";

export interface MatchContact {
  employer_url: string | null;
  is_existing_client: boolean;
  first_name: string | null;
  last_name: string | null;
  role: string | null;
  email: string | null;
  source_url: string | null;
  personalisation_note: string | null;
  personalisation_source_url: string | null;
  review_flags: string[];
  updated_by: string | null;
}

const BLANK = { firstName: "", lastName: "", role: "", email: "", sourceUrl: "" };

/** Who the draft goes to, what to check, and the sources, with a form when a contact is needed. */
export function MatchContactPanel({
  matchId,
  contact,
  needsContact,
  adUrl,
  busy,
  act,
}: {
  matchId: string;
  contact: MatchContact | null;
  needsContact: boolean;
  adUrl: string | null;
  busy: string | null;
  act: (key: string, fn: () => Promise<unknown>, ok?: string) => Promise<void>;
}) {
  const [form, setForm] = useState(BLANK);
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2 grid gap-1 text-sm">
      {contact?.is_existing_client && (
        <span>
          <Chip tone="good">Existing client</Chip>
        </span>
      )}
      {contact?.email ? (
        <span>
          <span className="font-semibold">To: </span>
          {contactLine(contact)}
        </span>
      ) : (
        <span className="flex flex-wrap items-center gap-2">
          <Chip tone="warn">Needs contact</Chip>
          {contactLine(contact ?? {}) && (
            <span className="text-muted-foreground">
              {contactLine(contact ?? {})} (no usable email)
            </span>
          )}
        </span>
      )}
      {contact?.personalisation_note && (
        <span className="text-muted-foreground">Opening hook: {contact.personalisation_note}</span>
      )}
      {contact && contact.review_flags.length > 0 && (
        <ul className="list-disc pl-5 text-amber-900 dark:text-amber-200">
          {contact.review_flags.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      <SourceLinks
        links={[
          ["Website or ad", contact?.employer_url ?? adUrl ?? ""],
          ["Contact source", contact?.source_url ?? ""],
          ["Hook source", contact?.personalisation_source_url ?? ""],
        ]}
      />
      {contact?.updated_by && (
        <span className="text-xs text-muted-foreground">Contact added by {contact.updated_by}</span>
      )}
      {(needsContact || open) && (
        <form
          className="mt-2 grid gap-2 rounded-md border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void act(
              `contact-${matchId}`,
              () =>
                saveMatchContact({ data: { matchId, ...form } }).then(() => {
                  setForm(BLANK);
                  setOpen(false);
                }),
              "Contact saved.",
            );
          }}
        >
          <span className="font-semibold">
            {needsContact ? "Add a contact" : "Change the contact"}
          </span>
          <span className="text-xs text-muted-foreground">
            Use a published email or one held in Z Rec. Never guess an address.
          </span>
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              className={input}
              placeholder="First name"
              value={form.firstName}
              onChange={(e) => setForm({ ...form, firstName: e.target.value })}
            />
            <input
              className={input}
              placeholder="Last name"
              value={form.lastName}
              onChange={(e) => setForm({ ...form, lastName: e.target.value })}
            />
          </div>
          <input
            className={input}
            placeholder="Role, e.g. Spa Director"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
          />
          <input
            className={input}
            type="email"
            placeholder="Email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />
          <input
            className={input}
            placeholder="Where the email is published: a link, or Z Rec (recommended)"
            value={form.sourceUrl}
            onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })}
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={btn} disabled={busy !== null}>
              {busy === `contact-${matchId}` ? "Saving…" : "Save contact"}
            </button>
            {!needsContact && (
              <button type="button" className={btn} onClick={() => setOpen(false)}>
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
      {!needsContact && !open && (
        <span>
          <button
            type="button"
            className="text-xs text-muted-foreground underline"
            onClick={() => setOpen(true)}
          >
            Change contact
          </button>
        </span>
      )}
    </div>
  );
}
