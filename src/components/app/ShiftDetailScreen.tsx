import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useApp } from "@/lib/app/context";
import { canCopyTexts, evaluateGroup, shiftList, type ShiftView } from "@/lib/app/model";
import { findGroup } from "@/lib/domain/shifts";
import { csvRows, readyInOrder, type Card } from "@/lib/domain/eligibility";
import { buildCsv, csvFileName, smsHref } from "@/lib/domain/texts";
import { HOUR, formatWhen } from "@/lib/domain/time";
import { scrub } from "@/lib/domain/roles";
import { Chip, CopyButton, Empty, Section, btn, btnPrimary, copyText } from "./bits";

const WEEK = 7 * 24;

export function ShiftDetailScreen({ jobId }: { jobId: string }) {
  const { data, refreshShift, user } = useApp();
  const refreshed = useRef<string | null>(null);
  const group = data ? findGroup(shiftList(data, WEEK), jobId) : undefined;

  useEffect(() => {
    if (group && refreshed.current !== group.key) {
      refreshed.current = group.key;
      void refreshShift(group.shift);
    }
  }, [group, refreshShift]);

  if (!data) return null;
  if (!group) {
    const s = data.shifts.find((x) => x.job_id === jobId);
    return (
      <div className="mt-6 space-y-3">
        <Link to="/" className="text-sm underline">
          ← Shifts
        </Link>
        <Empty>
          {s && s.status !== "UNFILLED"
            ? `This shift has been filled in the Signature Staff App (${s.role}, ${s.client_name}). Nothing more to do here.`
            : s
              ? "This shift has already started or is outside the next 7 days."
              : "This shift isn't in the list any more. Go back to Shifts and pick another."}
        </Empty>
      </div>
    );
  }
  return <ShiftDetail view={evaluateGroup(data, group)} canCopy={canCopyTexts(user, data.modes)} />;
}

function ShiftDetail({ view, canCopy }: { view: ShiftView; canCopy: boolean }) {
  const { data, toggleOffer, refreshShift } = useApp();
  const [showAll, setShowAll] = useState(false);
  const [notEligibleOpen, setNotEligibleOpen] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  if (!data) return null;
  const { group, evaluation: e } = view;
  const s = group.shift;
  const start = Date.parse(s.start_at);
  const end = Date.parse(s.end_at);
  const breakNote = (end - start) / HOUR > data.settings.break_after_hours;
  const top = data.settings.top_ready;
  const ordered = readyInOrder(e);
  const visible = showAll ? ordered : ordered.slice(0, top);
  const hidden = ordered.length - visible.length;
  const isPd = s.region === "Port Douglas";
  const number = new Map(ordered.map((c, i) => [c.worker_id, i + 1]));

  const subgroups: { title: string; cards: Card[] }[] = [
    { title: `${s.region} locals`, cards: visible.filter((c) => c.group === "ready" && c.tier === 0) },
    {
      title: isPd ? "Cairns, client pays 2hr travel" : "Travel",
      cards: visible.filter((c) => c.group === "ready" && c.tier === 1),
    },
    { title: "Location unknown – check before texting", cards: visible.filter((c) => c.group === "unknown") },
  ].filter((x) => x.cards.length);

  const topTexts = ordered
    .slice(0, top)
    .map((c) => `${c.name} ${c.phone ?? ""}\n${c.text ?? ""}`)
    .join("\n\n");

  const downloadCsv = () => {
    const blob = new Blob([buildCsv(csvRows(e, data.settings))], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = csvFileName(s.role, start);
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div>
      <Link to="/" className="mt-4 inline-block text-sm underline">
        ← Shifts
      </Link>
      <h1 className="mt-2 text-2xl font-extrabold leading-tight">
        {s.role} · {s.site_name} · {formatWhen(start, end)}
      </h1>
      <div className="mt-1 flex flex-wrap items-center gap-1 text-sm">
        <span className="text-muted-foreground">{s.client_name}</span>
        <Chip tone={view.venueRegionUnknown ? "warn" : "plain"}>{view.venueRegionUnknown ? "Venue region unknown" : s.region}</Chip>
        <Chip tone="info">Short {group.short}</Chip>
        {breakNote && <Chip>includes {data.settings.break_minutes}-min unpaid break</Chip>}
      </div>
      {view.venueRegionUnknown && (
        <p className="mt-2 text-sm text-amber-800 dark:text-amber-200">
          Venue region unknown – set it in Data status. Everyone in the role is listed under Location unknown until then.
        </p>
      )}
      <p className="mt-2 text-sm font-medium" data-testid="pool-line">
        {view.poolLine}
      </p>

      <Section title="1 Ready to book" count={ordered.length} id="ready">
        {!ordered.length && <Empty>Nobody approved in this role and region is free. Check Needs onboarding, or use the Recruit copy below.</Empty>}
        {subgroups.map((sg) => (
          <div key={sg.title} className="mt-3">
            <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{sg.title}</h3>
            <ol className="space-y-2">
              {sg.cards.map((c) => (
                <ReadyCard
                  key={c.worker_id}
                  n={number.get(c.worker_id) ?? 0}
                  card={c}
                  canCopy={canCopy}
                  onOffered={() => toggleOffer(group.key, c.worker_id)}
                />
              ))}
            </ol>
          </div>
        ))}
        {hidden > 0 && (
          <button type="button" className={`${btn} mt-3 w-full`} onClick={() => setShowAll(true)}>
            Show all ({ordered.length})
          </button>
        )}
      </Section>

      <Section title="2 Needs onboarding" count={e.onboarding.length} id="onboarding">
        {!e.onboarding.length && <Empty>No pending sign-ups in this role and region.</Empty>}
        <ul className="space-y-2">
          {e.onboarding.map((c) => (
            <li key={c.worker_id} className="rounded-lg border bg-card p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium">{c.name}</span>
                {c.phone && (
                  <a className="text-sm underline" href={`tel:${c.phone.replace(/\s/g, "")}`}>
                    {c.phone}
                  </a>
                )}
              </div>
              <div className="text-sm text-muted-foreground">
                {c.progress}
                {c.suburb ? ` · ${c.suburb}` : ""}
              </div>
              <ul className="mt-2 list-disc pl-5 text-sm">
                {c.steps.map((st) => (
                  <li key={st}>{st}</li>
                ))}
              </ul>
              {c.notes.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {c.notes.map((n) => (
                    <Chip key={n}>{n}</Chip>
                  ))}
                </div>
              )}
              <DraftText text={c.text ?? ""} canCopy={canCopy} phone={c.phone} name={c.name} />
            </li>
          ))}
        </ul>
      </Section>

      <Section title="3 Recruit copy" id="recruit">
        <div className="rounded-lg border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-medium">Job brief</h3>
            <CopyButton text={view.jobBrief} label="Copy brief" />
          </div>
          <pre className="mt-2 whitespace-pre-wrap text-sm" data-testid="job-brief">
            {view.jobBrief}
          </pre>
        </div>
        <div className="mt-2 rounded-lg border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-medium">Boolean search</h3>
            <CopyButton text={view.booleanSearch} label="Copy search" />
          </div>
          <code className="mt-2 block break-words text-sm" data-testid="boolean">
            {view.booleanSearch}
          </code>
          <p className="mt-2 text-xs text-muted-foreground">Paste into Recruit Assist or JobAdder. Nothing is sent from here.</p>
        </div>
      </Section>

      <section className="mt-6">
        <button
          type="button"
          className="text-sm font-semibold underline"
          aria-expanded={notEligibleOpen}
          onClick={() => setNotEligibleOpen((o) => !o)}
        >
          Not eligible ({e.notEligible.length}) {notEligibleOpen ? "▲" : "▼"}
        </button>
        {notEligibleOpen && (
          <ul className="mt-2 space-y-1 text-sm">
            {e.notEligible.map((c) => (
              <li key={c.worker_id} className="rounded-md border p-2">
                <span className="font-medium">{c.name}</span> – {c.reason}
              </li>
            ))}
            {!e.notEligible.length && <li className="text-muted-foreground">Nobody.</li>}
          </ul>
        )}
      </section>

      <div className="mt-8 flex flex-wrap gap-2">
        {canCopy ? (
          <>
            <button
              type="button"
              className={btn}
              onClick={async () => {
                setCopiedAll(await copyText(topTexts));
                setTimeout(() => setCopiedAll(false), 2000);
              }}
            >
              {copiedAll ? "Copied" : `Copy top ${Math.min(top, ordered.length)} texts`}
            </button>
            <button type="button" className={btn} onClick={downloadCsv}>
              Download texts (CSV)
            </button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Only senders (Jack, Stacey and Lorena) can copy staff texts or download the CSV.</p>
        )}
        <button type="button" className={btn} onClick={() => void refreshShift(s)}>
          Refresh
        </button>
      </div>
    </div>
  );
}

