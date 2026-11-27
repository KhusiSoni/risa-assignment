import { supabaseAdmin } from "@/lib/supabase";
import { liveTotals, cac, cacHealth, regToAttend, inr } from "@/lib/metrics";
import type { Campaign, Target, FunnelStage, RegStatus, DailyMetric } from "@/lib/types";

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
    targets: Object.fromEntries((t.data ?? []).map((x) => [x.scenario, x])) as Record<string, Target>,
    funnel: (f.data ?? []) as FunnelStage[],
    regStatus: (r.data ?? []) as RegStatus[],
    daily: (d.data ?? []) as DailyMetric[],
  };
}

function SetupCard({ message }: { message: string }) {
  return (
    <div className="card p-6">
      <h2 className="font-display text-lg font-semibold">Finish setup to see live data</h2>
      <p className="mt-2 text-sm text-muted">
        The dashboard reads from Supabase. Copy <code>.env.example</code> to <code>.env.local</code>, fill in the keys, run{" "}
        <code>supabase/schema.sql</code> then <code>supabase/seed.sql</code>, and reload. See the README.
      </p>
      <p className="mt-3 text-xs text-bad">Error: {message}</p>
    </div>
  );
}

export default async function Dashboard() {
  let data;
  try {
    data = await load();
  } catch (e) {
    return <SetupCard message={(e as Error).message} />;
  }
  const { campaigns, targets, funnel, regStatus, daily } = data;
  const m = liveTotals(campaigns);
  const hist = targets.historical, base = targets.base, stretch = targets.stretch;
  const maxFunnel = funnel[0]?.value ?? 1;
  const statusColor: Record<string, string> = { confirmed: "good", waitlisted: "warn", interested: "muted", cancelled: "bad" };
  const totalStatus = regStatus.reduce((s, x) => s + x.count, 0) || 1;
  const regSeries = daily.filter((x) => x.registrations > 0).map((x) => x.registrations);
  const maxReg = Math.max(1, ...regSeries);

  const tiles = [
    {
      label: "Attendees (live)",
      value: m.attendees.toLocaleString("en-IN"),
      sub: `${m.attendees - (hist?.attendees ?? 0) >= 0 ? "+" : ""}${(m.attendees - (hist?.attendees ?? 0)).toLocaleString("en-IN")} vs ${hist?.attendees.toLocaleString("en-IN")} historical`,
      pct: Math.min(100, (m.attendees / (stretch?.attendees ?? 4000)) * 100),
      foot: `Base ${base?.attendees.toLocaleString("en-IN")} · Stretch ${stretch?.attendees.toLocaleString("en-IN")}`,
    },
    { label: "Marketing spend", value: inr(m.spend), sub: `of ${inr(base?.budget_inr ?? 0)} base plan`, pct: Math.min(100, (m.spend / (base?.budget_inr ?? 1)) * 100) },
    { label: "Blended CAC", value: inr(m.blendedCac), sub: `base target ${inr(base?.blended_cac ?? 0)} · historical ₹131`, pct: null },
    { label: "Reg → Attend", value: (m.regToAttend * 100).toFixed(1) + "%", sub: "historical 73.6% — hold to protect targets", pct: m.regToAttend * 100 },
  ];

  return (
    <div className="space-y-7">
      {/* KPIs */}
      <section>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Targets vs actuals · live</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map((t) => (
            <div key={t.label} className="card p-4">
              <div className="text-xs font-semibold text-muted">{t.label}</div>
              <div className="tnum mt-1 font-display text-2xl font-bold tracking-tight">{t.value}</div>
              <div className="mt-1 text-xs text-muted">{t.sub}</div>
              {t.pct != null && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${t.pct}%` }} />
                </div>
              )}
              {t.foot && <div className="mt-1 text-xs text-muted">{t.foot}</div>}
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        {/* Funnel */}
        <section>
          <div className="mb-3 flex items-baseline gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Acquisition funnel</h2>
            <span className="text-xs text-muted">historical — CampusFest 2025</span>
          </div>
          <div className="card space-y-2 p-4">
            {funnel.map((s, i) => {
              const prev = i ? funnel[i - 1].value : null;
              const conv = prev ? (s.value / prev) * 100 : null;
              return (
                <div key={s.stage_order}>
                  {conv != null && (
                    <div className="py-0.5 text-center text-[11px] text-muted">
                      ↓ {conv.toFixed(conv < 10 ? 1 : 0)}% of {funnel[i - 1].stage.toLowerCase()}
                    </div>
                  )}
                  <div className="grid grid-cols-[110px_1fr_auto] items-center gap-3 sm:grid-cols-[150px_1fr_auto]">
                    <div className="text-[13px] font-semibold">{s.stage}</div>
                    <div className="relative h-7 overflow-hidden rounded-md bg-subtle">
                      <div className="absolute inset-y-0 left-0 rounded-md bg-brand" style={{ width: `${Math.max(4, (s.value / maxFunnel) * 100)}%` }} />
                    </div>
                    <div className="tnum min-w-[72px] text-right text-[13px] font-bold">{s.value.toLocaleString("en-IN")}</div>
                  </div>
                </div>
              );
            })}
            <p className="pt-1 text-[11px] text-muted">
              <b className="text-ink">Source:</b> impressions &amp; sessions from Daily Marketing; registrations &amp; attendees are de-duplicated person-level records.
            </p>
          </div>
        </section>

        {/* Reg status + sparkline */}
        <section className="space-y-5">
          <div>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Registration quality</h2>
            <div className="card p-4">
              {regStatus.map((s) => (
                <div key={s.status} className="mb-2 flex items-center gap-3">
                  <div className="w-20 text-[13px] font-semibold capitalize">{s.status}</div>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-subtle">
                    <div className="h-full rounded-full" style={{ width: `${(s.count / totalStatus) * 100}%`, background: `rgb(var(--${statusColor[s.status] ?? "muted"}))` }} />
                  </div>
                  <div className="tnum w-12 text-right text-[13px] font-bold">{s.count.toLocaleString("en-IN")}</div>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Daily registrations</h2>
            <div className="card p-4">
              <svg viewBox="0 0 320 60" preserveAspectRatio="none" className="block h-16 w-full">
                {(() => {
                  const pts = regSeries.map((v, i) => [(i / (regSeries.length - 1)) * 320, 60 - 4 - (v / maxReg) * 50]);
                  const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
                  const area = `M0 60 ${pts.map((p) => "L" + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ")} L320 60 Z`;
                  return (
                    <>
                      <path d={area} fill="rgb(var(--brand))" opacity="0.13" />
                      <path d={line} fill="none" stroke="rgb(var(--brand))" strokeWidth="2" strokeLinejoin="round" />
                    </>
                  );
                })()}
              </svg>
              <p className="pt-2 text-[11px] text-muted">
                Peak <b className="text-ink">{maxReg}</b> regs/day near launch windows; a clear lift after the revised plan (mid-Mar).
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Channel efficiency */}
      <section>
        <div className="mb-3 flex items-baseline gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Channel efficiency</h2>
          <span className="text-xs text-muted">cost per attendee · live from your campaign table</span>
        </div>
        <div className="scroll-x card">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead>
              <tr className="bg-subtle text-[11px] uppercase tracking-wide text-muted">
                <th className="px-3 py-2.5 text-left">Campaign</th>
                <th className="px-3 py-2.5 text-left">Owner</th>
                <th className="px-3 py-2.5 text-left">Status</th>
                <th className="px-3 py-2.5 text-right">Spend</th>
                <th className="px-3 py-2.5 text-right">Attendees</th>
                <th className="px-3 py-2.5 text-right">Reg→Att</th>
                <th className="px-3 py-2.5 text-right">Cost / attendee</th>
                <th className="px-3 py-2.5 text-left">Health</th>
              </tr>
            </thead>
            <tbody>
              {[...campaigns]
                .sort((a, b) => cac(a) - cac(b))
                .map((c) => {
                  const v = cac(c);
                  const hl = cacHealth(v);
                  return (
                    <tr key={c.id} className="border-t border-line">
                      <td className="px-3 py-2.5 font-semibold">{c.name}</td>
                      <td className="px-3 py-2.5 text-muted">{c.owner}</td>
                      <td className="px-3 py-2.5">
                        <span className="chip" style={{ background: `rgb(var(--${c.status === "active" ? "good" : c.status === "paused" ? "bad" : "muted"}) / 0.15)`, color: `rgb(var(--${c.status === "active" ? "good" : c.status === "paused" ? "bad" : "muted"}))` }}>
                          {c.status}
                        </span>
                      </td>
                      <td className="tnum px-3 py-2.5 text-right">{inr(c.spend_inr)}</td>
                      <td className="tnum px-3 py-2.5 text-right">{c.attendees.toLocaleString("en-IN")}</td>
                      <td className="tnum px-3 py-2.5 text-right">{(regToAttend(c) * 100).toFixed(0)}%</td>
                      <td className="tnum px-3 py-2.5 text-right font-bold">{c.attendees ? inr(v) : "—"}</td>
                      <td className="px-3 py-2.5">
                        <span className="chip" style={{ background: `rgb(var(--${hl}) / 0.15)`, color: `rgb(var(--${hl}))` }}>
                          {hl === "good" ? "efficient" : hl === "warn" ? "watch" : "costly"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-muted">
          <b className="text-ink">Health:</b> cost per attendee vs the ₹105 base-case blended target — efficient &lt;₹120, watch ₹120–250, costly &gt;₹250. Paid Social &amp; Creators run 2–5× the efficient channels.
        </p>
      </section>
    </div>
  );
}
