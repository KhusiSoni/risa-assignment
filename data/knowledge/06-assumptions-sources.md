# Assumptions vs sourced facts, and data provenance

## Sourced facts (from the provided Attendee dataset — CampusFest 2025)
The full dataset is loaded into the app's src_* tables, so any figure below can be re-derived with SQL.
- The funnel, external people only: 1,029,015 impressions → 24,645 landing sessions → 5,548 registration starts → 3,625 identified people → 2,800 registrants → 1,925 registered attendees, plus 125 walk-ins = 2,050 verified external visitors.
- Per-channel net spend, registrants and verified attendees; ₹142 per campaign-attributed attendee (₹134 per verified visitor including walk-ins); register→attend 68.8%.
- Registration status mix (latest version per registration): 2,500 confirmed, 183 cancelled, 88 waitlisted, 29 interested.
- Official goals: launch plan 1,800 unique visitors / 2,800 registrations / 3,200 identified people / ₹2,40,000; revised plan (15 Mar 2025) 2,200 / 3,200 / 3,600 / ₹3,00,000.
- Daily impressions, spend, registration starts and registrations; identified engagement (page visits, brochure downloads, nurture emails, 229 opt-outs); check-in events with result, verification and source.

## Assumptions (clearly not from the data)
- **City = Mumbai** and the **next edition = 2026**. The dataset event is fictional and city-agnostic.
- **Base/stretch targets** (2,810 / 3,958 ≈ 4,000) from a greedy allocation model: marginal cost per attendee rises linearly to 2× at each channel's cap (referrals 3×, partnerships and community 2.2×, ambassadors 2×, organic search 1.8× their 2025 attendees), with channel costs 10% (base) / 20% (stretch) below 2025.
- **Venue capacity ~5,000/day** — used to show the stretch fits within seats.
- Channel scale headroom, and each channel's register→attend rate holding as budget shifts.
- Audience pool sizes (partner colleges ~60,000; Mumbai University ~7 lakh, from Careers360 and Times Higher Education; Mood Indigo footfall from IIT Bombay).

## Data handling rules (from the dataset's own guidance, applied in SQL views)
- Remove repeated source IDs (import retries): 2 daily marketing rows, 4 status versions and 20 check-in records were exact copies. A new registration or status version is not a new person.
- Attendance = distinct external people with an admitted **and** verified check-in. Pending/unverified or denied records do not count; one person can have several admission events.
- Internal, staff and test people (40 admitted, 40 registered) never count toward goals.
- Use the latest status version per registration; for a past date, use the latest version effective by the end of that day (IST), so no later outcome leaks into an earlier snapshot.
- Campaign impressions, clicks, reach and sessions are anonymous event counts, not unique people; summed reach does not prove incremental attendance.
- Spend is whole INR, net of credits (hence occasional negative daily values). An empty campaign means unattributed, not zero acquisition cost.

## Corrections
An earlier version counted the 40 internal/staff/test attendees and 40 internal staff registrations (which sat in Organic Search), and double-counted 2 duplicate daily marketing rows. The corrected figures above replace 2,090 attendees, 2,840 registrations, ₹131 per attendee and the 73.6% show-up rate. Re-running the model on the corrected baseline moved the targets from 2,846 / 3,994 to 2,810 / 3,958.

When the analyst cannot support a claim from the above, it says so and names what's missing.
