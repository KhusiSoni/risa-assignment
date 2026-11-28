/**
 * The app's starting working data, used by "Reset to original data"
 * (/api/reset). Must match the campaigns / tasks / targets rows in
 * supabase/seed.sql. Campaign figures are the CampusFest 2025 dataset's
 * per-campaign actuals (net spend, external registrants, verified external
 * attendees); targets are the 2026 model scenarios.
 */
import type { Campaign, Target, Task } from "./types";

export const SEED_CAMPAIGNS: Campaign[] = [
  { id: "C01", name: "Campus Ambassadors", channel: "ambassadors", owner: "Meera Iyer", status: "active", budget_inr: 42000, spend_inr: 42000, registrations: 520, attendees: 390 },
  { id: "C04", name: "College Partnerships", channel: "college_partners", owner: "Meera Iyer", status: "active", budget_inr: 31000, spend_inr: 31000, registrations: 450, attendees: 385 },
  { id: "C02", name: "Paid Social", channel: "paid_social", owner: "Arjun Verma", status: "active", budget_inr: 93000, spend_inr: 93000, registrations: 680, attendees: 340 },
  { id: "C05", name: "Student Referrals", channel: "referrals", owner: "Dev Malhotra", status: "active", budget_inr: 19000, spend_inr: 19000, registrations: 350, attendees: 275 },
  { id: "C06", name: "Organic Search", channel: "organic", owner: "Arjun Verma", status: "active", budget_inr: 14000, spend_inr: 14000, registrations: 250, attendees: 195 },
  { id: "C03", name: "Creator Partners", channel: "creators", owner: "Nisha Rao", status: "active", budget_inr: 59000, spend_inr: 59000, registrations: 350, attendees: 175 },
  { id: "C07", name: "Community Groups", channel: "community", owner: "Nisha Rao", status: "active", budget_inr: 16000, spend_inr: 16000, registrations: 200, attendees: 165 },
];

export const SEED_TASKS: Task[] = [
  { id: "t1", title: "Shift ₹40k from Paid Social into College Partnerships", owner: "Arjun Verma", due_date: "2026-02-10", priority: "high", status: "todo", source: "manual" },
  { id: "t2", title: "Launch structured referral reward (cheapest channel at ₹69/attendee)", owner: "Dev Malhotra", due_date: "2026-02-15", priority: "high", status: "doing", source: "manual" },
  { id: "t3", title: "Audit Creator Partners ROI before renewing contracts", owner: "Nisha Rao", due_date: "2026-02-05", priority: "med", status: "todo", source: "manual" },
  { id: "t4", title: "Set up daily reg-to-attend tracking alert", owner: "Meera Iyer", due_date: "2026-01-30", priority: "med", status: "done", source: "manual" },
];

export const SEED_TARGETS: Target[] = [
  {
    scenario: "historical", attendees: 1925, budget_inr: 274000, blended_cac: 142,
    note: "CampusFest 2025 actual: 1,925 campaign-attributed verified external attendees at ₹142 each. With 125 unattributed walk-ins, 2,050 verified visitors (₹134 per visitor) against the official goal of 2,200.",
  },
  { scenario: "base", attendees: 2810, budget_inr: 300000, blended_cac: 107, note: "Same budget reallocated to the five sub-₹110 channels; Paid Social and Creators paused." },
  {
    scenario: "stretch", attendees: 3958, budget_inr: 595000, blended_cac: 150,
    note: "Budget roughly doubled: referrals and partnerships at their caps, ambassadors to 2x, paid reach re-introduced at the margin.",
  },
];
