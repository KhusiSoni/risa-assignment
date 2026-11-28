import type { BetSignal, Campaign, CampaignProgress, SignalStatus } from "./types";
import type { Tone } from "@/components/ui";

/** Cost per actual attendee. */
export const cac = (c: Pick<Campaign, "spend_inr" | "attendees">) =>
  c.attendees > 0 ? c.spend_inr / c.attendees : 0;

export const regToAttend = (c: Pick<Campaign, "registrations" | "attendees">) =>
  c.registrations > 0 ? c.attendees / c.registrations : 0;

/** Health band per campaign: efficient < ₹120, watch ₹120–250, costly > ₹250 (base-case blended target ₹107). */
export function cacHealth(value: number): "good" | "warn" | "bad" {
  if (value < 120) return "good";
  if (value <= 250) return "warn";
  return "bad";
}

/**
 * 2026 plan totals from v_campaign_progress rows. Marketing figures cover
 * acquisition campaigns only; "ops" campaigns (bet 4, the show-up programme)
 * have their own budget outside the ₹3L marketing plan and are summed apart.
 * Planned campaigns are not counted in actuals or projections.
 */
export function planTotals(rows: CampaignProgress[]) {
  const acq = rows.filter((c) => c.is_acquisition && c.status !== "planned");
  const ops = rows.filter((c) => !c.is_acquisition);
  const sum = (xs: CampaignProgress[], k: keyof CampaignProgress) => xs.reduce((s, c) => s + (Number(c[k]) || 0), 0);
  const live = acq.filter((c) => c.status === "active" && c.target_registrations > 0);
  const r7 = sum(live, "reg_last_7d");
  const p7 = sum(live, "plan_registrations_7d");
  const registrations = sum(acq, "registrations");
  const planToDate = sum(acq, "plan_registrations_to_date");
  const spend = sum(acq, "spend_inr");
  const expected = sum(acq, "expected_attendees_to_date");
  return {
    budget: sum(acq, "budget_inr"),
    spend,
    registrations,
    planToDate,
    targetRegistrations: sum(acq, "target_registrations"),
    targetAttendees: sum(acq, "target_attendees"),
    projectedRegistrations: sum(acq, "projected_registrations"),
    projectedAttendees: sum(acq, "projected_attendees"),
    expectedToDate: expected,
    costPerExpected: expected ? spend / expected : 0,
    paceRatio: p7 ? r7 / p7 : null,
    toDateRatio: planToDate ? registrations / planToDate : null,
    opsBudget: sum(ops, "budget_inr"),
    opsSpend: sum(ops, "spend_inr"),
  };
}

/** Badge tone and label for a scale / change / stop status. Shape + text, never colour alone. */
export function signalTone(status: SignalStatus): Tone {
  if (status === "scale") return "good";
  if (status === "on plan") return "info";
  if (status === "change") return "warn";
  if (status === "stop") return "bad";
  return "neutral";
}
export function signalLabel(status: SignalStatus): string {
  const map: Record<string, string> = {
    scale: "Scale", "on plan": "On plan", change: "Change", stop: "Stop", paused: "Paused", planned: "Planned",
    "no target": "No target", "not started": "Not started", "no data": "No data",
  };
  return map[status] ?? status;
}

export const pct = (x: number | null | undefined, digits = 0) => (x == null ? "—" : `${(x * 100).toFixed(digits)}%`);

/** Format a bet signal's value by its unit. */
export function signalValue(s: Pick<BetSignal, "value" | "unit">): string {
  if (s.value == null) return "—";
  if (s.unit === "percent") return pct(s.value, 1);
  if (s.unit === "inr") return inr(s.value);
  if (s.unit === "ratio") return s.value.toFixed(2);
  return s.value.toLocaleString("en-IN", { maximumFractionDigits: 1 });
}

/** "29 Nov 2026" */
export const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export const inr = (n: number) =>
  (n < 0 ? "−₹" : "₹") + Math.abs(Math.round(n)).toLocaleString("en-IN");

/** Indian short form: ₹2.74L, ₹1.2Cr. Falls back to full rupees under one lakh. */
export function lakh(n: number) {
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  const trim = (x: number) => x.toFixed(2).replace(/\.?0+$/, "");
  if (a >= 1e7) return `${sign}₹${trim(a / 1e7)}Cr`;
  if (a >= 1e5) return `${sign}₹${trim(a / 1e5)}L`;
  return inr(n);
}

/** Whole number with Indian digit grouping (2,74,000). */
export const fmt = (n: number) => Math.round(n).toLocaleString("en-IN");
