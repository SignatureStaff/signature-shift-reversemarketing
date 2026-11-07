# ShiftMatch Cairns

## The prompt: goal, users, access

Build **Shift Matcher**, a mobile-first internal web app for Signature Staff, a labour hire agency in Cairns, Port Douglas and Townsville (Queensland, Australia). For any unfilled hospitality or housekeeping shift, it produces a ranked shortlist of staff who can legally and realistically work it, plus copy-ready SMS drafts, so a shift gets filled in minutes.

Shift Matcher is **one tool**: it replaces the separate Fill-rate rescue page. For every unfilled or short shift, the Shift detail screen shows three streams:

1. **Ready to book:** approved staff who qualify, ranked with visible reasons. All of them are reachable (top 10 plus Show all), with the qualifying-pool count.
2. **Needs onboarding:** pending candidates (100% onboarded first), each with exactly what's blocking them and a "finish your onboarding to claim this shift" draft text.
3. **Recruit copy:** a job brief and a Boolean search string to paste into Recruit Assist or JobAdder.

**Users:** Stacey (temp@) is the main user; she, Jack and Lorena (reception@) send texts and approve (roles **admin** and **sender**). Recruit Assist reviews rankings and maintains audit flags (admin). Gary tests (tester). Anyone else at Signature Staff who signs in starts as a tester, and admins change roles on the People page. Only senders can copy staff texts or download the CSV with real data; in demo mode testers can too, so they can verify the wording. Everyone can copy the Recruit copy.

**Sign-in:** an emailed one-time link, no passwords. Only @signaturestaff.com.au addresses: the sign-in screen checks, and the database refuses any other address before an account exists (`docs/database-v2.sql`). Signing in creates the person's access row: Jack, Stacey and Lorena as admin + sender, everyone else as tester. Every page and every backend function needs a signed-in person with an access row.

**Hard constraints:**

- **Read-only.** The app never books, changes statuses or sends messages in any outside system. The only writes are to its own database: audit flags, clearances, offers and settings.
- **Never show the word "zrec"** anywhere: UI, texts, CSV or error messages. The source system is always called "the Signature Staff App".
- **Nothing goes out without a person.** Texts are drafts that a user copies and sends from their own phone.
- **Time zone** is Australia/Brisbane (no daylight saving). Show times like "Thu 5 Nov, 10:30am–3:00pm".
- **Keys stay on the server.** All API keys and tokens live in backend secrets or locked tables, used only by backend functions, never sent to the browser.

## Data sources, adapters and sync

Build each outside source behind its own adapter module, with three modes: **demo** (seed data from the test cases), **live** and **off**. Start in demo mode. Switching a source to live must need no change outside its adapter.

**Signature Staff App (source of shifts and staff).** The access method isn't confirmed yet: it may be a REST API with a tenant key, or an MCP endpoint at `https://api.insta-agency.com/mcp` with a service login. Write the adapter against these operations and fields, which are what the system returns today. All dates are Unix milliseconds as strings.

