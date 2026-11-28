"use client";
import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import type { Campaign, CampaignProgress, PlanMeta } from "@/lib/types";
import { cacHealth, day, fmt, inr, lakh, pct, planTotals, signalLabel, signalTone } from "@/lib/metrics";
import { Notice, PageHead, StatusChip, ToneGlyph, type Tone } from "@/components/ui";
import { IconChevron, IconPlus, IconTrash } from "@/components/icons";
import { ResetDemoButton } from "@/components/ResetDemoButton";

type NumField =
  | "budget_inr" | "spend_inr" | "registrations" | "reg_last_7d" | "attendees"
  | "target_registrations" | "target_attendees" | "show_up_rate"
  | "sessions" | "colleges_signed" | "group_registrations" | "messages_sent" | "opt_outs" | "confirmed_48h" | "cancellations";

const STATUSES: Campaign["status"][] = ["active", "paused", "planned"];
const HEALTH: Record<"good" | "warn" | "bad", string> = { good: "Efficient", warn: "Watch", bad: "Costly" };
const BASE_CAC = 107; // 2026 base-case cost per attendee (targets table)
const BET_NAMES: Record<number, string> = {
  1: "Referral engine",
  2: "College blitz",
  3: "Search & community",
  4: "Show-up guarantee",
  5: "Paid & creators",
};

/** Plan inputs every campaign has, then the leading-signal inputs each bet's scale/change/stop rule reads. */
const PLAN_INPUTS: { key: NumField; label: string; hint?: string }[] = [
  { key: "target_registrations", label: "Target registrations" },
  { key: "target_attendees", label: "Target attendees" },
  { key: "show_up_rate", label: "Expected show-up %", hint: "2025 rate for this channel" },
  { key: "attendees", label: "Verified attendees", hint: "after the event" },
];
const SIGNAL_INPUTS: Record<number, { key: NumField; label: string }[]> = {
  2: [
    { key: "colleges_signed", label: "Colleges signed" },
    { key: "group_registrations", label: "Group registrations" },
  ],
  3: [
    { key: "sessions", label: "Landing sessions" },
    { key: "messages_sent", label: "Community messages sent" },
    { key: "opt_outs", label: "Opt-outs" },
  ],
  4: [
    { key: "confirmed_48h", label: "Confirmed within 48 h (all registrants)" },
    { key: "cancellations", label: "Cancellations (all registrants)" },
  ],
};

type SaveState = { kind: "idle" | "saving" | "saved" | "error"; msg?: string };

async function api(method: string, body?: unknown, query = "", path = "/api/campaigns") {
  const r = await fetch(`${path}${query}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Request failed (${r.status})`);
  return j;
}

