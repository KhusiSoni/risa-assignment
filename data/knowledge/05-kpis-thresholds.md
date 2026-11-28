# KPIs, leading indicators & scale/change/stop thresholds (Slide 3)

Thresholds come from 2025 baselines (external people only): show-up (register→attend) 68.8% overall and 75–86% in the peer-led channels, cancellations 6.5%, session→registration 11.4%, channel cost ₹69–337 per attendee. The cost bands are the same ones the dashboard uses to label each campaign: **Efficient under ₹120, Watch ₹120–250, Costly over ₹250**.

## Leading indicators (first two weeks, before attendance is known)
- **Daily registrations vs plan.** The base needs ~3,501 registrations over a 12-week runway, about **42 a day**; 2025 averaged ~35 a day (2,800 over 81 days). Watch the 7-day run rate by channel.
- **Show-up proxies:** share confirming within 48 hours; cancellation rate against 2025's 6.5%.
- **Per-channel cost per registration** — leading proxy for cost per attendee (at a 50% show-up rate, cost per attendee ≈ 2 × cost per registration).
- **Referral coefficient** (admitted referrals per registrant) and **group registrations per college** for the two double-down bets.

## Scale / change / stop by bet
| Bet | Critical variable · biggest risk | Early signal | Scale | Change | Stop | Action |
|---|---|---|---|---|---|---|
| Every bet (pace) | Daily registrations vs plan | 7-day run rate as a share of plan | > 110% of plan | 80–100% | < 80% for 7 days | Above plan: release stretch budget early. Below 80%: push referrals and colleges, not paid impressions. |
| 1 Referral engine | Admitted referrals per registrant · fake or self-referrals | Invites sent per registrant in week 1; invite→registration rate | > 0.4 | 0.2–0.4 | < 0.15 after 3 weeks | Scale: open to all registrants, add a reward tier. Change: swap the reward. Stop: move budget to college partnerships. |
| 2 College blitz | Group registrations per college · exam clashes, clubs not following through | Days from signed agreement to first group registration (aim < 7) | ≥ 40 per college and show-up ≥ 80% | 20–40 | < 20 after 3 weeks | Copy the best college's club playbook; drop a college under 20 and move its ambassador. |
| 3 Search and community | Session→registration rate · message fatigue, opt-outs | Organic sessions weeks 2–4; opt-outs per message | ≥ 11.4% (2025 rate) | 8–11.4% | > 2% opt-outs per send | Change: rewrite the page and button. Stop: pause community sends, keep search. |
| 4 Show-up guarantee | Register→attend · extra steps put people off registering | Share confirming within 48h; cancellations vs 6.5% | > 80% show-up, < 5% cancelling | 5–8% cancelling | < 60% show-up | Add a reminder three days out; below 60% the leak is logistics, so stop adding spend until fixed. |
| 5 Paid social and creators (stretch only) | Cost per verified attendee · low-intent clicks (50% show-up in 2025) | Cost per registration (×2 ≈ cost per attendee) | < ₹120 | ₹120–250 | > ₹250 for 2 weeks | Change: new creative or audience. Stop: pause and move money to the best channel under ₹120. |

## Actions when performance changes
- A channel crosses ₹250 per attendee for 2 weeks → pause it and move budget to the best sub-₹120 channel.
- Register→attend falls below 60% → the problem is the register→attend step (reminders, logistics), not acquisition; stop scaling spend until fixed.
- Daily run rate below 80% of plan for 7 days → trigger the referral engine and a partnership push rather than buying more paid impressions.

## How the Growth Center runs this loop
1. **Detect:** the Overview shows projected attendees against the base and stretch targets, a scale / change / stop badge for every bet (from the thresholds above, computed in the v_bet_signals view), and each campaign's pace and projection against its target. Editing a campaign, or one of its signal inputs, recomputes everything.
2. **Diagnose:** the AI Analyst runs read-only SQL on live data (including v_campaign_progress and v_bet_signals), pulls these thresholds from the strategy notes and shows its queries; when the data can't answer, it says what's missing.
3. **Act:** the Analyst drafts the fix (e.g. "Pause community sends and rewrite the invite", owned by Community groups' owner) as a task or campaign change; nothing is written until the owner approves, then it lands on the task board with an owner and due date.

See 07-plan-2026.md for the 2026 campaign plan, how projections are computed, and the pre-event proxies used for bets 4 and 5.
