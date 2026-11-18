# Candidate self-service registration

Add a free, branded registration page at **/register**, accessible without signing in and suitable for a direct link or an iframe on Signature Staff’s website. Existing recruiter intake, public profiles and outreach stay intact. Use Australian English throughout. Nothing will be published.

## Candidate journey

Nine steps: **Privacy and consent → Your details → Role and work preferences → Companies → Accomplishments → Remuneration → Video questions → Documents → Review and submit**.

- Lock later steps until the required agreement and typed full name are supplied. Keep the optional contact permission separate.
- Include all requested questionnaire fields, conditional visa/contract/licence fields, and limits of five dream companies and five do-not-contact companies.
- Preserve answers when moving backwards. Save answers and recordings within the current browser session using session-scoped browser storage; clear saved progress after successful submission. There is no candidate account or cross-device resume link in this phase.
- Provide camera/microphone recording with a countdown, visible timer, a **120-second maximum**, playback and re-recording. Each of the three videos is required. Accept common uploaded video formats as a fallback, with a proposed **100 MB per video** limit and duration validation.
- Require a PDF or Word CV; allow multiple labelled certifications/licences/other documents with optional expiry dates. Proposed document limit: **20 MB per file**, up to **20 supporting documents**. Handle legacy Word files separately if the current CV reader cannot extract their text.
- Show an editable section-by-section review and a thank-you screen. Send no emails.

## One approval needed: spam protection

Lovable Cloud has **no standard rate-limiting facility**. I propose a custom, database-backed limit of **five registration attempts per hour per IP address**, plus a honeypot. Enforce it on the server, include upload-session issuance so large-file uploads are not unrestricted, and avoid relying on server memory. Shared networks can hit this limit together; mobile networks can change IP addresses. IP addresses can also be unavailable behind some hosting paths. Reject submissions if a reliable limit cannot be checked rather than silently disabling protection.

**Approving this plan confirms that custom-limit trade-off.** No API keys or Microsoft sign-in are needed.