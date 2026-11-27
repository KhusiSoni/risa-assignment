"use client";
import { useEffect, useMemo, useRef, useState } from "react";

export type RegPoint = { day: string; registrations: number; spend: number };

const H = 230;
const PAD = { l: 36, r: 14, t: 18, b: 28 };

const dayLabel = (d: string) =>
  new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const monthLabel = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { month: "short" });
const rupees = (n: number) => (n < 0 ? "−₹" : "₹") + Math.abs(Math.round(n)).toLocaleString("en-IN");

function niceStep(max: number) {
  for (const s of [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500]) if (max / s <= 5) return s;
  return Math.ceil(max / 5);
}

/** Daily registrations: area + line, faint grid, labelled peak, crosshair tooltip on hover/touch. */
export function RegChart({ data }: { data: RegPoint[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setW(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const g = useMemo(() => {
    const n = data.length;
    const max = Math.max(1, ...data.map((d) => d.registrations));
    const step = niceStep(max);
    const top = Math.ceil(max / step) * step;
    const innerW = w - PAD.l - PAD.r;
    const x = (i: number) => PAD.l + (n > 1 ? (i / (n - 1)) * innerW : innerW / 2);
    const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
    const pts = data.map((d, i) => [x(i), y(d.registrations)] as const);
    const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join(" ");
    const area = n ? `${line} L${x(n - 1).toFixed(1)} ${y(0)} L${x(0).toFixed(1)} ${y(0)} Z` : "";
    const yTicks = Array.from({ length: top / step + 1 }, (_, k) => k * step);
    const months = data
      .map((d, i) => ({ i, d: d.day }))
      .filter(({ d, i }) => i === 0 || d.slice(8, 10) === "01")
      .filter(({ i }, k, arr) => k === 0 || x(i) - x(arr[k - 1].i) > 34);
    const peak = data.reduce((best, d, i) => (d.registrations > data[best].registrations ? i : best), 0);
    return { n, top, x, y, line, area, yTicks, months, peak, innerW };
  }, [data, w]);

  if (!data.length) return <p className="text-[13px] text-muted">No daily registration data yet.</p>;

  function pick(clientX: number) {
    const rect = wrap.current?.getBoundingClientRect();
    if (!rect) return;
    const rel = (clientX - rect.left - PAD.l) / g.innerW;
    setHover(Math.min(g.n - 1, Math.max(0, Math.round(rel * (g.n - 1)))));
  }

  const peak = data[g.peak];
  const hp = hover != null ? data[hover] : null;
  const hx = hover != null ? g.x(hover) : 0;
  const tipLeft = Math.min(Math.max(hx, 90), w - 90);

  return (
    <div>
      <div ref={wrap} className="relative w-full select-none" style={{ height: H }}>
        <svg
          width={w}
          height={H}
          role="img"
          aria-label={`Daily registrations from ${dayLabel(data[0].day)} to ${dayLabel(data[data.length - 1].day)}. Peak of ${peak.registrations} on ${dayLabel(peak.day)}.`}
          className="block touch-pan-y"
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={() => setHover(null)}
        >
          {g.yTicks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={w - PAD.r} y1={g.y(t)} y2={g.y(t)} stroke="rgb(var(--line))" strokeWidth={1} />
              <text x={PAD.l - 8} y={g.y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="rgb(var(--muted))" className="num">
                {t}
              </text>
            </g>
          ))}
          {g.months.map(({ i, d }) => (
            <text key={d} x={g.x(i)} y={H - 8} fontSize={11} fill="rgb(var(--muted))" textAnchor={i === 0 ? "start" : "middle"}>
              {monthLabel(d)}
            </text>
          ))}

          <path d={g.area} fill="rgb(var(--accent))" fillOpacity={0.12} />
          <path d={g.line} fill="none" stroke="rgb(var(--accent))" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

          {/* emphasised peak */}
          <circle cx={g.x(g.peak)} cy={g.y(peak.registrations)} r={4.5} fill="rgb(var(--accent))" stroke="rgb(var(--surface))" strokeWidth={2} />
          {hover == null && (
            <text
              x={g.x(g.peak)}
              y={g.y(peak.registrations) - 10}
              fontSize={11.5}
              fontWeight={600}
              fill="rgb(var(--ink))"
              textAnchor={g.x(g.peak) > w - 80 ? "end" : g.x(g.peak) < PAD.l + 60 ? "start" : "middle"}
            >
              Peak {peak.registrations} · {dayLabel(peak.day)}
            </text>
          )}

          {hp && (
            <g pointerEvents="none">
              <line x1={hx} x2={hx} y1={PAD.t} y2={H - PAD.b} stroke="rgb(var(--ink))" strokeOpacity={0.35} strokeWidth={1} />
              <circle cx={hx} cy={g.y(hp.registrations)} r={5} fill="rgb(var(--accent))" stroke="rgb(var(--surface))" strokeWidth={2} />
            </g>
          )}
        </svg>

        {hp && (
          <div
            className="panel pointer-events-none absolute top-0 z-10 w-[170px] -translate-x-1/2 px-3 py-2 text-[12.5px] shadow-lg shadow-black/5"
            style={{ left: tipLeft }}
          >
            <div className="eyebrow">{dayLabel(hp.day)}</div>
            <div className="mt-1 flex justify-between gap-3">
              <span className="text-muted">Registrations</span>
              <span className="num font-semibold">{hp.registrations}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-muted">Spend</span>
              <span className="num font-semibold">{rupees(hp.spend)}</span>
            </div>
          </div>
        )}
      </div>

      <details className="group mt-3">
        <summary className="cursor-pointer text-[12.5px] font-semibold text-muted hover:text-ink">Show as table</summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-line">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-sunken text-left">
              <tr>
                <th className="px-3 py-2 font-semibold">Day</th>
                <th className="px-3 py-2 text-right font-semibold">Registrations</th>
                <th className="px-3 py-2 text-right font-semibold">Spend</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.day} className="border-t border-line">
                  <td className="px-3 py-1.5 font-mono text-[12px]">{d.day}</td>
                  <td className="num px-3 py-1.5 text-right">{d.registrations}</td>
                  <td className="num px-3 py-1.5 text-right">{rupees(d.spend)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
