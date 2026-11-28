import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase";
import { cacHealth, day, fmt, inr, lakh, pct, planTotals, signalLabel, signalTone, signalValue } from "@/lib/metrics";
import type { BetSignal, CampaignProgress, DailyMetric, FunnelStage, PlanMeta, RegStatus, Target } from "@/lib/types";
import { RegChart, type RegPoint } from "@/components/RegChart";
import { Notice, SectionHead, StatusChip, ToneGlyph, toneColor, type Tone } from "@/components/ui";

export const dynamic = "force-dynamic";

type Channel2025 = {
  campaign_id: string;
  campaign_name: string;
  registrants: number;
  verified_attendees: number;
  spend_inr: number;
  cost_per_attendee: number | null;
  show_up_rate: number | null;
};

async function load() {
  const sb = supabaseAdmin();
  const [c, t, f, r, d, m, s, h] = await Promise.all([
    sb.from("v_campaign_progress").select("*").order("bet", { nullsFirst: false }).order("id"),
    sb.from("targets").select("*"),
    sb.from("funnel_stages").select("*").order("stage_order"),
    sb.from("reg_status").select("*"),
    sb.from("daily_metrics").select("*").order("day"),
    sb.from("plan_meta").select("*").eq("id", 1).maybeSingle(),
    sb.from("v_bet_signals").select("*").order("bet"),
    sb
      .from("v_campaign_funnel_2025")
      .select("campaign_id,campaign_name,registrants,verified_attendees,spend_inr,cost_per_attendee,show_up_rate")
      .neq("campaign_id", "UNATTRIBUTED"),
  ]);
  const err = c.error || t.error || f.error || r.error || d.error || m.error || s.error || h.error;
  if (err) throw new Error(err.message);
  return {
    campaigns: (c.data ?? []) as CampaignProgress[],
    targets: Object.fromEntries((t.data ?? []).map((x) => [x.scenario, x])) as Record<string, Target | undefined>,
    funnel: (f.data ?? []) as FunnelStage[],
    regStatus: (r.data ?? []) as RegStatus[],
    daily: (d.data ?? []) as DailyMetric[],
    meta: m.data as PlanMeta | null,
    signals: (s.data ?? []) as BetSignal[],
    channels2025: (h.data ?? []) as Channel2025[],
  };
}

const STATUS_ORDER: { key: string; label: string; tone: Tone }[] = [
  { key: "confirmed", label: "Confirmed", tone: "good" },
  { key: "waitlisted", label: "Waitlisted", tone: "warn" },
  { key: "interested", label: "Interested", tone: "info" },
  { key: "cancelled", label: "Cancelled", tone: "bad" },
];

const HEALTH: Record<"good" | "warn" | "bad", string> = { good: "Efficient", warn: "Watch", bad: "Costly" };

