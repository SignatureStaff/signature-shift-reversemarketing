# Signature Reverse Marketing

An internal tool for Signature Staff (Cairns). Recruiters upload a screened candidate's resume; the tool finds employers likely to hire that person and prepares outreach the recruiter reviews and sends themselves. The candidate's identity is protected until an employer engages — public profiles show a first name only.

## Workflow

1. **Candidate intake** — upload a resume (PDF/DOCX) with a mandatory confirmation that the candidate has been screened and has authorised Signature Staff to approach employers on their behalf (recorded with who and when).
2. **Resume analysis (AI)** — extracts skills, experience, target job titles, preferred locations/industries and availability. The recruiter reviews and edits before searching.
3. **Employer matching** — advertised roles via the Adzuna API (Australia), ranked and grouped by employer with a fit score and reason; employers can also be added manually (name or a job ad link).
4. **Anonymised profile** — a shareable page per candidate (`/p/<token>`) with a one-click PDF download. First name only; surname, phone, email, addresses, social links and referees never leave the internal tables. A recruiter must approve before the link is live and can deactivate it at any time.
5. **Outreach drafts** — a short tailored email per employer introducing the candidate (first name only), linking to the profile. Copy-ready; the tool never sends anything.
6. **Tracking** — status per candidate/employer pair: drafted, sent, interested, placed, declined.

## Access

Email-link sign-in, @signaturestaff.com.au addresses only (enforced in the database). Jack, Stacey and Lorena are admins; everyone else signs in as a recruiter. Admins manage roles on the People page.

## Technical

- TanStack Start + Lovable Cloud (auth, database, storage). Times display in Australia/Brisbane.
- AI analysis and email drafting run server-side via the Lovable AI Gateway (no API key needed).
- Adzuna App ID and App Key are backend secrets (`ADZUNA_APP_ID`, `ADZUNA_APP_KEY`), used only by server functions.
- Resumes are stored in a private storage bucket; only signed-in staff can read them.
- The public profile page reads only the anonymised `profile_links` table through a narrow public-read policy.
- Rules worth testing live in `src/lib/fit.ts` (consent required, anonymised payload, fit scoring) with tests in `src/test/rules.test.ts`.

The old Shift Matcher tables remain in the database, marked deprecated, and are no longer used by any code.
