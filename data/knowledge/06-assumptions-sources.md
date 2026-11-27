# Assumptions vs sourced facts, and data provenance

## Sourced facts (from the provided Attendee dataset — CampusFest 2025)
- The full funnel: 1,032,918 impressions → 2,840 registrations → 2,090 admitted attendees.
- Per-channel spend, registrations and attendees (de-duplicated person-level records); blended CAC ₹131; register→attend 73.6%.
- Registration status mix (confirmed/cancelled/waitlisted/interested) and the daily impression/spend/registration series.

## Assumptions (clearly not from the data)
- **City = Mumbai** and the **next edition = 2026**. The dataset event is fictional and city-agnostic.
- **Base/stretch targets** (2,850 / 4,000) from a greedy allocation model with a diminishing-returns curve (marginal CAC → 2× at channel saturation) and per-channel scale caps (referrals up to 3×, paid capped tighter).
- **Venue capacity ~5,000/day** — used to show the stretch fits within seats.
- Channel scale headroom and the register→attend rates holding as budget shifts.

## Data handling notes (from the dataset's own guidance)
- De-duplicate repeated source IDs (import retries). A new registration or status version is not a new person.
- Use the latest eligible full-state history version per entity; no later outcome leaks into an earlier snapshot.
- Campaign reach/impressions are anonymous session counts, not unique identified people; summed reach does not prove incremental attendance.
- Spend is whole INR, net posted debits less credits (hence occasional negative daily values from credits/refunds).

When the analyst cannot support a claim from the above, it says so and names what's missing.