export default async function Overview() {
  let data: Awaited<ReturnType<typeof load>>;
  try {
    data = await load();
  } catch (e) {
    return (
      <div className="max-w-xl">
        <Notice title="Couldn't load live data from Supabase">
          {(e as Error).message}. Check that the Supabase URL and service-role key are set in the environment, and that{" "}
          <code className="font-mono">schema.sql</code>, <code className="font-mono">plan2026.sql</code>, <code className="font-mono">seed.sql</code> and{" "}
          <code className="font-mono">dataset.sql</code> have been run.
        </Notice>
      </div>
    );
  }

  const { campaigns, targets, funnel, regStatus, daily, meta, signals, channels2025 } = data;
  const m = planTotals(campaigns);
  const hist = { attendees: targets.historical?.attendees ?? 1925, cac: targets.historical?.blended_cac ?? 142 };
  const base = { attendees: targets.base?.attendees ?? 2810, budget: targets.base?.budget_inr ?? 300000, cac: targets.base?.blended_cac ?? 107 };
  const stretch = { attendees: targets.stretch?.attendees ?? 3958 };
  const acq = campaigns.filter((c) => c.is_acquisition);
  const dayMs = 864e5;
  const runwayDays = meta ? Math.round((Date.parse(meta.runway_end) - Date.parse(meta.runway_start)) / dayMs) + 1 : 0;
  const runwayElapsed = meta
    ? Math.max(0, Math.min(runwayDays, Math.round((Date.parse(meta.as_of) - Date.parse(meta.runway_start)) / dayMs) + 1))
    : 0;
  const timeShare = runwayDays ? runwayElapsed / runwayDays : 0;

  // ---- ticket hero (one scale for fill, markers and labels) ----
  const proj = m.projectedAttendees;
  const scaleMax = Math.max(stretch.attendees, proj);
  const at = (v: number) => Math.min(100, (v / scaleMax) * 100);
  const baseShare = proj / base.attendees;
  const gap = proj - base.attendees;
  const markers = [
    { label: "2025", value: hist.attendees, align: "center" },
    { label: "Base", value: base.attendees, align: "center" },
    { label: "Stretch", value: stretch.attendees, align: "end" },
  ] as const;

  // ---- KPI tones ----
  const spendShare = m.budget ? m.spend / m.budget : 0;
  const spendTone: Tone = spendShare > 1 ? "bad" : spendShare > timeShare + 0.1 ? "warn" : "good";
  const cacTone: Tone = !m.costPerExpected ? "neutral" : m.costPerExpected <= base.cac ? "good" : m.costPerExpected <= hist.cac ? "warn" : "bad";
  const cacNote = cacTone === "good" ? "On target" : cacTone === "warn" ? "Above target" : cacTone === "bad" ? "Above 2025 level" : "No data";
  const pace = signals.find((s) => s.bet === 0);
  const betSignals = signals.filter((s) => s.bet > 0);

  // ---- 2025 funnel: each bar is the share of the previous stage that made it through ----
  const steps = funnel.map((s, i) => ({ ...s, conv: i ? s.value / funnel[i - 1].value : null }));
  const weakest = steps.reduce((w, s, i) => (s.conv != null && (w < 0 || s.conv < (steps[w].conv ?? 1)) ? i : w), -1);

  // ---- 2025 registration status ----
  const statusTotal = regStatus.reduce((s, x) => s + x.count, 0) || 1;
  const statuses = [
    ...STATUS_ORDER.map((o) => ({ ...o, count: regStatus.find((r) => r.status === o.key)?.count ?? 0 })),
    ...regStatus
      .filter((r) => !STATUS_ORDER.some((o) => o.key === r.status))
      .map((r) => ({ key: r.status, label: r.status, tone: "neutral" as Tone, count: r.count })),
  ].filter((s) => s.count > 0);

  // ---- 2025 daily series: first to last day with registrations, zeros kept ----
  const first = daily.findIndex((d) => d.registrations > 0);
  const last = daily.length - 1 - [...daily].reverse().findIndex((d) => d.registrations > 0);
  const series: RegPoint[] =
    first >= 0 ? daily.slice(first, last + 1).map((d) => ({ day: d.day, registrations: d.registrations, spend: d.spend_inr })) : [];

  // ---- 2025 channel efficiency ----
  const channels = [...channels2025].sort((a, b) => (a.cost_per_attendee ?? Infinity) - (b.cost_per_attendee ?? Infinity));
  const cacMax = Math.max(base.cac, ...channels.map((r) => r.cost_per_attendee ?? 0));
  const cacTop = Math.ceil(cacMax / 50) * 50;
  const refPct = (base.cac / cacTop) * 100;

  return (
    <div className="space-y-12">
      {/* ===== hero ticket ===== */}
      <section aria-labelledby="admit-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="eyebrow">{meta ? `${meta.edition} · ${meta.city}` : "CampusFest 2026 · Mumbai"}</div>
            <h1 id="admit-title" className="h-display mt-1.5 text-[40px] lg:text-[48px]">
              Attendee growth
            </h1>
          </div>
          {meta && (
            <div className="text-[13px] text-muted">
              {meta.simulated && (
                <span className="mr-2 rounded-full border border-line px-2 py-[2px] font-semibold text-ink">Simulated 2026 data</span>
              )}
              As of {day(meta.as_of)} · day {runwayElapsed} of {runwayDays} · event {day(meta.event_start)}
            </div>
          )}
        </div>

        <div className="ticket">
          <div className="min-w-0 p-6 sm:p-8">
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-white/75">Projected attendees at the gate</div>
            <div className="h-display num mt-2 text-[76px] sm:text-[104px]">{fmt(proj)}</div>
            <p className="mt-2 max-w-[52ch] text-[14.5px] text-white/85">
              {fmt(m.registrations)} registered so far ({pct(m.toDateRatio)} of plan to date). Each campaign&apos;s last-7-day pace runs to{" "}
              {meta ? day(meta.runway_end) : "the close"}, times its expected show-up rate. Walk-ins are not counted.
            </p>

            {/* target track, drawn to scale */}
            <div className="mt-8" aria-hidden="true">
              <div className="relative h-2.5 rounded-full bg-white/20">
                <div className="absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `${at(proj)}%` }} />
                {markers.map((mk) => (
                  <span key={mk.label} className="absolute -top-1.5 h-[22px] w-[2px] -translate-x-1/2 bg-white/80" style={{ left: `${at(mk.value)}%` }} />
                ))}
              </div>
              <div className="relative mt-2.5 h-9">
                {markers.map((mk) => (
                  <div
                    key={mk.label}
                    className={`absolute top-0 whitespace-nowrap leading-tight ${mk.align === "end" ? "-translate-x-full text-right" : "-translate-x-1/2 text-center"}`}
                    style={{ left: `${at(mk.value)}%` }}
                  >
                    <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/70">{mk.label}</div>
                    <div className="num text-[12.5px] font-semibold">{fmt(mk.value)}</div>
                  </div>
                ))}
              </div>
            </div>
            <p className="sr-only">
              Markers: 2025 actual {fmt(hist.attendees)}, base target {fmt(base.attendees)}, stretch target {fmt(stretch.attendees)}.
            </p>
          </div>

          <div className="ticket-stub flex flex-col justify-between gap-6 p-6 sm:p-8">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-white/75">Base target</div>
              <div className="h-display num mt-2 text-[64px]">{Math.round(baseShare * 100)}%</div>
              <div className="mt-1 text-[14px] text-white/85">
                {gap >= 0 ? `Projected ${fmt(gap)} above the ${fmt(base.attendees)} target` : `Projected ${fmt(-gap)} short of ${fmt(base.attendees)}`}
              </div>
            </div>
            <dl className="space-y-1.5 border-t border-white/25 pt-4 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-white/75">Stretch</dt>
                <dd className="num font-semibold">{Math.round((proj / stretch.attendees) * 100)}%</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-white/75">Projected registrations</dt>
                <dd className="num font-semibold">
                  {fmt(m.projectedRegistrations)} / {fmt(m.targetRegistrations)}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* ===== KPI strip ===== */}
      <section aria-label="Key numbers" className="panel grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="p-5 sm:p-6">
          <div className="eyebrow">Marketing spend vs plan</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="h-display num text-[40px]">{lakh(m.spend)}</span>
            <span className="text-[13px] text-muted">of {lakh(m.budget || base.budget)}</span>
          </div>
          <div className="relative mt-3 h-2 rounded-full bg-sunken" aria-hidden="true">
            <div
              className="h-full rounded-full"
              style={{ width: `${Math.min(100, spendShare * 100)}%`, background: spendShare > 1 ? toneColor("bad") : "rgb(var(--ink))" }}
            />
            <span className="absolute -top-1 h-4 w-[2px] bg-accent" style={{ left: `${timeShare * 100}%` }} />
          </div>
          <div className="num mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
            <ToneGlyph tone={spendTone} />
            {pct(spendShare)} spent with {pct(timeShare)} of the runway gone (pink tick)
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div className="eyebrow">Cost per expected attendee</div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="h-display num text-[40px]">{m.costPerExpected ? inr(m.costPerExpected) : "—"}</span>
            <StatusChip tone={cacTone}>{cacNote}</StatusChip>
          </div>
          <div className="num mt-3 text-[13px] text-muted">
            Spend ÷ (registrations × show-up rate) · target {inr(base.cac)} · 2025 {inr(hist.cac)}
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div className="eyebrow">Registration pace</div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="h-display num text-[40px]">{pct(m.paceRatio)}</span>
            {pace && <StatusChip tone={signalTone(pace.status)}>{signalLabel(pace.status)}</StatusChip>}
          </div>
          <div className="num mt-3 text-[13px] text-muted">
            Last 7 days vs plan · scale above 110%, stop below 80% · {fmt(m.registrations)} of {fmt(m.planToDate)} planned to date
          </div>
        </div>
      </section>

      {/* ===== scale / change / stop ===== */}
      <section aria-labelledby="signals-title">
        <SectionHead
          id="signals-title"
          eyebrow="Leading signals · slide 3 thresholds"
          title="Scale, change or stop"
          note="Each bet has one number with a rule. Before the event, show-up is read from 48-hour confirmations and paid cost from expected attendees."
        />
        <ul className="panel divide-y divide-line">
          {betSignals.map((s) => (
            <li
              key={s.bet}
              className="grid gap-x-6 gap-y-2 px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,1.5fr)] md:items-center"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-muted">Bet {s.bet}</span>
                  <span className="text-[14.5px] font-semibold">{s.bet_name}</span>
                </div>
                <div className="mt-0.5 text-[13px] text-muted">{s.metric}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="h-display num text-[28px]">{signalValue(s)}</span>
                <StatusChip tone={signalTone(s.status)}>{signalLabel(s.status)}</StatusChip>
              </div>
              <div className="text-[12.5px] leading-relaxed text-muted">
                <div>
                  <span className="font-semibold text-ink">Scale</span> {s.scale_rule} · <span className="font-semibold text-ink">Change</span>{" "}
                  {s.change_rule} · <span className="font-semibold text-ink">Stop</span> {s.stop_rule}
                </div>
                {s.detail && <div className="mt-0.5">{s.detail}</div>}
              </div>
              <div className="text-[13.5px]">
                <span className="font-semibold">Next: </span>
                {s.action ?? "—"}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[12.5px] text-muted">
          Inputs live on each campaign (Campaigns, then Inputs). Change one and the badge recomputes. Ask the analyst to turn a badge into a task.
        </p>
      </section>

      {/* ===== targets vs actuals ===== */}
      <section aria-labelledby="tva-title">
        <SectionHead
          id="tva-title"
          eyebrow="2026 plan · targets vs actuals"
          title="Campaign progress"
          note={
            <>
              Plan to date is linear over each campaign&apos;s window.{" "}
              <Link href="/campaigns" className="font-semibold text-accent underline-offset-2 hover:underline">
                Edit on Campaigns
              </Link>
              .
            </>
          }
        />
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[880px] text-[14px]">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="px-4 py-3 font-normal">
                  <span className="eyebrow">Campaign</span>
                </th>
                <th className="px-3 py-3 font-normal">
                  <span className="eyebrow">Spend vs budget</span>
                </th>
                <th className="px-3 py-3 text-right font-normal">
                  <span className="eyebrow">Registrations / plan</span>
                </th>
                <th className="px-3 py-3 font-normal">
                  <span className="eyebrow">Pace (7 days)</span>
                </th>
                <th className="px-3 py-3 font-normal">
                  <span className="eyebrow">Projected vs target attendees</span>
                </th>
                <th className="px-3 py-3 font-normal">
                  <span className="eyebrow">Cost / exp. attendee</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {acq.map((c) => {
                const spendPct = c.budget_inr ? c.spend_inr / c.budget_inr : 0;
                const projPct = c.target_attendees ? c.projected_attendees / c.target_attendees : 0;
                const h = c.cost_per_expected_attendee != null ? cacHealth(c.cost_per_expected_attendee) : null;
                return (
                  <tr key={c.id} className="align-middle">
                    <td className="px-4 py-3">
                      <div className="font-semibold">{c.name}</div>
                      <div className="text-[12.5px] text-muted">
                        {c.bet ? `Bet ${c.bet} · ` : ""}
                        {c.owner}
                        {c.status !== "active" && <span className="capitalize"> · {c.status}</span>}
                      </div>
                    </td>
                    <td className="w-[180px] px-3 py-3">
                      {c.budget_inr > 0 ? (
                        <>
                          <div className="h-2 rounded-full bg-sunken" aria-hidden="true">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.min(100, spendPct * 100)}%`, background: spendPct > 1 ? toneColor("bad") : "rgb(var(--ink) / 0.7)" }}
                            />
                          </div>
                          <div className="num mt-1 text-[12.5px] text-muted">
                            {inr(c.spend_inr)} of {inr(c.budget_inr)}
                          </div>
                        </>
                      ) : (
                        <span className="text-[12.5px] text-muted">No budget</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="num font-semibold">
                        {fmt(c.registrations)} <span className="font-normal text-muted">/ {fmt(c.plan_registrations_to_date)}</span>
                      </div>
                      <div className="num text-[12.5px] text-muted">{c.to_date_ratio != null ? `${pct(c.to_date_ratio)} of plan` : "—"}</div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <StatusChip tone={signalTone(c.pace_status)}>{signalLabel(c.pace_status)}</StatusChip>
                        {c.pace_ratio != null && <span className="num text-[12px] text-muted">{pct(c.pace_ratio)}</span>}
                      </span>
                    </td>
                    <td className="w-[240px] px-3 py-3">
                      {c.target_attendees > 0 ? (
                        <>
                          <div className="relative h-2 rounded-full bg-sunken" aria-hidden="true">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.min(100, (projPct / 1.25) * 100)}%`, background: toneColor(projPct >= 1 ? "good" : "warn") }}
                            />
                            <span className="absolute -top-1 h-4 w-[2px] bg-ink" style={{ left: `${100 / 1.25}%` }} />
                          </div>
                          <div className="num mt-1 flex items-center gap-1.5 text-[12.5px]">
                            <ToneGlyph tone={projPct >= 1 ? "good" : "warn"} />
                            <span className="font-semibold">{fmt(c.projected_attendees)}</span>
                            <span className="text-muted">
                              vs {fmt(c.target_attendees)} ({pct(projPct)})
                            </span>
                          </div>
                        </>
                      ) : (
                        <span className="text-[12.5px] text-muted">No 2026 target</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {h && c.cost_per_expected_attendee != null ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="num font-semibold">{inr(c.cost_per_expected_attendee)}</span>
                          <StatusChip tone={h}>{HEALTH[h]}</StatusChip>
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-line font-semibold">
                <td className="px-4 py-3">Total (marketing)</td>
                <td className="num px-3 py-3 text-[13px]">
                  {inr(m.spend)} of {inr(m.budget)}
                </td>
                <td className="num px-3 py-3 text-right">
                  {fmt(m.registrations)} <span className="font-normal text-muted">/ {fmt(m.planToDate)}</span>
                </td>
                <td className="num px-3 py-3 text-[13px]">{pct(m.paceRatio)}</td>
                <td className="num px-3 py-3 text-[13px]">
                  {fmt(m.projectedAttendees)} vs {fmt(m.targetAttendees)}
                </td>
                <td className="num px-3 py-3 text-[13px]">{m.costPerExpected ? inr(m.costPerExpected) : "—"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="mt-3 text-[12.5px] text-muted">
          Projected-attendee bars run to 125% of target; the black tick is the target.{" "}
          {m.opsBudget > 0 && (
            <>
              The show-up programme (bet 4) spends from a separate ops budget: {inr(m.opsSpend)} of {inr(m.opsBudget)}.
            </>
          )}
        </p>
      </section>

      {/* ===== 2025 context ===== */}
      <div className="border-t border-line pt-10">
        <div className="eyebrow">Context</div>
        <h2 className="h-display mt-1 text-[30px]">What CampusFest 2025 taught us</h2>
        <p className="mt-2 max-w-[70ch] text-[14px] text-muted">Sourced facts from the provided dataset: external people only, duplicates removed.</p>
      </div>

      {/* ===== funnel + registration quality ===== */}
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-10">
        <section aria-labelledby="funnel-title">
          <SectionHead id="funnel-title" eyebrow="CampusFest 2025 · historical" title="Acquisition funnel" note="External people only. Bars show the share of the previous stage that made it through. 125 more visitors walked in without registering." />
          <ol className="panel divide-y divide-line">
            {steps.map((s, i) => {
              const isWeak = i === weakest;
              return (
                <li key={s.stage_order} className="grid grid-cols-1 items-center gap-x-5 gap-y-2.5 px-4 py-3.5 sm:grid-cols-[minmax(0,190px)_minmax(0,1fr)] sm:px-5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-muted">{String(s.stage_order).padStart(2, "0")}</span>
                      <span className="truncate text-[14px] font-semibold">{s.stage}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 pl-[26px] text-[13px] text-muted">
                      <span className="num">{fmt(s.value)}</span>
                      {isWeak && (
                        <span className="rounded-full bg-accent/10 px-2 py-[2px] text-[11px] font-semibold text-accent">Largest drop-off</span>
                      )}
                    </div>
                  </div>
                  <div className="flex min-w-0 items-center gap-3 pl-[26px] sm:pl-0">
                    {s.conv == null ? (
                      <span className="text-[12.5px] text-muted">Top of funnel</span>
                    ) : (
                      <>
                        <div className="relative h-2.5 min-w-0 flex-1 rounded-full bg-sunken">
                          <div
                            className="absolute inset-y-0 left-0 rounded-full"
                            style={{ width: `${Math.max(0.8, s.conv * 100)}%`, background: isWeak ? "rgb(var(--accent))" : "rgb(var(--ink) / 0.55)" }}
                          />
                        </div>
                        <span className={`num w-14 text-right text-[13px] font-semibold ${isWeak ? "text-accent" : ""}`}>
                          {(s.conv * 100).toFixed(s.conv < 0.1 ? 1 : 0)}%
                        </span>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-[12.5px] text-muted">
            Impressions and sessions come from daily marketing logs; registrations and attendees are de-duplicated person-level records.
          </p>
        </section>

        <section aria-labelledby="quality-title">
          <SectionHead id="quality-title" eyebrow="Latest status per registration" title="Registration quality" />
          <div className="panel p-5">
            <div className="flex h-4 w-full gap-[2px] overflow-hidden rounded-[4px]" role="img" aria-label={statuses.map((s) => `${s.label} ${s.count}`).join(", ")}>
              {statuses.map((s) => (
                <div key={s.key} style={{ width: `${(s.count / statusTotal) * 100}%`, background: toneColor(s.tone), minWidth: 3 }} />
              ))}
            </div>
            <ul className="mt-5 space-y-3">
              {statuses.map((s) => (
                <li key={s.key} className="grid grid-cols-[minmax(0,1fr)_auto_3.5rem] items-center gap-3 text-[14px]">
                  <span className="flex items-center gap-2 font-semibold capitalize">
                    <ToneGlyph tone={s.tone} size={10} />
                    {s.label}
                  </span>
                  <span className="num">{fmt(s.count)}</span>
                  <span className="num text-right text-muted">{((s.count / statusTotal) * 100).toFixed(1)}%</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 border-t border-line pt-4 text-[13px] text-muted">
              {fmt(statusTotal)} registrations in the 2025 dataset. Cancellations are the share to win back with reminders before the event.
            </p>
          </div>
        </section>
      </div>

      {/* ===== daily registrations ===== */}
      {/* ===== daily registrations ===== */}
      <section aria-labelledby="daily-title">
        <SectionHead id="daily-title" eyebrow="CampusFest 2025 · per day" title="Daily registrations" note="Hover or tap the chart to read any day." />
        <div className="panel p-4 sm:p-6">
          <RegChart data={series} />
        </div>
      </section>

      {/* ===== 2025 channel efficiency ===== */}
      <section aria-labelledby="channels-title">
        <SectionHead
          id="channels-title"
          eyebrow="CampusFest 2025 · cost per verified attendee"
          title="Why the plan looks like this"
          note={<>Dashed line is the 2026 {inr(base.cac)} base-case target. Efficient under ₹120, watch ₹120–250, costly above ₹250.</>}
        />
        <div className="panel">
          <div className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_84px_92px_104px] gap-4 border-b border-line px-5 py-3 md:grid">
            <span className="eyebrow">Channel</span>
            <span className="relative pr-16">
              <span className="eyebrow">Cost per attendee</span>
            </span>
            <span className="eyebrow text-right">Attendees</span>
            <span className="eyebrow text-right">Spend</span>
            <span className="eyebrow">Health</span>
          </div>
          <ul className="divide-y divide-line">
            {channels.map((c) => {
              const v = c.cost_per_attendee ?? 0;
              const health = cacHealth(v);
              const hasData = c.verified_attendees > 0;
              return (
                <li
                  key={c.campaign_id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_84px_92px_104px] md:items-center"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold">{c.campaign_name}</div>
                    <div className="truncate text-[12.5px] text-muted">
                      {pct(c.show_up_rate)} of {fmt(c.registrants)} registrants came
                    </div>
                  </div>

                  <div className="md:hidden">{hasData && <StatusChip tone={health}>{HEALTH[health]}</StatusChip>}</div>

                  <div className="col-span-2 pr-16 md:col-span-1">
                    <div className="relative h-6">
                      <span
                        className="absolute inset-y-[-6px] border-l-[1.5px] border-dashed"
                        style={{ left: `${refPct}%`, borderColor: "rgb(var(--ink) / 0.45)" }}
                        aria-hidden="true"
                      />
                      {hasData ? (
                        <>
                          <div
                            className="absolute left-0 top-1/2 h-3 -translate-y-1/2 rounded-r-[4px]"
                            style={{ width: `${(v / cacTop) * 100}%`, background: toneColor(health) }}
                          />
                          <span
                            className="num absolute top-1/2 ml-1 -translate-y-1/2 rounded bg-surface px-1 text-[13px] font-semibold"
                            style={{ left: `${(v / cacTop) * 100}%` }}
                          >
                            {inr(v)}
                          </span>
                        </>
                      ) : (
                        <span className="absolute top-1/2 -translate-y-1/2 text-[12.5px] text-muted">No attendees</span>
                      )}
                    </div>
                  </div>

                  <div className="col-span-2 flex gap-4 text-[12.5px] text-muted md:contents md:text-[13.5px] md:text-ink">
                    <span className="num md:text-right">
                      {fmt(c.verified_attendees)}
                      <span className="md:hidden"> attendees</span>
                    </span>
                    <span className="num md:text-right">
                      {inr(c.spend_inr)}
                      <span className="md:hidden"> spent</span>
                    </span>
                  </div>

                  <div className="hidden md:block">{hasData && <StatusChip tone={health}>{HEALTH[health]}</StatusChip>}</div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </div>
  );
}
