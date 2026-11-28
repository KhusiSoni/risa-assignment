-- CampusFest Growth Center — original source dataset (Challenge A, CampusFest 2025)
-- Run AFTER schema.sql. Safe to re-run. Then load rows with:  npm run load-dataset
--
-- The src_* tables hold the provided Attendee dataset exactly as supplied
-- (import-retry duplicates removed by their stable IDs, as the dataset's
-- "Read me" instructs). They are historical facts and are never edited by the
-- app. The v_* views encode the dataset's counting rules so every consumer —
-- dashboard and AI analyst — gets the same answer:
--   * attendance = distinct EXTERNAL people with an admitted + verified check-in
--   * registration status = latest history version per registration_id
--   * campaign attribution = the person's recorded campaign; empty = unattributed

-- ---------------------------------------------------------------- tables
create table if not exists src_event (
  event_name      text primary key,
  history_start   date,
  history_end     date,
  event_starts_at timestamptz,
  event_ends_at   timestamptz,
  timezone        text,
  currency        text,
  fictional       boolean
);

create table if not exists src_targets (
  target_version                  text primary key,
  effective_at                    timestamptz not null,
  identified_external_people_goal integer,
  registration_goal               integer,
  unique_external_visitors_goal   integer,
  marketing_budget_inr            integer
);

create table if not exists src_campaigns (
  campaign_id      text primary key,
  campaign_name    text not null,
  channel          text,
  target_audience  text,
  objective        text,
  owner_id         text,
  owner_name       text,
  created_at       timestamptz,
  planned_start_at timestamptz,
  planned_end_at   timestamptz
);

create table if not exists src_campaign_daily (
  activity_id           text primary key,
  campaign_id           text,
  campaign_name         text,
  owner_name            text,
  activity_date         date not null,
  impressions           integer,
  clicks                integer,
  reported_reach        integer,
  landing_page_sessions integer,
  registration_starts   integer,
  marketing_spend_inr   integer,
  platform              text
);

create table if not exists src_people (
  person_id           text primary key,
  person_name         text,
  person_type         text,          -- external | internal | staff | test
  first_seen_at       timestamptz,
  first_touch_source  text,          -- campaign | internal_registration | walk_in | event_access
  first_campaign_id   text,
  first_campaign_name text,
  owner_name          text
);

create table if not exists src_interactions (
  interaction_id text primary key,
  person_id      text,
  person_name    text,
  campaign_id    text,
  campaign_name  text,
  occurred_at    timestamptz,
  event_type     text,               -- page_visit | brochure_download | registration_start | event_question_submitted | nurture_email_sent | nurture_email_opened | nurture_email_clicked | opted_out
  detail         text
);

create table if not exists src_registrations (
  registration_id text primary key,
  person_id       text,
  person_name     text,
  campaign_id     text,
  campaign_name   text,
  registered_at   timestamptz
);

create table if not exists src_registration_history (
  history_id      text primary key,
  registration_id text,
  person_id       text,
  campaign_id     text,
  campaign_name   text,
  effective_at    timestamptz,
  status          text               -- interested | confirmed | cancelled | waitlisted
);

create table if not exists src_checkins (
  event_id        text primary key,
  person_id       text,
  person_name     text,
  registration_id text,
  campaign_id     text,
  campaign_name   text,
  occurred_at     timestamptz,
  result          text,              -- admitted | denied | pending
  verification    text,              -- verified | unverified
  source          text               -- scanner | manual
);

create index if not exists src_daily_campaign_idx   on src_campaign_daily (campaign_id, activity_date);
create index if not exists src_inter_person_idx     on src_interactions (person_id);
create index if not exists src_inter_campaign_idx   on src_interactions (campaign_id, event_type);
create index if not exists src_reg_person_idx       on src_registrations (person_id);
create index if not exists src_hist_reg_idx         on src_registration_history (registration_id, effective_at);
create index if not exists src_checkin_person_idx   on src_checkins (person_id);

-- Source tables are server-only: RLS on with no policies blocks the anon key;
-- the service role (API routes, loader) and run_read_query bypass it.
alter table src_event                enable row level security;
alter table src_targets              enable row level security;
alter table src_campaigns            enable row level security;
alter table src_campaign_daily       enable row level security;
alter table src_people               enable row level security;
alter table src_interactions         enable row level security;
alter table src_registrations        enable row level security;
alter table src_registration_history enable row level security;
alter table src_checkins             enable row level security;