function DraftText({ text, canCopy, phone, name }: { text: string; canCopy: boolean; phone: string | null; name: string }) {
  // Text: opens Messages with the number and draft filled in; the person presses Send.
  // Shown whenever there's a usable phone number (smsHref returns null otherwise). Copy stays.
  const href = canCopy && text ? smsHref(phone, text) : null;
  return (
    <div className="mt-2 rounded-md bg-muted p-2 text-sm">
      <p className="whitespace-pre-line break-words">{scrub(text)}</p>
      {canCopy ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {href && (
            <a
              href={href}
              className={btnPrimary}
              aria-label={`Text ${name}`}
              data-testid="sms-link"
            >
              Text
            </a>
          )}
          <CopyButton text={text} />
        </div>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">Draft only. A sender (Jack, Stacey or Lorena) copies and sends it.</p>
      )}
    </div>
  );
}

function ReadyCard({ n, card: c, canCopy, onOffered }: { n: number; card: Card; canCopy: boolean; onOffered: () => void }) {
  return (
    <li className="rounded-lg border bg-card p-3" data-testid="ready-card">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="mr-2 text-sm tabular-nums text-muted-foreground">{n}.</span>
          <span className="font-medium">{c.name}</span>
          <div className="text-sm text-muted-foreground">
            {c.phone ? (
              <a className="underline" href={`tel:${c.phone.replace(/\s/g, "")}`}>
                {c.phone}
              </a>
            ) : (
              "No phone on file"
            )}
            {c.suburb ? ` · ${c.suburb}` : ""}
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={!!c.offerId} onChange={onOffered} aria-label={`Offered to ${c.name}`} />
          Offered
        </label>
      </div>
      <p className="mt-1 text-sm">{c.reason}</p>
      <div className="mt-2 flex flex-wrap gap-1">
        {c.notes.map((note) => (
          <Chip key={note} tone={note === "No clash" ? "good" : note.startsWith("Client pays") || note === "Travel" ? "info" : "plain"}>
            {note}
          </Chip>
        ))}
      </div>
      <DraftText text={c.text ?? ""} canCopy={canCopy} phone={c.phone} name={c.name} />
    </li>
  );
}