| Operation | Use | Fields used |
| --- | --- | --- |
| listUnfilledShifts (startDate, endDate, limit) | Shift list | jobId, title, status, clientId, clientName, siteId, siteName, startDate, endDate, classificationId, classificationName, numberOfWorkersRequired, workersShouldApplyToJob |
| getSiteDetails (siteId) | Shift region (when the site isn't in the sites table) | address.postcode, address.suburb |
| findWorkers (classificationId, statuses ACTIVE, pageToken) | **Approved pool:** everyone in the role | id, firstName, lastName, classificationIds, status |
| findWorkers (classificationId, statuses PENDING / PENDING\_REVIEW, pageToken) | **Pending pool** | id, firstName, lastName, classificationIds, onboardingPercentage |
| listShiftsForTenant (status FILLED / COMPLETED, date window) | Bulk history and bookings (clashes) | jobId, userId, clientId, clientName, siteId, siteName, classificationId, startDate, endDate, status |
| recommendWorkersForUnfilledShifts (jobIds, limitPerShift ≤ 25) | Rating and client favourite only | workerId, isFavourite, rating |
| getWorkerDetails (workerId) | Phone and home region | phoneNumber, address.postcode, address.suburb, status (store postcode, suburb and region only, never the street) |
| getWorkerOnboardingSummary (workerId) | Pending blockers | blockers\[\].pageKey, questionTitle (ignore questionKey "middleName") |

The approved pool comes from `findWorkers` by classification, **not** from `recommendWorkersForUnfilledShifts`: that returns at most 25 per shift and would reintroduce a cap. Recommendations are used only to read rating and favourite.

These are the only operations the adapter exposes. Any other operation name throws before a call is made.

**Known quirks:**

- `findWorkers` name search is unreliable. Always query by classification and status, never by name.
- `findWorkers` returns at most 500 per page. Always follow the page token, and query per classification to stay under it.
- `getWorkerComplianceMatrix` often times out, so it isn't used.
- `getWorkerDetails` is one call per worker. Cache it in `workers` and refresh it in the scheduled sync, never on page open.
- Worker addresses are sometimes empty. That means Location unknown, never dropped.

Worker status values: ACTIVE, PENDING, PENDING\_REVIEW, DOCS\_EXPIRED, ON\_HOLD, SUSPENDED, TERMINATED.

**JobAdder (leads, off until approved).** OAuth 2.0 via id.jobadder.com, API at api.jobadder.com/v2, read-only scopes plus `offline_access`. Refresh tokens change on every refresh and expire after two weeks unused, so store the current refresh token in a locked table that only backend functions can read, and refresh it daily. Read candidates (name, phone, postcode, role interest). Never write back.

**JobAdder import mode (no API).** The JobAdder adapter has four modes: off (default), import, demo and live. In **import** mode Shift Matcher makes no JobAdder API calls. Instead, an admin uploads a JobAdder Candidates export (CSV or XLSX) on Data status.

- **Read in the browser.** The file is parsed in the browser. Only the kept columns go any further. The raw file is never uploaded, stored or logged, and error messages never include its contents.
- **Kept columns only:** Candidate ID, First Name, Last Name, Mobile (falls back to Phone), Suburb, State, Postcode, Ideal Position, Current Position, Status, Date Updated, and Work rights in Australia (as a short card label). Every other column is never read, including Email, Other Email, Address 1/2, Date of Birth, Emergency Contact/Phone, salaries and Last Note.
- **Status:** import Active, Active - Interviewing and Placed (Temp) (labelled "Placed (Temp) – check the Signature Staff App"). Inactive only when `jobadder_include_inactive` is on (default off). Never Under offer, Placed (Perm) or Placed (Contract). **Do Not Contact is never imported or stored, and this can't be changed.**
- **Role:** Ideal Position is free text, mapped to role families by keyword (lists editable in Settings next to the Boolean templates), falling back to Current Position. Unmatched means role unknown: kept, counted on Data status, never shown on shift pages. Cards show the candidate's own Ideal Position text.
- **Region** from Postcode via the table in Ranking, with Suburb as the fallback. Anyone outside Queensland is skipped. Anyone whose mobile matches a worker in the Signature Staff App is skipped.
- **Preview before saving:** rows read, Queensland leads, skipped as already in the Signature Staff App, skipped by status (including Do Not Contact), skipped as not in Queensland, and no role matched.
- **Re-importing** replaces the previous import. Leads keep `ja-<Candidate ID>`, so offers still match. Data status shows the export date and its age, with a warning over 14 days.
- **On shift pages,** leads appear under Needs onboarding with "Sign up in the Signature Staff App" and "Approval by Signature Staff", their JobAdder status, Ideal Position and work rights.

**Sync.** The roster read is slow and can time out, so never run it while someone waits on a page.

1. A scheduled backend job runs at 6:00am and 2:00pm Brisbane time: Lovable Cloud calls `POST /api/public/cron/sync` (cron `0 20,4 * * *` UTC) with the project's cron secret. Admins can also run it with Refresh now. For each role with an open shift it pages `findWorkers` (ACTIVE, then PENDING / PENDING\_REVIEW), fetches details only for workers not yet cached or older than 7 days, reads tenant history (90 days back, 14 days ahead), then JobAdder candidates if switched on.
2. Each run writes a sync\_runs row: source, start and finish times, rows read, error.
3. When a shift page opens, refresh just that shift's status and the tenant bookings from 24 hours before to 24 hours after it (one `listShiftsForTenant` call). Drop the shift if it's no longer unfilled.
4. Show "Shifts refreshed 4 min ago · Staff refreshed 6:02am · JobAdder off" at the top of every page, and a "Refresh now" button for admins.
5. Each outside call times out after 45 seconds. On failure keep the last good data, mark it stale and show which source failed.

## Data model

Keep the minimum about each person: name, phone, postcode, suburb and region. Never store full street addresses, document files or emails. Turn on row-level security for every table: only signed-in invited users can read, and only admins (Jack, Stacey, Lorena, Recruit Assist) can write flags, clearances and settings.

| Table | Columns | Notes |
| --- | --- | --- |
| shifts | job\_id, role, classification\_id, client\_id, client\_name, site\_id, site\_name, site\_postcode, region, start\_at, end\_at, needed, status, refreshed\_at | Synced |
| sites | site\_id, name, postcode, region, region\_set\_by | Seeded from the known venue list (business addresses only); admins set a region for unknown venues on Data status |
| workers | worker\_id, source (app or jobadder), first\_name, last\_name, phone, postcode, suburb, region, status, classification\_ids, rating, onboarding\_pct, onboarding\_steps, refreshed\_at | Synced |
| bookings | worker\_id, job\_id, client\_id, client\_name, site\_id, classification\_id, start\_at, end\_at, region | Synced, filled and completed shifts |
| favourites | worker\_id, client\_id | From isFavourite |
| audit\_flags | id, worker\_id, issue (NSW competency card, Victorian RSA, Unaccredited provider, Other), note, active, flagged\_by, flagged\_at | Admin-edited. "Unaccredited provider" covers Crystal Brook Campus food safety |
| clearances | worker\_id, ccc\_cleared, rsa\_or\_rmlv\_expiry, note, updated\_by, updated\_at | Admin-edited |
| offers | id, job\_id, worker\_id, offered\_by, offered\_at, status (offered, accepted, declined, lapsed) | Created by the Offered tick |
| jobadder\_auth | refresh\_token, updated\_at | Backend only, no client access |
| sync\_runs | id, source, started\_at, finished\_at, rows\_read, ok, error | Data age display |
| app\_settings | key, value | Rule numbers below, editable by admins |
| app\_users | user\_id, name, roles (admin, sender, tester) | Who can edit and who can copy texts |

Default app\_settings: `min_gap_hours` = 8, `max_paid_hours` = 12, `max_span_hours` = 16, `break_after_hours` = 6, `break_minutes` = 30, `split_across_venues` = same\_region, `offer_hold_hours` = 24, `top_ready` = 10 (how many show before Show all; never a cap), `pending_min_onboarding_pct` = 100, `exclude_name_pattern` = `\b(placeholder|test)\b`, plus one Boolean template and one JobAdder keyword list per role family (chef, cook, steward, F&B, housekeeping, labour, exhibitions), and `jobadder_include_inactive` = false.

An offer counts as a booking while its status is offered and it's younger than `offer_hold_hours`, after which it lapses.

## Eligibility rules

Document status in the Signature Staff App is not used, because almost every document shows as pending. The worker's overall approved status is the gate instead, backed by the manual audit. Check each candidate in this order and stop at the first rule that places them.

0. **Placeholder or test record** (name matches `exclude_name_pattern`, whole words only, so a surname like "Testa" is kept) → left out entirely.
1. **Active audit flag** (NSW competency card, Victorian RSA, unaccredited provider such as Crystal Brook Campus food safety, or Other) → **Not eligible**, whatever their status. Reason shows the issue and who flagged it.
2. **Status DOCS\_EXPIRED, ON\_HOLD, SUSPENDED or TERMINATED** → **Not eligible**, reason "Status: on hold" (and so on).
3. **Doesn't hold the shift's role** (classification\_id not in classification\_ids) → left out entirely, not listed.
4. **Wrong region** (see Ranking) → left out entirely.
5. **Working-hours rules fail**, including against active offers → **Not eligible**, with the specific reason (next section).
6. **Status PENDING or PENDING\_REVIEW**, or a JobAdder candidate whose role interest matches → **Needs onboarding**, with the exact missing steps from the onboarding blockers (`getWorkerOnboardingSummary`), then "Approval by Signature Staff". All pending are listed: those at `pending_min_onboarding_pct` or more first, then the rest by onboarding % (highest first). Contract status and tracker doc verdicts are not imported yet; they show only if the onboarding summary lists them.
7. **Convention Centre shift** (Cairns or Townsville Entertainment & Convention Centre): being approved in the Signature Staff App counts as the document check (the app verifies RSA and food safety before approval), so approved staff are **Ready to book**; pending sign-ups stay under Needs onboarding until approved. No manual tick is needed.
8. **Licensed shift** (role name contains bar, bartender, waiter, waitress, food and beverage, F&B, runner, gaming, bottle, banquet, function or sommelier) and `rsa_or_rmlv_expiry` is set and in the past → **Not eligible**, reason "RSA or RMLV expired on 3 Oct 2026". A blank expiry is allowed; show a small "RSA expiry not recorded" note on the card.
9. **Status ACTIVE** and everything above passed → **Ready to book**.

**Chefs on non-chef shifts.** A worker holding any chef classification (name contains chef, sous, commis or cook) who also holds a non-chef shift's role is still listed. They sort after non-chefs in their group, with the note "Also a chef".

A current RMLV stands in for an RSA. Accepted food safety courses (DoFoodSafely, I'M ALERT and other accredited courses) need no checks here, since the audit flags cover bad ones.

## Working-hours rules

Staff can work up to 12 paid hours in a day, within a 16-hour span. Separate shifts need at least 8 hours between them. Splits (two parts of the same working day) are allowed inside those limits. Any shift over 6 hours includes a 30-minute unpaid break.

Implement this as one pure, unit-tested function `checkHours(candidateShift, existingBookings, settings)` that returns ok or a reason. Existing bookings are the worker's filled shifts plus active offers, from 24 hours before to 24 hours after the candidate shift.

1. **Paid hours** of any shift = its length, minus 0.5 if the length is over 6 hours. A 6-hour shift has no break; a 6.5-hour shift pays 6.
2. Put the candidate shift with the existing bookings and sort by start time.
3. **Overlap:** if the candidate shift overlaps any booking → fail, "Already booked: Sheraton, Fri 1:30pm–9:30pm".
4. **Group into working days:** walk the sorted list. A gap under 8 hours joins the next shift to the same working day. A gap of 8 hours or more starts a new working day, with no further check between them.
5. Find the working day that contains the candidate shift and check it:
   - **Span** (first start to last end) over 16 hours → fail, "Span would be 17.5h (max 16h)".
   - **Paid hours** total over 12 → fail, "Would work 13.5h (max 12h)".
   - **Venues:** if parts of the day are at different venues in different regions → fail, "Split across Cairns and Port Douglas".
6. Otherwise pass. If the working day has more than one part, show the note "Split shift with Oaks, 9am–12pm" on the card.

**Offers across shifts.** Ticking "Offered" on one shift creates an offer row. From then on, that offer counts as a booking for every other shift's check until it lapses or is marked declined. So one person can be offered both Arcadia CDP shifts, because together they pass, but not two shifts that together break the rules.

**Worked examples** (all must pass as unit tests):

| Shifts in the working day | Paid hours | Span | Result |
| --- | --- | --- | --- |
| 10:30am–3pm + 5pm–8pm (Arcadia CDP) | 4.5 + 3 = 7.5 | 9.5h | Pass, split shift |
| 9am–12pm + 1:30pm–9:30pm | 3 + 7.5 = 10.5 | 12.5h | Pass, split shift |
| 6am–2pm + 4pm–10pm | 7.5 + 6 = 13.5 | 16h | Fail, over 12h paid |
| 7am–11am + 4pm–11:30pm | 4 + 7 = 11 | 16.5h | Fail, span over 16h |
| 4pm–11pm, then 6am–2pm next day | 6.5 + 7.5 | 22h | Fail, 7h gap joins them and the span is over 16h |
| 4pm–10pm, then 6am–2pm next day | Separate days | 8h gap | Pass |
| 11am–8:45pm alone (Rainforestation) | 9.25 | 9.75h | Pass |

## Ranking

Everyone who qualifies is listed; the list is **never capped**. Show the first `top_ready` (10), with **Show all (N)** for the rest, and every card can be offered.

Under the Shift detail header, show the **pool-count line**: "22 approved Chef de Partie staff: 14 in Port Douglas · 6 from Cairns (travel) · 2 location unknown".

**Sort order of Ready to book** (each step only breaks ties in the one before):

1. **Region group:** locals, then travel, then Location unknown.
2. **Chefs last:** on a non-chef shift, chef-holding workers after everyone else in the group (see Eligibility).
3. **Venue tier:** worked at this exact venue (site), then worked for this client at another site, then neither.
4. **Port Douglas history** (Port Douglas shifts only): has worked a Port Douglas or Mossman shift before.
5. **Points score** (below), then name.

**Regions by postcode** (fall back to suburb names when the postcode is missing; no postcode or suburb → "Location unknown"):

| Region | Postcodes |
| --- | --- |
| Port Douglas | 4873, 4877 |
| Cairns | 4861 (Babinda), 4865, 4868–4870, 4878, 4879, 4881 (Kuranda) |
| Tablelands | 4872, 4880, 4882–4888 |
| Cassowary Coast | 4849–4860 |
| Cooktown | 4871, 4895 |
| Townsville (includes Magnetic Island) | 4810–4819 |
| Elsewhere | Anything else, including Weipa (4874), Thursday Island (4875) and Bamaga (4876) |

**Travel tiers by the shift's region:**

| Shift region | Locals | Travel | Left out |
| --- | --- | --- | --- |
| Port Douglas | Port Douglas | Cairns, flagged "Client pays 2hr travel" | Everyone else |
| Cairns | Cairns | Port Douglas, Tablelands, Cassowary Coast, marked "Travel" (no client charge note) | Cooktown, Townsville, Elsewhere |
| Cooktown | Cooktown | Cairns, Port Douglas, Tablelands, Cassowary Coast, marked "Travel" | Townsville, Elsewhere |
| Tablelands, Cassowary Coast | Locals | Cairns, marked "Travel" | Everyone else |
| Townsville | Townsville | None | Everyone else |

**Venue region** comes from the `sites` table, else the site's postcode or suburb from `getSiteDetails`, else a guess from the client and site name. If it's still unknown, the shift shows "Venue region unknown – set it in Data status" and everyone in the role is listed under Location unknown.

Location unknown never drops anyone: those people go in their own "Location unknown" group at the end of Ready to book.

**Points score** (higher first):

- 4 points per past shift at this client (max 10 shifts)
- 1.5 points per past shift in this role anywhere (max 10)
- 3 points if they worked in the last 30 days, 1 point if in the last 90
- Their rating (0 to 5)
- 3 points if they're a favourite of this client
- Reliability: 0 for now. Leave a `reliabilityPenalty(worker)` hook returning 0, ready for no-show and dropout data later, weighted to recent events.

Anyone with no shift in 90 days is labelled "Dormant" but still shown.

**Visible reasons per card,** so it's clear why each person ranks where they do. A one-line reason of up to four parts joined by " · ":

- region fit: "Port Douglas local", "From Cairns (travel)" or "Location unknown";
- history: "6 shifts at this venue, last 1 Nov", or "3 shifts for this client, last 20 Oct", or "2 past Cook shifts";
- recency: "worked 12 days ago" or "Dormant";
- "client favourite" when it applies.

The card's flags then show availability ("No clash", or the split-shift note), travel ("Client pays 2hr travel" or "Travel"), "Also a chef", and "RSA expiry not recorded".

## Screens

Design for a phone first (about 380px wide), with large tap targets, then let it widen to a centred column on desktop. Use Signature Staff branding, taken from the Signature Staff App landing page (app.signaturestaff.com.au): the Signature Staff logo, navy #0a1f44 and sky blue #49aade as CSS variables, Barlow for text and Barlow Condensed for headings. Buttons on sky blue use navy text, since white on sky blue is too faint to read (2.6:1). Support light and dark mode.

1. **Shifts.** A toggle for Next 72 hours / Next 7 days. Shifts that have already started are skipped. Identical jobs (same client, site, role, start and end) are grouped into one card, and "short N" is the sum of workers required. Shifts are grouped by day, each showing start time large, length, role, client, and chips for region, "Starts in 5h", "Short 2", the pool count ("12 ready") and "Convention Centre". Every unfilled role is shown, labour and trades included.
2. **Shift detail.** Header "Role · Property · When", e.g. "Kitchen Steward · Sheraton Grand Mirage · Thu 5 Nov, 7:00am–3:00pm", with site, region and "Short N" under it, "includes 30-min unpaid break" when over 6 hours, and the pool-count line. Then three streams, in this order:
   - **1 Ready to book:** ranked cards with number, name, phone, suburb, the visible reasons, flags, the draft text with a Copy button (and, on phones, a Text button), and an **Offered** tick. The first `top_ready` show, then **Show all (N)**. For Port Douglas shifts, locals come first, then a "Cairns, client pays 2hr travel" sub-group; travellers on other shifts sit under "Travel". Location unknown comes last, uncapped.
   - **2 Needs onboarding:** name, phone, where they're up to ("Signing up, 100% done" or "Approved, needs Convention Centre check"), the exact blockers, and the "finish your onboarding to claim this shift" draft text. Those at 100% first.
   - **3 Recruit copy:** the job brief and the Boolean search string, each with a Copy button.
   - **Not eligible:** collapsed by default, each with its reason.
   - At the bottom: **Copy top 10 texts**, **Download texts (CSV)** and **Refresh**.
3. **Offers.** Today's and tomorrow's offers, grouped by shift, with buttons to mark accepted, declined or lapsed. Accepted just records it; booking still happens in the Signature Staff App. The Offered tick replaces the old page's per-browser ticks.
4. **Audit and clearances** (admins). Search a worker by name. Add or end an audit flag (issue, note). "Unaccredited provider" has the hint "e.g. Crystal Brook Campus food safety". Tick Convention Centre cleared. Set the RSA or RMLV expiry date. Every change records who and when.
5. **Data status** (admins). The last sync run per source, rows read, any error, and Refresh now. A switch per source: demo, live or off (JobAdder also has import). **JobAdder import:** upload, preview, save, export date and age (warning over 14 days), and how many leads have no role. **Address lookup:** how many workers have no postcode or suburb. **Venue regions:** every venue with no known region, with a picker so an admin can set one.
6. **Settings** (admins). The app\_settings numbers with plain labels, the excluded-name pattern, the pending onboarding threshold, the Boolean template and JobAdder keywords for each role family, and whether to import Inactive JobAdder candidates.

Empty and error states give the next step in plain words, e.g. "No unfilled hospitality or housekeeping shifts in the next 72 hours" or "Staff data is from 6:02am; the Signature Staff App didn't answer at 2:00pm. Try Refresh now."

## Texts, CSV and privacy

Texts are drafts only. The app never sends SMS or email.

**Tap to text (phones):** each card a sender can copy also has a **Text** button. It is an `sms:` link that opens the phone's Messages app with the worker's number in To (Australian mobiles as +61) and the draft already filled in. It never sends: the person checks the text and presses Send themselves. It doesn't tick Offered. It shows only where touch is the main input (phones and tablets); on computers, Copy stays. There is no Text button for a card with no phone number, and no group text: one person at a time. Use the person's first name only (the first word of their first name).

**Ready to book:**

> Hi Kit, it's Signature Staff. We have a Kitchen Steward shift at Sheraton Grand Mirage on Thu 5 Nov, 7:00am–3:00pm (includes a 30-min unpaid break). Would you like it? Reply YES and we'll confirm.

Leave out the break part for shifts of 6 hours or less.

**Needs onboarding:**

> Hi Rory, it's Signature Staff. We have a Kitchen Steward shift at Sheraton Grand Mirage on Thu 5 Nov, 7:00am–3:00pm. Finish your onboarding to claim this shift: please sign your contract and upload your RSA in the Signature Staff App. Reply here if you need a hand.

Use the missing steps for the middle part, or "please finish your profile in the Signature Staff App" when none are listed. Never "we'll book you in".

**CSV download** per shift, named `texts-kitchen-steward-2026-11-05.csv`, with columns Group, Name, Phone, Text. It covers the top 10 Ready to book and everyone in Needs onboarding.

**Who can copy:** staff texts and the CSV are for senders only (Jack, Stacey and Lorena) when the data is live. In demo mode testers may copy them too.

## Recruit copy

Copy text only; no JobAdder API is needed for go-live. The JobAdder adapter and its leads stay optional and off by default.

**Job brief** (pay left blank for the sender to fill in):

> Chef de Partie – Sheraton Grand Mirage, Port Douglas
> Thu 5 Nov, 7:00am–3:00pm (8h, includes a 30-min unpaid break)
> Short 2. Casual via Signature Staff.
> Pay: \_\_\_

**Boolean search,** from the role family's template with the location clause swapped for the shift's region:

| Family (role name contains) | Template |
| --- | --- |
| exhibitions (exhib) | ("general hand" OR "event crew" OR "exhibition" OR "bump in") AND {location} |
| chef (chef, sous, commis) | ("chef de partie" OR "CDP" OR "sous chef" OR "commis chef" OR cook) AND {location} |
| cook | ("cook" OR "catering assistant" OR "kitchen hand" OR canteen) AND {location} |
| steward (steward, kitchen hand) | ("kitchen steward" OR "kitchen hand" OR dishwasher OR "marine steward" OR "camp attendant") AND {location} |
| F&B (f&b, food and beverage, bar, wait) | ("food and beverage" OR "F&B" OR waiter OR waitress OR "wait staff" OR bartender) AND {location} |
| housekeeping (housekeep, room attendant, cleaner) | (housekeeper OR "room attendant" OR "housekeeping attendant" OR cleaner) AND {location} |
| labour (labour) | ("labourer" OR "general hand" OR "event crew" OR "trade assistant") AND {location} |
| anything else | ("{role}") AND {location} |

| Region | {location} |
| --- | --- |
| Cairns | (Cairns OR "Far North") |
| Port Douglas | ("Port Douglas" OR Mossman OR Cairns) |
| Tablelands | (Atherton OR Mareeba OR Tablelands) |
| Cassowary Coast | (Innisfail OR Tully OR "Mission Beach") |
| Cooktown | (Cooktown OR "Cape York") |
| Townsville | (Townsville OR "Magnetic Island") |
| Unknown or Elsewhere | (Cairns OR "Far North") |

Admins can edit each family's template in Settings.

**Privacy:**

- Invite-only publishing; no page or function works without sign-in.
- Row-level security on every table, as set out in the data model.
- No full addresses, document files or emails stored. Postcode, suburb and region only.
- No candidate data in logs, analytics or error messages.
- No AI features inside the app (they would use AI credits and send candidate data to a model).

## Test cases

Seed demo mode with these people and shifts, and add an automated test for each row. All names and phone numbers in the seed are made up; no real candidate data goes in code or tests. The build is done when all rows pass in demo mode.

| # | Setup | Expected |
| --- | --- | --- |
| 1 | Alice Fairweather: ACTIVE, audit flag "NSW competency card" | Never Ready; Not eligible with that reason |
| 2 | Bianca Holloway: ACTIVE, audit flag "NSW competency card" | Never Ready; Not eligible |
| 3 | Cora Pennington: ACTIVE, audit flag "Victorian RSA" | Never Ready; Not eligible |
| 4 | Arcadia Village Hotel (Townsville), Chef de Partie, Thu 5 Nov 10:30am–3pm and 5pm–8pm, both unfilled | One person can be Ready for both; after ticking Offered on one, they stay Ready for the other with "Split shift" |
| 5 | Arcadia CDP top picks | Townsville staff only: Milo Hartigan, Arlo Kettering, Juno Calloway in the top 3; no Cairns or Port Douglas staff listed |
| 6 | Iris Montgomery: booked Sheraton (Port Douglas) Fri 1:30pm–9:30pm; Oaks Port Douglas housekeeping Fri 9am–12pm | Ready for Oaks with "Split shift with Sheraton" (10.5h paid, 12.5h span) |
| 7 | Same as 6, but the Sheraton booking runs 1:30pm–11:30pm | Not eligible: "Would work 12.5h (max 12h)". The 14.5h span on its own would be fine |
| 8 | Worker booked Cairns Thu 4pm–11pm; candidate shift Fri 6am–2pm | Not eligible: span over 16h |
| 9 | Oaks Port Douglas housekeeping | Order: Otis Blackwood, Jasper Thorne, Maisie Lockhart, then Jemima Ashdown; Port Douglas locals before any Cairns staff; Cairns staff carry "Client pays 2hr travel" |
| 10 | Sheraton Kitchen Steward Thu 5 Nov, then filled by Ada Pemberton | Drops off the shift list after refresh, and the shift page says it's filled |
| 11 | Convention Centre shift; ACTIVE workers with and without a ccc\_cleared tick | Both Ready, no document-check note |
| 12 | Licensed bar shift; worker with RSA expiry 3 Oct 2026 | Not eligible: "RSA or RMLV expired on 3 Oct 2026" |
| 13 | PENDING worker with the role, 64% onboarded, missing food safety certificate | Needs onboarding with "Upload: Food Safety Certificate" and "Approval by Signature Staff" |
| 14 | Worker with no postcode or suburb | Shown under "Location unknown" at the end of Ready, not dropped |
| 15 | All texts and CSVs | No "zrec" anywhere; nothing sent; no writes outside the app's own tables |
| 16 | Signature Staff App adapter times out | Last good data stays visible, marked stale with the time, and the source shows as failed on Data status |
| 17 | Stacey's chef case: a Port Douglas Chef de Partie shift with 14 qualifying approved chefs | All 14 are reachable (10 visible + Show all (4)), the pool-count line says 14, and the chef ranked 12th can be ticked Offered |
| 18 | Port Douglas shift with Port Douglas, Mossman, Cairns and Townsville staff in the role | Every Port Douglas / Mossman local is listed before any Cairns worker; Cairns workers carry "Client pays 2hr travel"; Townsville workers are absent |
| 19 | PENDING worker at 100% with blockers "Contract not signed" and "Upload: RSA" | Needs onboarding shows both, plus "Approval by Signature Staff", and the "finish your onboarding to claim this shift" draft |
| 20 | Every Shift detail | A non-empty Boolean string containing the job's region (a Townsville chef shift contains "Townsville") and a job brief, both with working Copy buttons |
| 21 | Rendered HTML of every screen, all texts, the CSV and error states | The string "zrec" (any case) appears nowhere |
| 22 | Adapters | The Signature Staff App and JobAdder adapters expose and call only the read operations in Data sources; any other operation name throws |

Also tested: a non-chef shift never lists a worker who holds only chef roles, and lists chef-holding workers after the others with "Also a chef"; placeholder and test names never appear; identical jobs group into one card with the right "short N"; shifts already started are skipped; the break text appears only over 6 hours; the postcode table, including Babinda, Cooktown and Weipa; Cairns shifts mark Tablelands and Cassowary Coast staff "Travel" with no charge note.

JobAdder import (made-up sample file only, `src/test/fixtures/jobadder-sample.csv`): only the kept columns survive; a Do Not Contact row is never imported, even with Inactive switched on; a New South Wales row, a mobile already in the Signature Staff App and Under offer / Placed (Perm) / Placed (Contract) rows are skipped; an unmatched role is kept but never shown on a shift; the preview counts are right; re-importing replaces the previous import; the export-age warning shows over 14 days; XLSX files (stored and compressed) read the same as CSV; nothing is sent over the network or logged.

## Out of scope

Don't build these in v1:

- Sending SMS or email, or any write to the Signature Staff App or JobAdder (booking, status changes, messages)
- Payroll, pay rates or charges
- Client-facing views
- Labour and trade roles beyond hiding them from the list
- AI features inside the app

Build order, to keep credits low: the data model and demo seed first, then `checkHours` and the eligibility rules with their unit tests, then the Shifts and Shift detail screens, then Offers, Audit and clearances, Data status and Settings, and the live adapters last, switched off.

## Build status (6 Nov 2026)

- **Database:** `docs/database.sql` applied by Gary in Lovable Cloud (12 tables, 17 access rules, 6 venues, 13 settings). `docs/database-v2.sql` also applied (6 Nov): the sign-in access rule (Jack, Stacey and Lorena as admin + sender), admin role changes, offer deletes and the JobAdder import columns.
- **Done:** email-link sign-in (Signature Staff addresses only), the People page, all screens reading and writing the database under each person's own access, the 6am/2pm sync route (`/api/public/cron/sync`) and admin Refresh now, and JobAdder imports saved to `workers` (kept columns only). In demo mode the database is filled from the built-in demo data at the demo clock (Wed 4 Nov 2026, 12:00pm), so tests 1–22 can be checked in the preview (an admin presses Refresh now once to fill it). Switching Data status from Demo to Live asks first, then clears the demo shifts, staff and offers. Without Lovable Cloud (local copies and the automated tests), the app falls back to browser-only demo data with a "viewing as" switch.
- **Secrets (Lovable Cloud > Secrets, added by Jack):** `SIGNATURE_STAFF_API_KEY` = the read-only key; `SIGNATURE_STAFF_TRANSPORT` = `mcp` if the key is for the MCP endpoint (`https://api.insta-agency.com/mcp`, the default address) or `rest` for a REST API; `SIGNATURE_STAFF_BASE_URL` only for REST, or if the MCP address differs.
- **Still to do:** ask Rahul to confirm `exposePIIViaMCP` is on for the key's account: without it `getWorkerDetails` returns no address, so every worker shows as Location unknown and region matching can't work; schedule `/api/public/cron/sync` in Lovable Cloud; check sign-in email links and the redirect list; switch Data status to Live once Jack says go; check the live adapter's argument names (`findWorkers` paging, `listShiftsForTenant`) against the real system.


This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/acca4545-407e-49eb-9688-0369f82729c7).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
