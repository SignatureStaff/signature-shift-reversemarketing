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

- [ ] Public nine-step registration, session progress, camera recordings and private uploads
- [ ] Versioned consent wording, privacy link and registration sharing in Settings
- [ ] Additive registration schema, restricted file access and server-only anonymous submission
- [ ] Recruiter registration filter, answers/videos/documents/consent and combined CV analysis
- [ ] Enforce do-not-contact companies and extend employer research prompts
- [ ] Confirm custom spam-limit trade-off, then implement and test it
- [ ] Verify existing tests and build; verify database-dependent flows after draft acceptance
