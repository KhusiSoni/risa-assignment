/**
 * Rebuild the dashboard's historical summary tables (funnel_stages, reg_status,
 * daily_metrics) from the original dataset in the src_* tables, using the
 * dataset's counting rules (external people only, latest registration status,
 * duplicates removed, attendees = distinct admitted + verified visitors).
 *
 * Usage: npm run derive-summaries            (write to Supabase)
 *        npm run derive-summaries -- --sql   (print matching seed.sql INSERTs, no writes)
 *
 * Campaigns, tasks and targets are NOT touched: campaigns and tasks are the
 * team's editable working data, and targets are model assumptions.
 */
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";

loadEnv({ path: ".env.local" });
loadEnv();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing env. Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}
const sb = createClient(url, key, { auth: { persistSession: false } });
const SQL_ONLY = process.argv.includes("--sql");

async function q<T>(sql: string): Promise<T[]> {
  const { data, error } = await sb.rpc("run_read_query", { q: sql });
  if (error) throw new Error(`${error.message}\n${sql}`);
  return (data ?? []) as T[];
}

const FUNNEL_SQL = `
select 1 as stage_order, 'Impressions' as stage, (select sum(impressions) from src_campaign_daily)::bigint as value
union all select 2, 'Landing sessions', (select sum(landing_page_sessions) from src_campaign_daily)
union all select 3, 'Registration starts', (select sum(registration_starts) from src_campaign_daily)
union all select 4, 'Identified people', (select count(*) from src_people where person_type = 'external')
union all select 5, 'Registrations', (select count(distinct r.person_id) from src_registrations r
                                       join src_people p using (person_id) where p.person_type = 'external')
union all select 6, 'Attended (registered)', (select count(*) from v_verified_visitors v
                                       where v.is_external and exists (select 1 from src_registrations r where r.person_id = v.person_id))
order by stage_order`;

const STATUS_SQL = `
select s.status, count(*)::int as count
from v_registration_status s join src_people p using (person_id)
where p.person_type = 'external'
group by s.status order by count desc`;

// One row per day from first activity to the last check-in. Registrations =
// external people registering that day; checkins = external verified visitors
// on the day of their first admission (so the column sums to distinct visitors).
const DAILY_SQL = `
with days as (
  select generate_series(
           (select min(activity_date) from src_campaign_daily),
           greatest((select max(activity_date) from src_campaign_daily),
                    (select max((occurred_at at time zone 'Asia/Kolkata')::date) from src_checkins)),
           interval '1 day')::date as day
),
mk as (
  select activity_date as day, sum(impressions) imp, sum(marketing_spend_inr) spend, sum(registration_starts) starts
  from src_campaign_daily group by 1
),
rg as (
  select (r.registered_at at time zone 'Asia/Kolkata')::date as day, count(distinct r.person_id) n
  from src_registrations r join src_people p using (person_id)
  where p.person_type = 'external' group by 1
),
ck as (
  select (first_admitted_at at time zone 'Asia/Kolkata')::date as day, count(*) n
  from v_verified_visitors where is_external group by 1
)
select to_char(d.day, 'YYYY-MM-DD') as day,
       coalesce(mk.imp, 0)::int as impressions, coalesce(mk.spend, 0)::int as spend_inr,
       coalesce(mk.starts, 0)::int as reg_starts, coalesce(rg.n, 0)::int as registrations,
       coalesce(ck.n, 0)::int as checkins
from days d
left join mk using (day) left join rg using (day) left join ck using (day)
order by d.day`;

type Funnel = { stage_order: number; stage: string; value: number };
type Status = { status: string; count: number };
type Daily = { day: string; impressions: number; spend_inr: number; reg_starts: number; registrations: number; checkins: number };

async function main() {
  const [funnel, status, daily] = await Promise.all([q<Funnel>(FUNNEL_SQL), q<Status>(STATUS_SQL), q<Daily>(DAILY_SQL)]);

  if (SQL_ONLY) {
    const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
    console.log("insert into funnel_stages (stage_order, stage, value) values");
    console.log(funnel.map((f) => `(${f.stage_order},${lit(f.stage)},${f.value})`).join(",\n") + ";\n");
    console.log("insert into reg_status (status, count) values");
    console.log(status.map((s) => `(${lit(s.status)},${s.count})`).join(",") + ";\n");
    console.log("insert into daily_metrics (day, impressions, spend_inr, reg_starts, registrations, checkins) values");
    console.log(daily.map((d) => `(${lit(d.day)},${d.impressions},${d.spend_inr},${d.reg_starts},${d.registrations},${d.checkins})`).join(",\n") + ";");
    return;
  }

  const replace = async (table: string, keyCol: string, rows: object[]) => {
    const del = await sb.from(table).delete().not(keyCol, "is", null);
    if (del.error) throw new Error(`Clearing ${table}: ${del.error.message}`);
    const ins = await sb.from(table).insert(rows);
    if (ins.error) throw new Error(`Writing ${table}: ${ins.error.message}`);
    console.log(`✓ ${table.padEnd(14)} ${rows.length} rows`);
  };
  await replace("funnel_stages", "stage_order", funnel);
  await replace("reg_status", "status", status);
  await replace("daily_metrics", "day", daily);

  const sum = (k: keyof Daily) => daily.reduce((s, d) => s + Number(d[k]), 0);
  console.log(
    `\nFunnel: ${funnel.map((f) => `${f.stage} ${Number(f.value).toLocaleString("en-IN")}`).join(" → ")}` +
      `\nDaily totals: ₹${sum("spend_inr").toLocaleString("en-IN")} spend, ${sum("registrations")} registrations, ${sum("checkins")} first admissions.`
  );
}

main().catch((e) => {
  console.error(`\nFailed: ${(e as Error).message}`);
  process.exit(1);
});
