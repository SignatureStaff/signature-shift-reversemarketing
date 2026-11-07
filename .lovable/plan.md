# Signature Reverse Marketing — repurposing plan

Turn the remixed Shift Matcher into an internal tool where recruiters upload a screened candidate's resume, find employers likely to hire them, and prepare anonymised outreach — keeping the login, branding, and "we draft it, you send it" philosophy.

## Keep, change, remove

**Keep as-is**
- Email-link sign-in restricted to @signaturestaff.com.au, with the database trigger that creates an access row and assigns roles (admin / tester). The People page for admins to manage roles.
- Signature Staff branding: logo, navy/sky theme, Barlow fonts, light/dark mode, mobile-first shell.
- Australia/Brisbane time handling and the audit pattern (every sensitive action records who and when).
- The copy-ready drafts philosophy: the tool never sends anything; recruiters copy and send themselves.

**Change**
- App name, titles, and copy from "Shift Matcher" to "Signature Reverse Marketing".
- Roles: keep `admin`; replace `sender`/`tester` with `recruiter` (default for new sign-ins). Only recruiters and admins can create candidates or copy outreach drafts.
- Data status / Settings pages: simplified to Adzuna connection status and editable defaults (search radius, email signature block).

**Remove**
- All shift-matching features: Shifts, Shift detail, Offers, Audit/clearances screens.
- The Signature Staff App adapter and its secrets (SIGNATURE_STAFF_API_KEY, SIGNATURE_STAFF_TRANSPORT become unnecessary once removed — we'll delete the code that reads them; you can delete the secrets in Settings).
- JobAdder adapter and import panel, the scheduled sync job and cron route, demo seed data, and all shift-matching domain logic (eligibility, hours rules, ranking).
- Old database tables (shifts, sites, workers, bookings, favourites, clearances, offers, jobadder_auth, sync_runs) — replaced by the new schema below. Since the migration history was already cleared for the remix, the new schema starts fresh.

## Data model (new tables)

| Table | Purpose |
| --- | --- |
| candidates | first_name, surname (never shown publicly), phone/email (internal only), status, created_by, created_at |
| candidate_consents | candidate_id, confirmed_by (user), confirmed_at — the mandatory "screened and authorised" checkbox record |
| candidate_profiles | candidate_id, extracted JSON (skills, experience, target titles, locations, industries, availability), edited JSON, anonymised summary text, approved_at, approved_by |
| profile_links | candidate_id, public token (unguessable URL slug), active boolean, activated_at, deactivated_at |
| employers | name, source (adzuna / manual), adzuna_job_id, job_title, location, ad_url, notes |
| matches | candidate_id, employer_id, fit_score, fit_reason, status (drafted / sent / interested / placed / declined), status_updated_by/at |
| outreach_drafts | match_id, subject, body, generated_at, edited_by |

Row-level security on every table: only signed-in Signature Staff users read/write. The public profile page reads through one locked-down server route that returns only the anonymised fields for an active link — never the candidate's surname or contact details.

## Pages

1. **Candidates** (home) — list of candidates with status and match counts; "New candidate" button.
2. **New candidate** — resume upload (PDF/DOCX), mandatory authorisation checkbox, then AI analysis runs.
3. **Candidate detail** — tabs: Profile (review/edit extracted details), Employers (matched + manually added, with fit scores), Outreach (per-employer draft emails with Copy buttons), Tracking (status per employer).
4. **Public profile page** (`/p/<token>`) — the anonymised, shareable page with a one-click PDF download. No login required; only works while the link is active.
5. **Settings** (admins) — Adzuna status, search defaults, email signature block.

## Adzuna integration

- App ID and App Key stored as backend secrets (you'll enter them via the secure form — never in code or the browser).
- A server function searches Adzuna's Australia endpoint (`country=au`) using the candidate's target titles and locations, with a 45-second timeout and graceful failure ("Adzuna didn't answer — try again").
- Results are ranked and grouped by employer with a fit score (title match, location match, recency of the ad) and a one-line reason, mirroring the existing "visible reasons" pattern.
- Manual add: recruiter pastes a job ad link or types an employer name; stored as a manual employer. No scraping of Seek or any other site.

## Anonymisation

- The AI extraction step pulls skills/experience but the profile page renders **first name only**.
- A server-side check strips surname, phone, email, addresses, social links, and referee names from anything shown publicly; the public route simply never has access to those columns.
- Optional "generalise identifying details" toggle per profile: rewrites specifics like exact employer names to "a boutique Port Douglas resort" (AI-assisted, recruiter-editable).
- Nothing goes live until a recruiter clicks Approve; the link can be deactivated instantly at any time.

## Phased build order

**Phase 1 — MVP**
1. Strip shift-matching code, adapters, sync, and old tables; rename and rebrand.
2. New schema (candidates, consents, profiles, links, employers, matches, drafts) with RLS.
3. Candidate intake: upload + authorisation checkbox + AI resume analysis with editable results.
4. Adzuna search + manual employer add, fit scoring.
5. Anonymised public profile page with approve/deactivate and PDF download.
6. Outreach email drafts (AI-generated, copy-ready) and status tracking.

**Phase 2 — later**
- "Hidden market" suggestions: local businesses in relevant industries that aren't currently advertising.
- Profile-link view analytics (did the employer open it?).

## Questions and risks

1. **Resume parsing**: PDFs parse reliably; some DOCX files with heavy formatting may extract imperfectly — the recruiter review step covers this.
2. **Adzuna coverage**: Adzuna aggregates many Australian job boards but not all of Seek. Manual add covers the gaps; is that acceptable for MVP?
3. **Placement-fee wording**: do you have standard wording for how the placement service is positioned in outreach emails, or should we draft it for your review?
4. **Data retention**: how long should a candidate's resume and profile be kept if no placement happens? (Suggest a default, e.g. 12 months, with manual delete.)
5. **Old secrets**: once the old adapter code is removed, SIGNATURE_STAFF_API_KEY and SIGNATURE_STAFF_TRANSPORT are unused — confirm you want them deleted rather than updated.

## Technical notes

- AI analysis and email drafting use Lovable's built-in AI (no API key needed).
- Resume files are stored in backend storage, readable only by signed-in staff; the raw file is never exposed on the public profile.
- All Adzuna calls happen in server functions; keys never reach the browser.
- The old schema is dropped and rebuilt fresh since the migration history was already cleared.
