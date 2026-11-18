## Recruiter experience

- **Candidates:** an All / New registrations filter and a count of candidates awaiting review.
- **Candidate detail:** questionnaire answers, three playable videos, downloadable documents and the full consent record. Access to files uses short-lived signed links available only to invited recruiters.
- **Analyse CV:** use the existing AI analysis, combined with questionnaire answers, to populate the existing editable profile. Approval follows the existing workflow and marks a self-registered candidate active. Questionnaire, documents and videos never feed directly into a public profile.
- **Employer protection:** normalise company names, including case, punctuation and Pty Ltd variations, and block prohibited employer matches during creation and listing. Show a clear warning for existing blocked matches and prevent outreach for them. Include dream companies and exclusions in both Claude and ChatGPT research prompts; do not include private questionnaire answers or contact details.
- **Settings:** admin-editable consent wording with an atomically incrementing version, privacy-policy URL, and a Share registration card with the direct link and copy-ready iframe snippet. Existing email signature settings remain unchanged.

## Privacy and wording

Use the supplied consent text verbatim as the initial version and the supplied default privacy-policy URL. Store the exact version/text actually accepted, typed name, optional-contact choice, timestamp and available IP/user-agent metadata. A wording change must not silently replace the candidate’s accepted text.

There is one wording mismatch: the supplied consent says the initial brief does not include a name, while the existing public profile shows the candidate’s **first name**. Preserve both as explicitly requested for this phase, and flag this wording for admin review before registrations are shared. Never add surnames, contact details, videos, referees or CV text to public profiles or outreach.

## Technical details

Stage only additive migrations in this draft. Proposed new tables:

| Table | Purpose |
| --- | --- |
| `registration_consent_versions` | Admin-managed immutable consent versions and privacy URLs |
| `candidate_registrations` | Questionnaire answers and registration metadata, linked to a candidate |
| `candidate_registration_consents` | Exact accepted consent snapshot and signature |
| `candidate_registration_files` | Private CV, supporting documents and video metadata |
| `registration_upload_sessions` | Expiring, unguessable upload authorisations and submission idempotency |
| `registration_submission_limits` | Server-only attempt counters for the approved custom limit |

Add a `source` column to `candidates`, preserving existing rows with a recruiter-upload default. New submissions use `self_registered` and `pending_review`; existing status values and recruiter intake remain supported.

Create two new **private** buckets: `candidate-registration-videos` and `candidate-registration-documents`. Bucket creation is a live additive storage change; access policies are staged with the draft. Anonymous users receive narrowly scoped upload authorisations, never read/list/download permissions. Verify uploaded files, sizes and ownership server-side before atomically creating the candidate, consent and linked submission. Invited-user reads retain access checks and all new tables receive explicit grants and row-level security. No new anonymous table reads of personal data.

New content route: **`/register`**. Extend existing Settings, Candidates and candidate-detail pages rather than replacing their routes. Registration RPC endpoints run through server functions. Keep the existing public `/p/$token` page and its privacy rules unchanged. Configure framing only for registration, allowing Signature Staff’s HTTPS website; check deployed hosting restrictions separately rather than claiming embedding works from local testing alone.

## Verification and draft limitations

Run existing tests plus targeted tests for consent/version snapshots, conditional requirements, company limits, mandatory videos/CV, video duration/file limits, blocked-name variations, prompt exclusions, submission idempotency and the custom rate limit. Check registration layout on phone and desktop, back/edit behaviour, recordings/fallback uploads, Settings sharing and recruiter presentation.

**New database tables and access policies take effect only when you accept the draft.** Until then, database-dependent submission, private uploads and recruiter review cannot be verified end-to-end here. Do not substitute demo data to fake a working submission. Verify what is available now, report remaining checks plainly, and complete the live-data checks after acceptance. Existing tests and the latest available build diagnostics must be clean. Do not publish.