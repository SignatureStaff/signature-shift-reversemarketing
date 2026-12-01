import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";
import { retentionStatus } from "@/lib/retention";
import { OUTREACH_TONES, type OutreachTone } from "@/lib/outreachTones";
import { OpenDraftButtons } from "./OpenDraftButtons";
import { CandidateRegistrationSections } from "./CandidateRegistrationSections";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getCandidateDetail,
  saveProfile,
  generaliseCandidateProfile,
  publishProfile,
  setLinkActive,
  deleteCandidate,
} from "@/lib/candidates.functions";
import {
  addPastedEmployers,
  addManualEmployer,
  updateMatchStatus,
  generateOutreach,
  saveDraft,
} from "@/lib/employers.functions";
import { MATCH_STATUSES, type ProfileData, type MatchStatus } from "@/lib/types";
import { formatDate, formatTime } from "@/lib/domain/time";
import { buildChatGptPrompt, buildClaudePrompt, chatgptUrl, claudeUrl, AI_URL_LIMIT, parseEmployerLines } from "@/lib/claudePrompt";
import { btn, btnPrimary, input, Chip, CopyButton, Empty, Section } from "./bits";

function ListEditor({ label, values, onChange }: { label: string; values: string[]; onChange: (v: string[]) => void }) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-semibold">{label}</span>
      <input
        className={input}
        value={values.join(", ")}
        onChange={(e) =>
          onChange(
            e.target.value
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          )
        }
        placeholder="Separate with commas"
      />
    </label>
  );
}

