import type { Campaign } from "./types";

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

/** Live totals from the (editable) campaign set — the dashboard's single source of truth. */
export function liveTotals(campaigns: Campaign[]) {
  const active = campaigns.filter((c) => c.status !== "planned");
  const spend = active.reduce((s, c) => s + (c.spend_inr || 0), 0);
  const attendees = active.reduce((s, c) => s + (c.attendees || 0), 0);
  const registrations = active.reduce((s, c) => s + (c.registrations || 0), 0);
  const budget = campaigns.reduce((s, c) => s + (c.budget_inr || 0), 0);
  return {
    spend,
    attendees,
    registrations,
    budget,
    blendedCac: attendees ? spend / attendees : 0,
    regToAttend: registrations ? attendees / registrations : 0,
  };
}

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
