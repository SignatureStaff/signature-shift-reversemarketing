# Signature Reverse Marketing — build roadmap

- [x] 1. Strip shift-matching code, adapters, sync, cron; rename/rebrand to Signature Reverse Marketing
- [x] 2. New database schema (candidates, consents, profiles, links, employers, matches, drafts) with RLS + grants
- [x] 3. Candidate intake: resume upload + authorisation checkbox + AI analysis (editable)
- [x] 5. Anonymised public profile page (/p/$token) with approve/deactivate + PDF download
- [x] 6. Outreach email drafts (AI, copy-ready) + status tracking
- [x] 7. Settings page (signature block)
- [x] 8. Verify: build clean, tests pass, sign-in + public page render
- [x] 9. Drop Adzuna entirely (code, settings, secret prompts)
- [x] 10. Built-in AI search off (no ANTHROPIC_API_KEY needed); "Find employers with Claude" link + Copy prompt + Paste employers box
- [ ] 11. Check old Signature Staff adapter for client listing (now handled via Claude's Z Rec Portal connector in the prompt)

## Phase 1 — Candidate self-service registration

- [x] Public nine-step registration, session progress, camera recordings and private uploads implemented
- [x] Versioned consent wording, privacy link and registration sharing in Settings implemented
- [x] Additive registration schema staged; restricted file access and server-only anonymous submission implemented
- [x] Recruiter registration filter, answers/videos/documents/consent and combined CV analysis implemented
- [x] Enforce do-not-contact companies and extend employer research prompts
- [x] Custom spam-limit trade-off approved; five attempts/IP/hour implemented and isolated database tests passed
- [x] Existing tests, new rule tests and isolated migration tests passed; public desktop/mobile locked state checked
- [ ] Verify full registration, recording/upload and recruiter review after accepting draft database additions
- [ ] Verify recruiter pages with an invited account: requesting user's account currently shows “No access yet”
- [ ] Verify iframe and camera permissions on hosted Signature Staff website after acceptance
