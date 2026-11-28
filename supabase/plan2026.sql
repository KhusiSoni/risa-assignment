-- CampusFest Growth Center — 2026 plan, progress and scale/change/stop signals
-- Run AFTER schema.sql and BEFORE seed.sql (seed fills the new columns). Safe to re-run;
-- on an existing database, run it and then reset the data (Campaigns page) or re-run seed.sql.
--
-- The `campaigns` table holds the 2026 plan (the five bets as campaigns, with
-- the model's budgets and targets) and actuals to date. The 2026 actuals are
-- SIMULATED for demonstration (a snapshot part-way through the runway); the
-- 2025 figures in src_* are sourced facts. plan_meta holds the timeline.
-- The two views compute pace, projections and scale / change / stop status
-- once, in SQL, so the dashboard, the Campaigns page and the AI analyst agree.

-- ---------------------------------------------------------------- columns
alter table campaigns
  add column if not exists bet                  smallint,                      -- 1..5 = the five bets on slide 2
  add column if not exists target_registrations integer not null default 0,    -- 2026 plan
  add column if not exists target_attendees     integer not null default 0,    -- 2026 plan (model output)
  add column if not exists show_up_rate         numeric(5,4) not null default 0.7, -- expected register->attend (2025 channel rate)
  add column if not exists start_date           date,
  add column if not exists end_date             date,
  add column if not exists reg_last_7d          integer not null default 0,    -- registrations in the 7 days to plan_meta.as_of
  add column if not exists sessions             integer not null default 0,    -- landing sessions to date (bet 3)
  add column if not exists colleges_signed      integer not null default 0,    -- bet 2
  add column if not exists group_registrations  integer not null default 0,    -- bet 2
  add column if not exists messages_sent        integer not null default 0,    -- community sends (bet 3)
  add column if not exists opt_outs             integer not null default 0,    -- bet 3
  add column if not exists confirmed_48h        integer not null default 0,    -- registrants who confirmed within 48h (bet 4, programme-wide)
  add column if not exists cancellations        integer not null default 0;    -- cancelled registrations (bet 4, programme-wide)

-- ---------------------------------------------------------------- timeline
create table if not exists plan_meta (
  id           int primary key default 1 check (id = 1),
  edition      text not null,
  city         text not null,
  runway_start date not null,
  runway_end   date not null,
  event_start  date not null,
  event_end    date not null,
  as_of        date not null,          -- the date the 2026 actuals describe
  simulated    boolean not null default true,
  note         text
);
alter table plan_meta enable row level security;

insert into plan_meta (id, edition, city, runway_start, runway_end, event_start, event_end, as_of, simulated, note)
values (1, 'CampusFest 2026', 'Mumbai', '2026-09-28', '2026-12-18', '2026-12-19', '2026-12-20', '2026-11-29', true,
        'Assumption: 12-week registration runway before a 19-20 Dec 2026 event. 2026 actuals are simulated for demonstration; 2025 figures are sourced from the provided dataset.')
on conflict (id) do update set
  edition = excluded.edition, city = excluded.city, runway_start = excluded.runway_start, runway_end = excluded.runway_end,
  event_start = excluded.event_start, event_end = excluded.event_end, as_of = excluded.as_of,
  simulated = excluded.simulated, note = excluded.note;

-- ---------------------------------------------------------------- per-campaign progress
-- Plan to date is linear over each campaign's own window. Projection = actual
-- registrations + the last-7-day run rate for the days left; projected
-- attendees = projected registrations x the channel's expected show-up rate.
drop view if exists v_bet_signals;
drop view if exists v_campaign_progress;

create view v_campaign_progress with (security_invoker = true) as
with m as (select runway_start, runway_end, as_of from plan_meta where id = 1),
w as (
  select c.*, coalesce(c.start_date, m.runway_start) as w_start, coalesce(c.end_date, m.runway_end) as w_end, m.as_of
  from campaigns c cross join m
),
d as (
  select w.*,
         greatest(0, least(as_of, w_end) - w_start + 1)        as days_elapsed,
         greatest(1, w_end - w_start + 1)                      as days_total,
         greatest(0, w_end - greatest(as_of, w_start - 1))     as days_left,
         target_registrations::numeric * 7 / greatest(1, w_end - w_start + 1) as plan_7d
  from w
),
p as (
  select d.*,
         case when status = 'active' then registrations + round(reg_last_7d / 7.0 * days_left)::int else registrations end as proj_regs
  from d
)
select id, name, channel, owner, status, bet,
       budget_inr, spend_inr, registrations, attendees,
       target_registrations, target_attendees, show_up_rate,
       w_start as start_date, w_end as end_date,
       reg_last_7d, sessions, colleges_signed, group_registrations, messages_sent, opt_outs, confirmed_48h, cancellations,
       (channel <> 'ops') as is_acquisition,
       days_elapsed, days_total, days_left,
       round(target_registrations::numeric * days_elapsed / days_total)::int        as plan_registrations_to_date,
       round(plan_7d, 1)                                                           as plan_registrations_7d,
       round(reg_last_7d / nullif(plan_7d, 0), 3)                                  as pace_ratio,
       round(registrations / nullif(target_registrations::numeric * days_elapsed / days_total, 0), 3) as to_date_ratio,
       proj_regs                                                                   as projected_registrations,
       round(proj_regs * show_up_rate)::int                                        as projected_attendees,
       round(registrations * show_up_rate)::int                                    as expected_attendees_to_date,
       round(spend_inr / nullif(registrations * show_up_rate, 0), 1)               as cost_per_expected_attendee,
       case
         when status <> 'active'          then status
         when target_registrations = 0    then 'no target'
         when days_elapsed = 0            then 'not started'
         when reg_last_7d / plan_7d > 1.10 then 'scale'
         when reg_last_7d / plan_7d >= 1.00 then 'on plan'
         when reg_last_7d / plan_7d >= 0.80 then 'change'
         else 'stop'
       end                                                                         as pace_status,
       updated_at
from p;

-- ---------------------------------------------------------------- scale / change / stop per bet (slide 3)
-- One row per bet plus row 0 for overall registration pace. Before the event
-- attendance is unknown, so show-up is proxied by confirmation within 48 hours
-- and bet 5's cost uses expected attendees (registrations x show-up rate).
create view v_bet_signals with (security_invoker = true) as
with p as (select * from v_campaign_progress),
acq as (select * from p where is_acquisition and status = 'active'),
pace as (select sum(reg_last_7d)::numeric r7, sum(plan_registrations_7d) p7 from acq where target_registrations > 0),
regs as (select nullif(sum(registrations), 0)::numeric n from acq),
b1 as (select (sum(registrations) filter (where bet = 1))::numeric ref,
              nullif(sum(registrations) filter (where bet is distinct from 1), 0)::numeric other,
              coalesce(bool_or(bet = 1), false) live from acq),
b2 as (select sum(group_registrations)::numeric g, nullif(sum(colleges_signed), 0)::numeric n,
              coalesce(bool_or(status = 'active'), false) live from p where bet = 2),
b3 as (select sum(registrations)::numeric r, nullif(sum(sessions), 0)::numeric s,
              sum(opt_outs)::numeric o, nullif(sum(messages_sent), 0)::numeric ms,
              coalesce(bool_or(status = 'active'), false) live from p where bet = 3),
b4 as (select sum(confirmed_48h)::numeric cf, sum(cancellations)::numeric cx,
              coalesce(bool_or(status = 'active'), false) live from p where bet = 4),
b5 as (select sum(spend_inr)::numeric sp, nullif(sum(registrations * show_up_rate), 0) ea,
              coalesce(bool_or(status = 'active'), false) live from p where bet = 5),
s as (
  select 0 as bet, 'Every bet' as bet_name, 'Registration pace: 7-day run rate vs plan' as metric,
         round(r7 / nullif(p7, 0), 3) as value, 'percent' as unit,
         '> 110% of plan' as scale_rule, '80–100% of plan' as change_rule, '< 80% for 7 days' as stop_rule,
         case when coalesce(p7, 0) = 0 then 'no data' when r7 / p7 > 1.10 then 'scale' when r7 / p7 >= 1.0 then 'on plan'
              when r7 / p7 >= 0.8 then 'change' else 'stop' end as status,
         null::text as detail
  from pace
  union all
  select 1, 'Referral engine', 'Referred registrations per other registrant',
         round(ref / other, 2), 'ratio', '> 0.4', '0.15–0.4', '< 0.15',
         case when not live then 'paused' when other is null then 'no data' when ref / other > 0.4 then 'scale'
              when ref / other >= 0.15 then 'change' else 'stop' end,
         null
  from b1
  union all
  select 2, 'College partnership blitz', 'Group registrations per signed college',
         round(g / n, 1), 'count', '≥ 40 per college', '20–40', '< 20',
         case when not live then 'paused' when n is null then 'no data' when g / n >= 40 then 'scale'
              when g / n >= 20 then 'change' else 'stop' end,
         n::int || ' colleges signed'
  from b2
  union all
  select 3, 'Search and community', 'Session → registration rate',
         round(r / s, 4), 'percent', '≥ 11.4% (2025 rate)', '8–11.4%', '> 2% opt-outs per send',
         case when not live then 'paused' when s is null then 'no data' when coalesce(o / ms, 0) > 0.02 then 'stop'
              when r / s >= 0.114 then 'scale' else 'change' end,
         'Opt-outs per send ' || coalesce(to_char(round(100 * o / ms, 1), 'FM990.0'), '–') || '%'
  from b3
  union all
  select 4, 'Show-up guarantee', 'Registrants confirming within 48 hours (show-up proxy)',
         round(cf / regs.n, 4), 'percent', '> 80% and < 5% cancelling', '5–8% cancelling', '< 60%',
         case when not live then 'paused' when regs.n is null then 'no data' when cf / regs.n < 0.60 then 'stop'
              when cf / regs.n > 0.80 and cx / regs.n < 0.05 then 'scale' else 'change' end,
         'Cancellations ' || coalesce(to_char(round(100 * cx / regs.n, 1), 'FM990.0'), '–') || '%'
  from b4 cross join regs
  union all
  select 5, 'Paid social and creators', 'Cost per expected attendee',
         case when live then round(sp / ea, 0) end, 'inr', '< ₹120', '₹120–250', '> ₹250 for 2 weeks',
         case when not live then 'paused' when ea is null then 'no data' when sp / ea < 120 then 'scale'
              when sp / ea <= 250 then 'change' else 'stop' end,
         case when not live then 'Paused in the base plan (stretch only)' end
  from b5
)
select s.*,
       case
         when bet = 0 then case status when 'scale' then 'Release stretch budget early.'
                                       when 'on plan' then 'Hold the plan; watch the lagging channels.'
                                       when 'change' then 'Find the lagging channel and fix it.'
                                       when 'stop' then 'Push referrals and colleges, not paid impressions.' end
         when bet = 1 then case status when 'scale' then 'Open the link to every registrant and add a reward tier.'
                                       when 'change' then 'Swap or sweeten the reward.'
                                       when 'stop' then 'Move the budget to college partnerships.' end
         when bet = 2 then case status when 'scale' then 'Roll the best college''s club playbook out to the rest.'
                                       when 'change' then 'Copy the best college''s club playbook; chase colleges under 20.'
                                       when 'stop' then 'Drop colleges under 20 and move their ambassadors.' end
         when bet = 3 then case status when 'scale' then 'Add pages for the top search terms.'
                                       when 'change' then 'Rewrite the landing page and registration button.'
                                       when 'stop' then 'Pause community sends and keep search running.' end
         when bet = 4 then case status when 'scale' then 'Keep the reminder schedule; backfill from the waitlist.'
                                       when 'change' then 'Add a reminder three days out.'
                                       when 'stop' then 'Stop adding spend until the logistics leak is fixed.' end
         when bet = 5 then case status when 'paused' then 'Re-introduce only if stretch budget is released, paid per verified attendee.'
                                       when 'scale' then 'Keep it capped; pay creators per verified attendee.'
                                       when 'change' then 'New creative or audience.'
                                       when 'stop' then 'Pause it and move the money to the best channel under ₹120.' end
       end as action
from s;