export function CandidateDetailScreen({ candidateId }: { candidateId: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const [confirmName, setConfirmName] = useState("");
  const [deleting, setDeleting] = useState<"closed" | "confirm" | "working">("closed");
  const { data, isLoading, error } = useQuery({
    queryKey: ["candidate", candidateId],
    queryFn: () => getCandidateDetail({ data: { id: candidateId } }),
  });

  const [edited, setEdited] = useState<ProfileData | null>(null);
  const [summary, setSummary] = useState("");
  const [headline, setHeadline] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [manual, setManual] = useState({ name: "", jobTitle: "", location: "", adUrl: "", notes: "" });
  const [pasted, setPasted] = useState("");
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [draftEdits, setDraftEdits] = useState<Record<string, { subject: string; body: string }>>({});
  const [tones, setTones] = useState<Record<string, OutreachTone>>({});

  useEffect(() => {
    if (data?.profile) {
      setEdited(data.profile.edited);
      setSummary(data.profile.summary ?? "");
    }
    if (data?.link) setHeadline(data.link.headline ?? "");
  }, [data]);

  const reload = () => qc.invalidateQueries({ queryKey: ["candidate", candidateId] });

  const act = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    setProblem(null);
    setNotice(null);
    try {
      await fn();
      if (ok) setNotice(ok);
      await reload();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(null);
    }
  };

  if (isLoading) return <p className="mt-6 text-muted-foreground">Loading candidate…</p>;
  if (error || !data) return <p className="mt-6 text-muted-foreground">Couldn't load this candidate.</p>;

  const { candidate, profile, consent, link, matches } = data;
  const retention = retentionStatus(Date.parse(candidate.created_at), matches.some((m) => m.status === "placed"));
  const removeCandidate = async () => {
    setDeleting("working");
    setProblem(null);
    try {
      await deleteCandidate({ data: { candidateId } });
      qc.removeQueries({ queryKey: ["candidate", candidateId] });
      await qc.invalidateQueries({ queryKey: ["candidates"] });
      void navigate({ to: "/" });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn't delete the candidate.");
      setDeleting("confirm");
    }
  };
  const profileUrl = link ? `${window.location.origin}/p/${link.token}` : null;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold">
          {candidate.first_name} {candidate.surname ?? ""}
        </h1>
        {link?.active ? <Chip tone="good">Profile link live</Chip> : <Chip>Not published</Chip>}
      </div>
      {consent && (
        <p className="mt-1 text-sm text-muted-foreground">
          Screened and authorised — confirmed by {consent.confirmed_by_name ?? "unknown"} on{" "}
          {formatDate(Date.parse(consent.confirmed_at))} at {formatTime(Date.parse(consent.confirmed_at))}.
        </p>
      )}

      {(retention.state === "due-soon" || retention.state === "overdue") && (
        <p role="status" className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          {retention.state === "overdue" ? "This candidate has been held for over 12 months with no placement" : "This candidate reaches 12 months with no placement soon"} — delete their information by{" "}
          {formatDate(retention.deleteBy)} unless they've asked us to keep it.{isAdmin ? " Use Delete candidate at the bottom of this page." : " Ask an admin to delete it."}
        </p>
      )}

      {problem && (
        <p role="alert" className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
          {problem}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-4 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100">
          {notice}
        </p>
      )}

      {candidate.source === "self_registered" && <CandidateRegistrationSections candidateId={candidateId} onAnalysed={value => { setHeadline(value); setNotice("CV and questionnaire analysed — review the profile before approval."); void reload(); }} />}

      <Section title="Profile" id="profile">
        {profile && edited && (
          <div className="grid gap-3">
            <label className="grid gap-1 text-sm">
              <span className="font-semibold">Headline (shown on the public profile)</span>
              <input className={input} value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="e.g. Experienced chef de partie, 8 years in fine dining" />
            </label>
            <ListEditor label="Target job titles" values={edited.target_titles} onChange={(v) => setEdited({ ...edited, target_titles: v })} />
            <ListEditor label="Preferred locations" values={edited.locations} onChange={(v) => setEdited({ ...edited, locations: v })} />
            <ListEditor label="Industries" values={edited.industries} onChange={(v) => setEdited({ ...edited, industries: v })} />
            <ListEditor label="Skills" values={edited.skills} onChange={(v) => setEdited({ ...edited, skills: v })} />
            <label className="grid gap-1 text-sm">
              <span className="font-semibold">Availability</span>
              <input className={input} value={edited.availability} onChange={(e) => setEdited({ ...edited, availability: e.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-semibold">Experience</span>
              <textarea className={`${input} min-h-24 py-2`} value={edited.experience} onChange={(e) => setEdited({ ...edited, experience: e.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-semibold">Summary (first name only — shown to employers)</span>
              <textarea className={`${input} min-h-28 py-2`} value={summary} onChange={(e) => setSummary(e.target.value)} />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} disabled={busy !== null} onClick={() => void act("save", () => saveProfile({ data: { candidateId, edited, summary } }), "Profile saved.")}>
                {busy === "save" ? "Saving…" : "Save profile"}
              </button>
              <button
                type="button"
                className={btn}
                disabled={busy !== null}
                onClick={() =>
                  void act("generalise", async () => {
                    await saveProfile({ data: { candidateId, edited, summary } });
                    await generaliseCandidateProfile({ data: { candidateId } });
                  }, "Identifying details generalised — review the wording below.")
                }
              >
                {busy === "generalise" ? "Generalising…" : "Generalise identifying details"}
              </button>
            </div>
          </div>
        )}
      </Section>

      <Section title="Public profile link" id="link">
        <p className="text-sm text-muted-foreground">
          Shows <strong>{candidate.first_name}</strong> only — no surname, contact details or referees. Nothing is
          visible until you approve it, and you can deactivate the link at any time.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {link?.active ? (
            <>
              <CopyButton text={profileUrl ?? ""} label="Copy link" />
              <a href={profileUrl ?? "#"} target="_blank" rel="noreferrer" className={btn}>
                View page
              </a>
              <button type="button" className={btn} disabled={busy !== null} onClick={() => void act("deactivate", () => setLinkActive({ data: { candidateId, active: false } }), "Link deactivated.")}>
                Deactivate link
              </button>
            </>
          ) : (
            <button
              type="button"
              className={btnPrimary}
              disabled={busy !== null || !edited}
              onClick={() =>
                void act("publish", async () => {
                  if (!edited) throw new Error("Analyse the CV and review the profile first.");
                  await saveProfile({ data: { candidateId, edited, summary } });
                  await publishProfile({ data: { candidateId, headline } });
                }, "Profile approved — the link is live.")
              }
            >
              {busy === "publish" ? "Publishing…" : link ? "Approve and reactivate link" : "Approve and activate link"}
            </button>
          )}
        </div>
      </Section>

      <Section title="Employers" count={matches.length} id="employers">
        {(() => {
          const promptInput = { firstName: candidate.first_name, profile: edited ?? { target_titles: [], skills: [], locations: [], industries: [] }, dreamCompanies: data.dreamCompanies, blockedCompanies: data.blockedCompanies };
          const prompt = buildClaudePrompt(promptInput);
          const gptPrompt = buildChatGptPrompt(promptInput);
          const url = claudeUrl(prompt);
          const gptUrl = chatgptUrl(gptPrompt);
          return (
            <div>
              <p className="text-sm text-muted-foreground">
                Opens your AI in a new tab with a research prompt (first name and profile details only). Use a work account with chat training turned off. Send it, then paste the list below.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {url.length <= AI_URL_LIMIT && (
                  <a href={url} target="_blank" rel="noreferrer" className={btnPrimary}>
                    Find employers with Claude
                  </a>
                )}
                {gptUrl.length <= AI_URL_LIMIT && (
                  <a href={gptUrl} target="_blank" rel="noreferrer" className={btn}>
                    Open in ChatGPT
                  </a>
                )}
                <CopyButton text={prompt} label="Copy prompt (any AI)" />
              </div>
            </div>
          );
        })()}

        {(() => {
          const rows = parseEmployerLines(pasted);
          const chosen = rows.filter((_, i) => !skip.has(i));
          return (
            <div className="mt-4 rounded-md border p-3">
              <label className="grid gap-1 text-sm">
                <span className="font-semibold">Paste employers</span>
                <textarea
                  className={`${input} min-h-28 py-2`}
                  placeholder="Employer name | website or job ad link | one-line reason"
                  value={pasted}
                  onChange={(e) => {
                    setPasted(e.target.value);
                    setSkip(new Set());
                  }}
                />
              </label>
              {rows.length > 0 && (
                <>
                  <ul className="mt-3 grid gap-2">
                    {rows.map((r, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="mt-1"
                          aria-label={`Keep ${r.name}`}
                          checked={!skip.has(i)}
                          onChange={() => {
                            const next = new Set(skip);
                            if (next.has(i)) next.delete(i);
                            else next.add(i);
                            setSkip(next);
                          }}
                        />
                        <span>
                          <strong>{r.name}</strong>
                          {/^existing client/i.test(r.reason) && <> <Chip tone="good">Existing client</Chip></>}
                          {r.link && <span className="block break-all text-muted-foreground">{r.link}</span>}
                          {r.reason && <span className="block text-muted-foreground">{r.reason}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={btn}
                      disabled={busy !== null || chosen.length === 0}
                      onClick={() =>
                        void act("paste", () =>
                          addPastedEmployers({ data: { candidateId, rows: chosen } }).then((r) => {
                            setPasted("");
                            setSkip(new Set());
                            setNotice(`Added ${r.added} employer${r.added === 1 ? "" : "s"}.`);
                          }),
                        )
                      }
                    >
                      {busy === "paste" ? "Adding…" : `Add ${chosen.length} kept employer${chosen.length === 1 ? "" : "s"}`}
                    </button>
                    <button type="button" className={btn} onClick={() => { setPasted(""); setSkip(new Set()); }}>
                      Discard all
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })()}

        <details className="mt-4 rounded-md border p-3">
          <summary className="cursor-pointer text-sm font-semibold">Add an employer manually</summary>
          <form
            className="mt-3 grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void act(
                "manual",
                () => addManualEmployer({ data: { candidateId, ...manual } }).then(() => setManual({ name: "", jobTitle: "", location: "", adUrl: "", notes: "" })),
                "Employer added.",
              );
            }}
          >
            <input className={input} placeholder="Employer name" value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} required />
            <input className={input} placeholder="Role they're hiring for (optional)" value={manual.jobTitle} onChange={(e) => setManual({ ...manual, jobTitle: e.target.value })} />
            <input className={input} placeholder="Location (optional)" value={manual.location} onChange={(e) => setManual({ ...manual, location: e.target.value })} />
            <input className={input} placeholder="Job ad link, e.g. from Seek (optional)" value={manual.adUrl} onChange={(e) => setManual({ ...manual, adUrl: e.target.value })} />
            <input className={input} placeholder="Notes (optional)" value={manual.notes} onChange={(e) => setManual({ ...manual, notes: e.target.value })} />
            <button type="submit" className={btn} disabled={busy !== null}>
              Add employer
            </button>
          </form>
        </details>

        {matches.length === 0 ? (
          <div className="mt-3">
            <Empty>No employers yet. Find some with Claude, or add one manually.</Empty>
          </div>
        ) : (
          <ul className="mt-3 grid gap-3">
            {matches.map((m) => (
              <li key={m.id} className="rounded-lg border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold">{m.employer?.name ?? "Unknown employer"}</span>
                  <div className="flex items-center gap-2">
                    {m.fit_score !== null && <Chip tone="info">Fit {m.fit_score}</Chip>}
                    <select
                      aria-label={`Status for ${m.employer?.name ?? "employer"}`}
                      className="min-h-10 rounded-md border border-input bg-background px-2 text-sm"
                      value={m.status}
                      disabled={Boolean(m.blocked)}
                      onChange={(e) => void act(`status-${m.id}`, () => updateMatchStatus({ data: { matchId: m.id, status: e.target.value as MatchStatus } }))}
                    >
                      {MATCH_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s[0]!.toUpperCase() + s.slice(1)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {[m.employer?.job_title, m.employer?.location, m.fit_reason].filter(Boolean).join(" · ")}
                </p>
                {m.blocked && <p role="alert" className="mt-2 text-sm font-semibold text-destructive">Do not contact — this employer matches “{m.blocked}” in the candidate's exclusions. Outreach is blocked.</p>}
                {m.employer?.ad_url && (
                  <a href={m.employer.ad_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm text-brand-navy underline dark:text-brand-sky">
                    View the ad
                  </a>
                )}
                {m.status_updated_by && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {m.status} — marked by {m.status_updated_by}
                    {m.status_updated_at ? ` on ${formatDate(Date.parse(m.status_updated_at))}` : ""}
                  </p>
                )}

                {!m.blocked && <div className="mt-3 border-t pt-3">
                  {m.draft ? (
                    <div className="grid gap-2">
                      <input
                        aria-label="Email subject"
                        className={input}
                        value={draftEdits[m.draft.id]?.subject ?? m.draft.subject ?? ""}
                        onChange={(e) => setDraftEdits({ ...draftEdits, [m.draft!.id]: { subject: e.target.value, body: draftEdits[m.draft!.id]?.body ?? m.draft!.body ?? "" } })}
                      />
                      <textarea
                        aria-label="Email body"
                        className={`${input} min-h-40 py-2`}
                        value={draftEdits[m.draft.id]?.body ?? m.draft.body ?? ""}
                        onChange={(e) => setDraftEdits({ ...draftEdits, [m.draft!.id]: { subject: draftEdits[m.draft!.id]?.subject ?? m.draft!.subject ?? "", body: e.target.value } })}
                      />
                      <div className="flex flex-wrap gap-2">
                        <CopyButton
                          text={`Subject: ${draftEdits[m.draft.id]?.subject ?? m.draft.subject ?? ""}\n\n${(draftEdits[m.draft.id]?.body ?? m.draft.body ?? "").replaceAll("/p/", `${window.location.origin}/p/`)}`}
                          label="Copy email"
                        />
                        <button
                          type="button"
                          className={btn}
                          disabled={busy !== null}
                          onClick={() => {
                            const d = draftEdits[m.draft!.id];
                            if (d) void act(`savedraft-${m.id}`, () => saveDraft({ data: { draftId: m.draft!.id, ...d } }), "Draft saved.");
                          }}
                        >
                          Save edits
                        </button>
                        <OpenDraftButtons
                          to={null}
                          subject={draftEdits[m.draft.id]?.subject ?? m.draft.subject ?? ""}
                          body={(draftEdits[m.draft.id]?.body ?? m.draft.body ?? "").replaceAll("/p/", `${window.location.origin}/p/`)}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 border-t pt-2">
                    <select
                      aria-label="Email tone"
                      className={`${input} w-auto`}
                      value={tones[m.id] ?? ""}
                      onChange={(e) => setTones({ ...tones, [m.id]: e.target.value as OutreachTone })}
                    >
                      <option value="">Default tone</option>
                      {OUTREACH_TONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                        <button
                          type="button"
                          className={btn}
                          disabled={busy !== null || !link?.active}
                          onClick={() => {
                            const draftId = m.draft!.id;
                            void act(`draft-${m.id}`, async () => {
                              await generateOutreach({ data: { matchId: m.id, tone: tones[m.id] } });
                              setDraftEdits((all) => { const next = { ...all }; delete next[draftId]; return next; });
                            }, "Email redrafted in the chosen tone. Your unsaved edits were replaced.");
                          }}
                        >
                          {busy === `draft-${m.id}` ? "Redrafting…" : "Redraft in this tone"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Email tone"
                      className={`${input} w-auto`}
                      value={tones[m.id] ?? ""}
                      onChange={(e) => setTones({ ...tones, [m.id]: e.target.value as OutreachTone })}
                    >
                      <option value="">Default tone</option>
                      {OUTREACH_TONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                    <button
                      type="button"
                      className={btn}
                      disabled={busy !== null || !link?.active}
                      title={link?.active ? undefined : "Publish the profile link first"}
                      onClick={() => void act(`draft-${m.id}`, () => generateOutreach({ data: { matchId: m.id, tone: tones[m.id] } }), "Email draft ready — review and copy it.")}
                    >
                      {busy === `draft-${m.id}` ? "Drafting…" : "Draft outreach email"}
                    </button>
                    </div>
                  )}
                </div>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {isAdmin && (
        <section className="mt-10 rounded-lg border border-destructive/40 p-4" aria-labelledby="delete-candidate">
          <h2 id="delete-candidate" className="text-lg font-bold">Delete candidate</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Permanently removes {candidate.first_name}'s record, profile and public link, employer matches and email drafts,
            registration answers and consent records, CV, videos and documents. This can't be undone.
          </p>
          {deleting === "closed" ? (
            <button type="button" className={`${btn} mt-3 border-destructive/60 text-destructive`} onClick={() => { setConfirmName(""); setDeleting("confirm"); }}>
              Delete candidate…
            </button>
          ) : (
            <div className="mt-3 grid gap-2 sm:max-w-sm">
              <label className="grid gap-1 text-sm font-semibold">
                Type the candidate's first name ({candidate.first_name}) to confirm
                <input className={`${input} font-normal`} value={confirmName} autoComplete="off" onChange={(e) => setConfirmName(e.target.value)} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center justify-center rounded-md bg-destructive px-4 text-sm font-semibold text-white hover:bg-destructive/90 disabled:opacity-50"
                  disabled={deleting === "working" || confirmName.trim().toLowerCase() !== candidate.first_name.trim().toLowerCase()}
                  onClick={() => void removeCandidate()}
                >
                  {deleting === "working" ? "Deleting…" : "Permanently delete"}
                </button>
                <button type="button" className={btn} disabled={deleting === "working"} onClick={() => setDeleting("closed")}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