-- ---------------------------------------------------------------- views
-- Latest status per registration (the dataset's "latest full-state version" rule).
create or replace view v_registration_status with (security_invoker = true) as
select distinct on (h.registration_id)
       h.registration_id, h.person_id, h.campaign_id, h.status, h.effective_at as status_at
from src_registration_history h
order by h.registration_id, h.effective_at desc, h.history_id desc;

-- One row per distinct person with at least one admitted + verified check-in.
create or replace view v_verified_visitors with (security_invoker = true) as
select p.person_id,
       p.person_type,
       (p.person_type = 'external') as is_external,
       p.first_touch_source,
       p.first_campaign_id as campaign_id,
       min(c.occurred_at)  as first_admitted_at,
       count(*)            as admitted_events
from src_checkins c
join src_people p on p.person_id = c.person_id
where c.result = 'admitted' and c.verification = 'verified'
group by p.person_id, p.person_type, p.first_touch_source, p.first_campaign_id;

-- Per-campaign 2025 funnel, external people only, plus an 'UNATTRIBUTED' row
-- for walk-ins (no campaign). Spend is net (credits included).
create or replace view v_campaign_funnel_2025 with (security_invoker = true) as
with daily as (
  select campaign_id,
         sum(impressions) impressions, sum(clicks) clicks,
         sum(landing_page_sessions) sessions, sum(registration_starts) reg_starts,
         sum(marketing_spend_inr) spend_inr
  from src_campaign_daily group by campaign_id
),
ext as (select person_id from src_people where person_type = 'external'),
identified as (
  select coalesce(p.first_campaign_id, 'UNATTRIBUTED') campaign_id, count(*) n
  from src_people p where p.person_type = 'external' group by 1
),
regs as (
  select coalesce(r.campaign_id, 'UNATTRIBUTED') campaign_id,
         count(distinct r.person_id) registrants
  from src_registrations r join ext using (person_id) group by 1
),
status as (
  select coalesce(s.campaign_id, 'UNATTRIBUTED') campaign_id,
         count(*) filter (where s.status = 'confirmed')  confirmed,
         count(*) filter (where s.status = 'cancelled')  cancelled,
         count(*) filter (where s.status = 'waitlisted') waitlisted,
         count(*) filter (where s.status = 'interested') interested
  from v_registration_status s join ext using (person_id) group by 1
),
att as (
  select coalesce(campaign_id, 'UNATTRIBUTED') campaign_id, count(*) attendees
  from v_verified_visitors where is_external group by 1
),
ids as (
  select campaign_id from src_campaigns
  union select 'UNATTRIBUTED'
)
select ids.campaign_id,
       coalesce(c.campaign_name, 'Unattributed walk-ins') as campaign_name,
       c.channel,
       coalesce(d.impressions, 0)  impressions,
       coalesce(d.clicks, 0)       clicks,
       coalesce(d.sessions, 0)     landing_sessions,
       coalesce(d.reg_starts, 0)   registration_starts,
       coalesce(i.n, 0)            identified_people,
       coalesce(r.registrants, 0)  registrants,
       coalesce(s.confirmed, 0)    confirmed_latest,
       coalesce(s.cancelled, 0)    cancelled_latest,
       coalesce(s.waitlisted, 0)   waitlisted_latest,
       coalesce(s.interested, 0)   interested_latest,
       coalesce(a.attendees, 0)    verified_attendees,
       coalesce(d.spend_inr, 0)    spend_inr,
       round(coalesce(d.spend_inr, 0)::numeric / nullif(a.attendees, 0), 1)  cost_per_attendee,
       round(coalesce(d.spend_inr, 0)::numeric / nullif(r.registrants, 0), 1) cost_per_registrant,
       round(a.attendees::numeric / nullif(r.registrants, 0), 4)             show_up_rate
from ids
left join src_campaigns c on c.campaign_id = ids.campaign_id
left join daily d       on d.campaign_id = ids.campaign_id
left join identified i  on i.campaign_id = ids.campaign_id
left join regs r        on r.campaign_id = ids.campaign_id
left join status s      on s.campaign_id = ids.campaign_id
left join att a         on a.campaign_id = ids.campaign_id;

-- ---------------------------------------------------------------- read-only SQL tool (fixed)
-- Changes vs schema.sql: allows WITH (CTE) queries, wraps the caller's query
-- instead of appending LIMIT (so queries with their own LIMIT/ORDER BY work),
-- and caps execution time.
create or replace function run_read_query (q text)
returns jsonb
language plpgsql
security definer
set search_path = public
set statement_timeout = '10s'
as $$
declare
  result jsonb;
  cleaned text := btrim(regexp_replace(q, ';+\s*$', ''));
begin
  if cleaned !~* '^\s*(select|with)\s' then
    raise exception 'Only single read-only SELECT (or WITH ... SELECT) statements are allowed';
  end if;
  if cleaned ~* '(;|\minsert\s|\mupdate\s|\mdelete\s|\mdrop\s|\malter\s|\mcreate\s|\mgrant\s|\mrevoke\s|\mtruncate\s|\mcopy\s|\mmerge\s|\mcall\s|\mdo\s)' then
    raise exception 'Query contains a forbidden keyword or multiple statements';
  end if;
  execute 'select coalesce(jsonb_agg(t), ''[]''::jsonb) from (select * from (' || cleaned || ') q limit 500) t' into result;
  return result;
end;
$$;

revoke all on function run_read_query(text) from public, anon, authenticated;
grant execute on function run_read_query(text) to service_role;
