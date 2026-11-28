import { supabaseAdmin } from "@/lib/supabase";
import { liveTotals, cac, cacHealth, inr, lakh, fmt } from "@/lib/metrics";
import type { Campaign, Target, FunnelStage, RegStatus, DailyMetric } from "@/lib/types";
import { RegChart, type RegPoint } from "@/components/RegChart";
import { Notice, SectionHead, StatusChip, ToneGlyph, toneColor, type Tone } from "@/components/ui";

export const dynamic = "force-dynamic";

async function load() {
  const sb = supabaseAdmin();
  const [c, t, f, r, d] = await Promise.all([
    sb.from("campaigns").select("*"),
    sb.from("targets").select("*"),
    sb.from("funnel_stages").select("*").order("stage_order"),
    sb.from("reg_status").select("*"),
    sb.from("daily_metrics").select("*").order("day"),
  ]);
  const err = c.error || t.error || f.error || r.error || d.error;
  if (err) throw new Error(err.message);
  return {
    campaigns: (c.data ?? []) as Campaign[],
    targets: Object.fromEntries((t.data ?? []).map((x) => [x.scenario, x])) as Record<string, Target | undefined>,
    funnel: (f.data ?? []) as FunnelStage[],
    regStatus: (r.data ?? []) as RegStatus[],
    daily: (d.data ?? []) as DailyMetric[],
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
          <code className="font-mono">schema.sql</code> and <code className="font-mono">seed.sql</code> have been run.
        </Notice>
      </div>
    );
  }

  const { campaigns, targets, funnel, regStatus, daily } = data;
  const m = liveTotals(campaigns);
  const hist = { attendees: targets.historical?.attendees ?? 1925, cac: targets.historical?.blended_cac ?? 142 };
  const base = { attendees: targets.base?.attendees ?? 2810, budget: targets.base?.budget_inr ?? 300000, cac: targets.base?.blended_cac ?? 107 };
  const stretch = { attendees: targets.stretch?.attendees ?? 3958 };
  const counted = campaigns.filter((c) => c.status !== "planned").length;

  // ---- ticket hero (one scale for fill, markers and labels) ----
  const scaleMax = Math.max(stretch.attendees, m.attendees);
  const at = (v: number) => Math.min(100, (v / scaleMax) * 100);
  const baseShare = m.attendees / base.attendees;
  const toGo = base.attendees - m.attendees;
  const markers = [
    { label: "2025", value: hist.attendees, align: "center" },
    { label: "Base", value: base.attendees, align: "center" },
    { label: "Stretch", value: stretch.attendees, align: "end" },
  ] as const;

  // ---- KPI tones ----
  const cacTone: Tone = m.blendedCac <= base.cac ? "good" : m.blendedCac <= hist.cac ? "warn" : "bad";
  const cacNote = cacTone === "good" ? "On target" : cacTone === "warn" ? "Above target" : "Above 2025 level";
  const histRate = funnel.length >= 2 ? funnel[funnel.length - 1].value / funnel[funnel.length - 2].value : 0.6875;
  const rateGap = m.regToAttend - histRate;
  const rateTone: Tone = rateGap >= 0 ? "good" : rateGap >= -0.03 ? "warn" : "bad";
  const rateNote = rateTone === "good" ? "Holding 2025 rate" : `${(Math.abs(rateGap) * 100).toFixed(1)} pts below 2025`;
  const spendShare = m.spend / base.budget;

  // ---- funnel: each bar is the share of the previous stage that made it through ----
  const steps = funnel.map((s, i) => ({ ...s, conv: i ? s.value / funnel[i - 1].value : null }));
  const weakest = steps.reduce((w, s, i) => (s.conv != null && (w < 0 || s.conv < (steps[w].conv ?? 1)) ? i : w), -1);

  // ---- registration status ----
  const statusTotal = regStatus.reduce((s, x) => s + x.count, 0) || 1;
  const statuses = [
    ...STATUS_ORDER.map((o) => ({ ...o, count: regStatus.find((r) => r.status === o.key)?.count ?? 0 })),
    ...regStatus
      .filter((r) => !STATUS_ORDER.some((o) => o.key === r.status))
      .map((r) => ({ key: r.status, label: r.status, tone: "neutral" as Tone, count: r.count })),
  ].filter((s) => s.count > 0);

  // ---- daily series: first to last day with registrations, zeros kept ----
  const first = daily.findIndex((d) => d.registrations > 0);
  const last = daily.length - 1 - [...daily].reverse().findIndex((d) => d.registrations > 0);
  const series: RegPoint[] =
    first >= 0 ? daily.slice(first, last + 1).map((d) => ({ day: d.day, registrations: d.registrations, spend: d.spend_inr })) : [];

  // ---- channel efficiency ----
  const channels = campaigns
    .map((c) => ({ c, v: cac(c) }))
    .sort((a, b) => (a.c.attendees ? a.v : Infinity) - (b.c.attendees ? b.v : Infinity));
  const cacMax = Math.max(base.cac, ...channels.map((r) => r.v));
  const cacTop = Math.ceil(cacMax / 50) * 50;
  const refPct = (base.cac / cacTop) * 100;

  return (
    <div className="space-y-12">
      {/* ===== hero ticket ===== */}
      <section aria-labelledby="admit-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="eyebrow">CampusFest 2026 · Mumbai</div>
            <h1 id="admit-title" className="h-display mt-1.5 text-[40px] lg:text-[48px]">
              Attendee growth
            </h1>
          </div>
          <div className="text-[13px] text-muted">Live from the campaign table · {counted} campaigns counted</div>
        </div>

        <div className="ticket">
          <div className="min-w-0 p-6 sm:p-8">
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-white/75">Verified attendees · campaign-attributed</div>
            <div className="h-display num mt-2 text-[76px] sm:text-[104px]">{fmt(m.attendees)}</div>
            <p className="mt-2 max-w-[46ch] text-[14.5px] text-white/85">
              {m.attendees > hist.attendees
                ? `${fmt(m.attendees - hist.attendees)} past 2025's ${fmt(hist.attendees)}.`
                : m.attendees === hist.attendees
                  ? `Level with 2025's ${fmt(hist.attendees)}.`
                  : `${fmt(hist.attendees - m.attendees)} short of 2025's ${fmt(hist.attendees)}.`}{" "}
              Walk-ins (125 in 2025) and planned campaigns are not counted; targets use the same basis.
            </p>

            {/* target track, drawn to scale */}
            <div className="mt-8" aria-hidden="true">
              <div className="relative h-2.5 rounded-full bg-white/20">
                <div className="absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `${at(m.attendees)}%` }} />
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
                {toGo > 0 ? `${fmt(toGo)} attendees to go` : `Cleared by ${fmt(-toGo)}`}
              </div>
            </div>
            <dl className="space-y-1.5 border-t border-white/25 pt-4 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-white/75">Stretch</dt>
                <dd className="num font-semibold">{Math.round((m.attendees / stretch.attendees) * 100)}%</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-white/75">Registrations</dt>
                <dd className="num font-semibold">{fmt(m.registrations)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* ===== KPI strip ===== */}
      <section aria-label="Key numbers" className="panel grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
        <div className="p-5 sm:p-6">
          <div className="eyebrow">Spend vs base plan</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="h-display num text-[40px]">{lakh(m.spend)}</span>
            <span className="text-[13px] text-muted">of {lakh(base.budget)}</span>
          </div>
          <div className="mt-3 h-2 rounded-full bg-sunken" aria-hidden="true">
            <div
              className="h-full rounded-full"
              style={{ width: `${Math.min(100, spendShare * 100)}%`, background: spendShare > 1 ? toneColor("bad") : "rgb(var(--ink))" }}
            />
          </div>
          <div className="num mt-2 text-[13px] text-muted">
            {Math.round(spendShare * 100)}% used · {inr(Math.max(0, base.budget - m.spend))} left
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div className="eyebrow">Blended cost per attendee</div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="h-display num text-[40px]">{inr(m.blendedCac)}</span>
            <StatusChip tone={cacTone}>{cacNote}</StatusChip>
          </div>
          <div className="num mt-3 text-[13px] text-muted">
            Target {inr(base.cac)} · 2025 {inr(hist.cac)}
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div className="eyebrow">Registration → attendance</div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="h-display num text-[40px]">{(m.regToAttend * 100).toFixed(1)}%</span>
            <StatusChip tone={rateTone}>{rateNote}</StatusChip>
          </div>
          <div className="num mt-3 text-[13px] text-muted">
            {fmt(m.attendees)} of {fmt(m.registrations)} registrations · 2025 {(histRate * 100).toFixed(1)}%
          </div>
        </div>
      </section>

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
      <section aria-labelledby="daily-title">
        <SectionHead id="daily-title" eyebrow="CampusFest 2025 · per day" title="Daily registrations" note="Hover or tap the chart to read any day." />
        <div className="panel p-4 sm:p-6">
          <RegChart data={series} />
        </div>
      </section>

      {/* ===== channel efficiency ===== */}
      <section aria-labelledby="channels-title">
        <SectionHead
          id="channels-title"
          eyebrow="Live · cost per attendee"
          title="Channel efficiency"
          note={
            <>
              Dashed line is the {inr(base.cac)} base-case target. Efficient under ₹120, watch ₹120–250, costly above ₹250.
            </>
          }
        />
        <div className="panel">
          <div className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_84px_92px_104px] gap-4 border-b border-line px-5 py-3 md:grid">
            <span className="eyebrow">Campaign</span>
            <span className="relative pr-16">
              <span className="eyebrow">Cost per attendee</span>
            </span>
            <span className="eyebrow text-right">Attendees</span>
            <span className="eyebrow text-right">Spend</span>
            <span className="eyebrow">Health</span>
          </div>
          <ul className="divide-y divide-line">
            {channels.map(({ c, v }) => {
              const health = cacHealth(v);
              const hasData = c.attendees > 0;
              return (
                <li
                  key={c.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_84px_92px_104px] md:items-center"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold">{c.name}</div>
                    <div className="truncate text-[12.5px] text-muted">
                      {c.owner}
                      {c.status !== "active" && <span className="capitalize"> · {c.status}</span>}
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
                            className="num absolute top-1/2 -translate-y-1/2 ml-1 rounded bg-surface px-1 text-[13px] font-semibold"
                            style={{ left: `${(v / cacTop) * 100}%` }}
                          >
                            {inr(v)}
                          </span>
                        </>
                      ) : (
                        <span className="absolute top-1/2 -translate-y-1/2 text-[12.5px] text-muted">No attendees yet</span>
                      )}
                    </div>
                  </div>

                  <div className="col-span-2 flex gap-4 text-[12.5px] text-muted md:contents md:text-[13.5px] md:text-ink">
                    <span className="num md:text-right">
                      {fmt(c.attendees)}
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