export default function CampaignsPage() {
  const [rows, setRows] = useState<CampaignProgress[] | null>(null);
  const [meta, setMeta] = useState<PlanMeta | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [adding, setAdding] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const saved = useRef<Record<string, CampaignProgress>>({});

  async function load() {
    try {
      const [data, plan] = await Promise.all([api("GET") as Promise<CampaignProgress[]>, api("GET", undefined, "", "/api/plan")]);
      setRows(data);
      setMeta(plan.meta ?? null);
      saved.current = Object.fromEntries(data.map((c) => [c.id, c]));
      setLoadErr("");
    } catch (e) {
      setLoadErr((e as Error).message);
    }
  }
  useEffect(() => {
    load();
  }, []);

  async function persist(id: string, fields: Partial<Campaign>) {
    setSave({ kind: "saving" });
    try {
      await api("PATCH", { id, fields });
      setSave({ kind: "saved" });
      await load(); // pace, projections and badges are computed in the database
    } catch (e) {
      setSave({ kind: "error", msg: (e as Error).message });
    }
  }

  function edit(id: string, fields: Partial<CampaignProgress>) {
    setRows((rs) => rs && rs.map((r) => (r.id === id ? { ...r, ...fields } : r)));
  }

  function commit(id: string, field: keyof Campaign) {
    const row = rows?.find((r) => r.id === id);
    if (!row || saved.current[id]?.[field] === row[field]) return;
    persist(id, { [field]: row[field] } as Partial<Campaign>);
  }

  function setField(id: string, fields: Partial<Campaign>) {
    edit(id, fields);
    persist(id, fields);
  }

  async function remove(id: string) {
    setConfirmId(null);
    setRows((rs) => rs && rs.filter((r) => r.id !== id));
    setSave({ kind: "saving" });
    try {
      await api("DELETE", undefined, `?id=${encodeURIComponent(id)}`);
      setSave({ kind: "saved" });
      load();
    } catch (e) {
      setSave({ kind: "error", msg: (e as Error).message });
      load();
    }
  }

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSave({ kind: "saving" });
    try {
      const bet = Number(f.get("bet")) || null;
      await api("POST", {
        name: String(f.get("name") ?? "").trim(),
        channel: String(f.get("channel") ?? "").trim() || "other",
        owner: String(f.get("owner") ?? "").trim() || "Unassigned",
        status: f.get("status"),
        bet,
        budget_inr: Number(f.get("budget_inr")) || 0,
        target_registrations: Number(f.get("target_registrations")) || 0,
      });
      setSave({ kind: "saved" });
      setAdding(false);
      load();
    } catch (err) {
      setSave({ kind: "error", msg: (err as Error).message });
    }
  }

  const totals = rows ? planTotals(rows) : null;
  const costTone: Tone = !totals?.costPerExpected ? "neutral" : totals.costPerExpected <= BASE_CAC ? "good" : totals.costPerExpected <= 142 ? "warn" : "bad";
  const projTone: Tone = !totals ? "neutral" : totals.projectedAttendees >= totals.targetAttendees ? "good" : totals.projectedAttendees >= 0.9 * totals.targetAttendees ? "warn" : "bad";

  // ---- inputs ----
  const shown = (c: CampaignProgress, key: NumField) => (key === "show_up_rate" ? Math.round(c.show_up_rate * 1000) / 10 : c[key]);
  const numInput = (c: CampaignProgress, key: NumField, label: string, idSuffix = "", className = "cell") => (
    <input
      id={`${c.id}-${key}${idSuffix}`}
      aria-label={`${label} for ${c.name}`}
      type="number"
      inputMode="decimal"
      min={0}
      step={key === "show_up_rate" ? 0.1 : 1}
      value={shown(c, key)}
      onChange={(e) => {
        const v = e.target.value === "" ? 0 : Number(e.target.value);
        edit(c.id, { [key]: key === "show_up_rate" ? v / 100 : v } as Partial<CampaignProgress>);
      }}
      onBlur={() => commit(c.id, key)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className={className}
    />
  );

  const statusSelect = (c: CampaignProgress, className: string) => (
    <select
      aria-label={`Status for ${c.name}`}
      value={c.status}
      onChange={(e) => setField(c.id, { status: e.target.value as Campaign["status"] })}
      className={className}
    >
      {STATUSES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </select>
  );

  const deleteControl = (c: CampaignProgress) =>
    confirmId === c.id ? (
      <span className="inline-flex items-center gap-1.5">
        <button type="button" onClick={() => remove(c.id)} className="btn btn-danger btn-sm">
          Delete
        </button>
        <button type="button" onClick={() => setConfirmId(null)} className="btn btn-quiet btn-sm">
          Keep
        </button>
      </span>
    ) : (
      <button
        type="button"
        onClick={() => setConfirmId(c.id)}
        aria-label={`Delete ${c.name}`}
        className="grid h-8 w-8 place-items-center rounded-md text-muted transition-colors hover:bg-sunken hover:text-bad"
      >
        <IconTrash size={17} />
      </button>
    );

  const toggle = (c: CampaignProgress, compact = false) => (
    <button
      type="button"
      onClick={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))}
      aria-expanded={!!open[c.id]}
      aria-controls={`inputs-${c.id}${compact ? "" : "-m"}`}
      aria-label={compact ? `Plan and signal inputs for ${c.name}` : undefined}
      title={compact ? "Plan and signal inputs" : undefined}
      className={compact ? "grid h-8 w-8 place-items-center rounded-md text-muted transition-colors hover:bg-sunken hover:text-ink" : "btn btn-quiet btn-sm"}
    >
      {!compact && "Inputs"}
      <IconChevron size={compact ? 17 : 15} className={`transition-transform ${open[c.id] ? "rotate-90" : ""}`} />
    </button>
  );

  const betTag = (c: CampaignProgress) =>
    c.bet ? (
      <span className="inline-block whitespace-nowrap rounded-full bg-accent/10 px-2 py-[2px] text-[11px] font-semibold text-accent">
        Bet {c.bet} · {BET_NAMES[c.bet] ?? ""}
      </span>
    ) : null;

  const paceCell = (c: CampaignProgress) =>
    c.is_acquisition ? (
      <span className="inline-flex flex-col items-start gap-1">
        <StatusChip tone={signalTone(c.pace_status)}>{signalLabel(c.pace_status)}</StatusChip>
        {c.pace_ratio != null && <span className="num text-[12px] text-muted">{pct(c.pace_ratio)} of plan</span>}
      </span>
    ) : (
      <span className="text-[12.5px] text-muted">Support programme</span>
    );

  const projCell = (c: CampaignProgress) => {
    if (!c.is_acquisition) return <span className="text-muted">—</span>;
    const tone: Tone = !c.target_attendees ? "neutral" : c.projected_attendees >= c.target_attendees ? "good" : "warn";
    return (
      <div className="text-right">
        <div className="num inline-flex items-center gap-1.5 font-semibold">
          {c.target_attendees > 0 && <ToneGlyph tone={tone} />}
          {c.target_attendees > 0 && <span className="sr-only">{tone === "good" ? "On or above target:" : "Below target:"}</span>}
          {fmt(c.projected_attendees)}
        </div>
        <div className="num text-[12px] text-muted">target {fmt(c.target_attendees)}</div>
      </div>
    );
  };

  const costCell = (c: CampaignProgress) => {
    if (c.cost_per_expected_attendee == null) return <span className="text-muted">—</span>;
    const h = cacHealth(c.cost_per_expected_attendee);
    return (
      <span className="inline-flex items-center gap-1.5" title={HEALTH[h]}>
        <ToneGlyph tone={h} />
        <span className="num font-semibold">{inr(c.cost_per_expected_attendee)}</span>
        <span className="text-[12px] text-muted">{HEALTH[h]}</span>
      </span>
    );
  };

  const inputsPanel = (c: CampaignProgress, idSuffix = "") => {
    const signals = c.bet ? SIGNAL_INPUTS[c.bet] ?? [] : [];
    return (
      <div id={`inputs-${c.id}${idSuffix}`} className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        {PLAN_INPUTS.map((f) => (
          <label key={f.key} htmlFor={`${c.id}-${f.key}${idSuffix}-in`} className="block">
            <span className="label">
              {f.label}
              {f.hint && <span className="font-normal"> · {f.hint}</span>}
            </span>
            {numInput(c, f.key, f.label, `${idSuffix}-in`, "field num py-1.5 text-right")}
          </label>
        ))}
        {signals.map((f) => (
          <label key={f.key} htmlFor={`${c.id}-${f.key}${idSuffix}-in`} className="block">
            <span className="label">{f.label}</span>
            {numInput(c, f.key, f.label, `${idSuffix}-in`, "field num py-1.5 text-right")}
          </label>
        ))}
        <label htmlFor={`${c.id}-bet${idSuffix}`} className="block">
          <span className="label">Bet</span>
          <select
            id={`${c.id}-bet${idSuffix}`}
            value={c.bet ?? ""}
            onChange={(e) => setField(c.id, { bet: e.target.value ? Number(e.target.value) : null })}
            className="field py-1.5"
          >
            <option value="">None</option>
            {[1, 2, 3, 4, 5].map((b) => (
              <option key={b} value={b}>
                Bet {b} · {BET_NAMES[b]}
              </option>
            ))}
          </select>
        </label>
        <div className="text-[12.5px] text-muted sm:col-span-2 lg:col-span-3 lg:self-end">
          Window {c.start_date ? day(c.start_date) : "—"} to {c.end_date ? day(c.end_date) : "—"} · day {c.days_elapsed} of {c.days_total},{" "}
          {c.days_left} left. Plan to date {fmt(c.plan_registrations_to_date)} registrations; projected {fmt(c.projected_registrations)} by the end.
        </div>
      </div>
    );
  };

  return (
    <div>
      <PageHead
        eyebrow="Execution · 2026 plan"
        title="Campaigns"
        actions={
          <>
            <ResetDemoButton onDone={load} />
            <button type="button" onClick={() => setAdding((v) => !v)} className="btn btn-primary" aria-expanded={adding}>
              <IconPlus size={17} />
              New campaign
            </button>
          </>
        }
      >
        The five bets as campaigns, with their 2026 budgets and targets.{" "}
        {meta && (
          <>
            Actuals are <b className="text-ink">{meta.simulated ? "simulated" : "recorded"}</b> as of {day(meta.as_of)}, for an event on{" "}
            {day(meta.event_start)}.{" "}
          </>
        )}
        Edit any number and the pace, projections, badges and Overview recompute. Changes save when you leave a field.
      </PageHead>

      {/* plan totals */}
      {totals && (
        <div className="panel mb-6 flex flex-wrap items-center gap-x-10 gap-y-4 px-5 py-4">
          <div>
            <div className="eyebrow">Registrations</div>
            <div className="h-display num mt-1 text-[30px]">{fmt(totals.registrations)}</div>
            <div className="num text-[12.5px] text-muted">
              plan to date {fmt(totals.planToDate)} · target {fmt(totals.targetRegistrations)}
            </div>
          </div>
          <div>
            <div className="eyebrow">Projected attendees</div>
            <div className="mt-1 flex items-center gap-2.5">
              <span className="h-display num text-[30px]">{fmt(totals.projectedAttendees)}</span>
              <StatusChip tone={projTone}>target {fmt(totals.targetAttendees)}</StatusChip>
            </div>
          </div>
          <div>
            <div className="eyebrow">Marketing spend</div>
            <div className="h-display num mt-1 text-[30px]">{lakh(totals.spend)}</div>
            <div className="num text-[12.5px] text-muted">
              of {lakh(totals.budget)} · ops {inr(totals.opsSpend)} of {inr(totals.opsBudget)}
            </div>
          </div>
          <div>
            <div className="eyebrow">Cost / expected attendee</div>
            <div className="mt-1 flex items-center gap-2.5">
              <span className="h-display num text-[30px]">{totals.costPerExpected ? inr(totals.costPerExpected) : "—"}</span>
              <StatusChip tone={costTone}>target {inr(BASE_CAC)}</StatusChip>
            </div>
          </div>
          <div className="ml-auto text-[13px]" aria-live="polite">
            {save.kind === "saving" && <span className="text-muted">Saving…</span>}
            {save.kind === "saved" && <span className="text-muted">All changes saved</span>}
            {save.kind === "error" && <span className="font-semibold text-bad">Couldn&apos;t save: {save.msg}</span>}
          </div>
        </div>
      )}

      {adding && (
        <form onSubmit={add} className="panel mb-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <div className="lg:col-span-2">
            <label htmlFor="new-name" className="label">
              Campaign name
            </label>
            <input id="new-name" name="name" required placeholder="e.g. Hostel notice boards" className="field" />
          </div>
          <div>
            <label htmlFor="new-channel" className="label">
              Channel
            </label>
            <input id="new-channel" name="channel" placeholder="e.g. offline" className="field" />
          </div>
          <div>
            <label htmlFor="new-owner" className="label">
              Owner
            </label>
            <input id="new-owner" name="owner" placeholder="Unassigned" className="field" />
          </div>
          <div>
            <label htmlFor="new-bet" className="label">
              Bet
            </label>
            <select id="new-bet" name="bet" defaultValue="" className="field">
              <option value="">None</option>
              {[1, 2, 3, 4, 5].map((b) => (
                <option key={b} value={b}>
                  Bet {b} · {BET_NAMES[b]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="new-status" className="label">
              Status
            </label>
            <select id="new-status" name="status" defaultValue="planned" className="field capitalize">
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="new-budget" className="label">
              Budget ₹
            </label>
            <input id="new-budget" name="budget_inr" type="number" min={0} inputMode="numeric" placeholder="0" className="field num" />
          </div>
          <div>
            <label htmlFor="new-target" className="label">
              Target registrations
            </label>
            <input id="new-target" name="target_registrations" type="number" min={0} inputMode="numeric" placeholder="0" className="field num" />
          </div>
          <div className="flex gap-2 lg:col-span-4">
            <button type="submit" className="btn btn-primary">
              Add campaign
            </button>
            <button type="button" onClick={() => setAdding(false)} className="btn btn-quiet">
              Cancel
            </button>
          </div>
        </form>
      )}

      {loadErr && (
        <Notice title="Couldn't load campaigns">
          {loadErr}. Check the Supabase environment variables and that schema.sql, plan2026.sql and seed.sql have run.
        </Notice>
      )}
      {!rows && !loadErr && <div className="panel p-6 text-[14px] text-muted">Loading campaigns…</div>}

      {rows && rows.length === 0 && (
        <div className="panel p-8 text-center text-[14px] text-muted">No campaigns yet. Add the first one with New campaign.</div>
      )}

      {rows && rows.length > 0 && (
        <>
          {/* desktop / tablet table */}
          <div className="panel hidden overflow-x-auto md:block">
            <table className="w-full min-w-[1040px] text-[14px]">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="px-4 py-3 font-normal"><span className="eyebrow">Campaign</span></th>
                  <th className="px-2 py-3 font-normal"><span className="eyebrow">Status</span></th>
                  <th className="px-2 py-3 text-right font-normal"><span className="eyebrow">Budget ₹</span></th>
                  <th className="px-2 py-3 text-right font-normal"><span className="eyebrow">Spent ₹</span></th>
                  <th className="px-2 py-3 text-right font-normal"><span className="eyebrow">Registered</span></th>
                  <th className="px-2 py-3 text-right font-normal"><span className="eyebrow">Last 7d</span></th>
                  <th className="px-3 py-3 font-normal"><span className="eyebrow">Pace</span></th>
                  <th className="px-3 py-3 text-right font-normal"><span className="eyebrow">Projected attendees</span></th>
                  <th className="px-3 py-3 font-normal"><span className="eyebrow">Cost / expected attendee</span></th>
                  <th className="w-px px-3 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((c) => (
                  <Fragment key={c.id}>
                    <tr className="align-top">
                      <td className="min-w-[200px] px-4 py-2.5">
                        <div className="font-semibold leading-snug">{c.name}</div>
                        <div className="mt-1">{betTag(c)}</div>
                        <div className="mt-0.5 text-[12.5px] text-muted">
                          <span className="font-mono">{c.id}</span> · {c.channel} · {c.owner}
                        </div>
                      </td>
                      <td className="px-2 py-2.5">{statusSelect(c, "field w-[96px] py-1.5 text-[13px] capitalize")}</td>
                      <td className="w-[96px] min-w-[96px] px-1 py-2.5">{numInput(c, "budget_inr", "Budget")}</td>
                      <td className="w-[96px] min-w-[96px] px-1 py-2.5">{numInput(c, "spend_inr", "Spent")}</td>
                      <td className="w-[96px] min-w-[96px] px-1 py-2.5">
                        {c.is_acquisition ? (
                          <>
                            {numInput(c, "registrations", "Registrations")}
                            <div className="num mt-0.5 pr-2 text-right text-[11.5px] text-muted">plan {fmt(c.plan_registrations_to_date)}</div>
                          </>
                        ) : (
                          <div className="pr-2 pt-1.5 text-right text-muted">—</div>
                        )}
                      </td>
                      <td className="w-[88px] min-w-[88px] px-1 py-2.5">
                        {c.is_acquisition ? (
                          <>
                            {numInput(c, "reg_last_7d", "Registrations in the last 7 days")}
                            <div className="num mt-0.5 pr-2 text-right text-[11.5px] text-muted">plan {fmt(c.plan_registrations_7d)}</div>
                          </>
                        ) : (
                          <div className="pr-2 pt-1.5 text-right text-muted">—</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 pt-3.5">{paceCell(c)}</td>
                      <td className="px-3 py-2.5 pt-3">{projCell(c)}</td>
                      <td className="px-3 py-2.5 pt-3.5">{costCell(c)}</td>
                      <td className="px-3 py-2.5 text-right">
                        <span className="inline-flex items-center gap-0.5">
                          {toggle(c, true)}
                          {deleteControl(c)}
                        </span>
                      </td>
                    </tr>
                    {open[c.id] && (
                      <tr className="bg-sunken/50">
                        <td colSpan={10} className="px-4 py-4">
                          {inputsPanel(c)}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* phone cards */}
          <ul className="space-y-3 md:hidden">
            {rows.map((c) => (
              <li key={c.id} className="panel p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold">{c.name}</div>
                    <div className="mt-1">{betTag(c)}</div>
                    <div className="mt-1 text-[12.5px] text-muted">
                      <span className="font-mono">{c.id}</span> · {c.owner}
                    </div>
                  </div>
                  {deleteControl(c)}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  {statusSelect(c, "field w-auto py-1.5 text-[13px] capitalize")}
                  {paceCell(c)}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-line pt-3">
                  {(
                    [
                      ["budget_inr", "Budget ₹"],
                      ["spend_inr", "Spent ₹"],
                      ...(c.is_acquisition
                        ? [
                            ["registrations", "Registrations"],
                            ["reg_last_7d", "Last 7 days"],
                          ]
                        : []),
                    ] as [NumField, string][]
                  ).map(([key, label]) => (
                    <label key={key} htmlFor={`${c.id}-${key}-m`} className="block">
                      <span className="eyebrow">{label}</span>
                      {numInput(c, key, label, "-m", "field num mt-1 py-1.5 text-right")}
                    </label>
                  ))}
                </div>
                {c.is_acquisition && (
                  <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px]">
                    <span className="text-muted">Projected attendees</span>
                    <span className="num font-semibold">
                      {fmt(c.projected_attendees)} <span className="font-normal text-muted">/ target {fmt(c.target_attendees)}</span>
                    </span>
                  </div>
                )}
                <div className="mt-3">
                  {toggle(c)}
                  {open[c.id] && <div className="mt-3">{inputsPanel(c, "-m")}</div>}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
