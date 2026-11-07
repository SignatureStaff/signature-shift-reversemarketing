<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture

- This project is **Signature Reverse Marketing** (repurposed from Shift Matcher): TanStack Start + Lovable Cloud; AI calls run server-side via `@lovable.dev/ai-gateway`; Adzuna keys live in backend secrets only. The old Shift Matcher tables are deprecated in the database and must not be wired back in.
- Candidate anonymity is a hard rule: public surfaces (`profile_links` table, `/p/$token` route, outreach drafts) carry first name only — never surname, phone, email, addresses or referees.
