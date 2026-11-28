/**
 * The app's starting working data, used by "Reset to original data"
 * (/api/reset). Must match the campaigns / tasks / targets rows in
 * supabase/seed.sql.
 *
 * Campaigns are the 2026 plan: the five bets as campaigns, with budgets and
 * target attendees from the allocation model (they sum to ₹3,00,000 and 2,810
 * attendees; bet 4 is a ₹15,000 ops budget outside that). Actuals to date are
 * SIMULATED as of plan_meta.as_of (29 Nov 2026). Expected show-up rates are
 * each channel's 2025 register→attend rate from the source dataset.
 */
import type { Campaign, Target, Task } from "./types";



const base = {
  attendees: 0, // verified attendance is only known after the event
  sessions: 0, colleges_signed: 0, group_registrations: 0, messages_sent: 0, opt_outs: 0, confirmed_48h: 0, cancellations: 0,
};

export const SEED_CAMPAIGNS: Campaign[] = [
  { ...base, id: "C05", name: "Referral engine", channel: "referrals", owner: "Dev Malhotra", status: "active", bet: 1,
    budget_inr: 77000, spend_inr: 52000, registrations: 865, target_registrations: 1054, target_attendees: 828, show_up_rate: 0.7857,
    start_date: "2026-10-12", end_date: "2026-12-18", reg_last_7d: 132 },
  { ...base, id: "C04", name: "College partnership blitz", channel: "college_partners", owner: "Meera Iyer", status: "active", bet: 2,
    budget_inr: 92000, spend_inr: 64000, registrations: 610, target_registrations: 990, target_attendees: 847, show_up_rate: 0.8556,
    start_date: "2026-10-05", end_date: "2026-12-18", reg_last_7d: 80, colleges_signed: 16, group_registrations: 430 },
  { ...base, id: "C01", name: "Campus ambassadors (partner colleges)", channel: "ambassadors", owner: "Meera Iyer", status: "active", bet: 2,
    budget_inr: 61000, spend_inr: 44000, registrations: 505, target_registrations: 647, target_attendees: 485, show_up_rate: 0.75,
    start_date: "2026-10-05", end_date: "2026-12-18", reg_last_7d: 64 },
  { ...base, id: "C06", name: "Search capture", channel: "organic", owner: "Arjun Verma", status: "active", bet: 3,
    budget_inr: 34000, spend_inr: 25000, registrations: 352, target_registrations: 454, target_attendees: 354, show_up_rate: 0.78,
    start_date: "2026-10-12", end_date: "2026-12-18", reg_last_7d: 50, sessions: 2840 },
  { ...base, id: "C07", name: "Community groups", channel: "community", owner: "Nisha Rao", status: "active", bet: 3,
    budget_inr: 36000, spend_inr: 27000, registrations: 240, target_registrations: 359, target_attendees: 296, show_up_rate: 0.825,
    start_date: "2026-10-12", end_date: "2026-12-18", reg_last_7d: 30, sessions: 2400, messages_sent: 3000, opt_outs: 75 },
  { ...base, id: "C08", name: "Show-up guarantee", channel: "ops", owner: "Arjun Verma", status: "active", bet: 4,
    budget_inr: 15000, spend_inr: 6000, registrations: 0, target_registrations: 0, target_attendees: 0, show_up_rate: 0.7,
    start_date: "2026-10-26", end_date: "2026-12-20", reg_last_7d: 0, confirmed_48h: 2010, cancellations: 118 },
  { ...base, id: "C02", name: "Paid Social", channel: "paid_social", owner: "Arjun Verma", status: "paused", bet: 5,
    budget_inr: 0, spend_inr: 0, registrations: 0, target_registrations: 0, target_attendees: 0, show_up_rate: 0.5,
    start_date: "2026-09-28", end_date: "2026-12-18", reg_last_7d: 0 },
  { ...base, id: "C03", name: "Creator Partners", channel: "creators", owner: "Nisha Rao", status: "paused", bet: 5,
    budget_inr: 0, spend_inr: 0, registrations: 0, target_registrations: 0, target_attendees: 0, show_up_rate: 0.5,
    start_date: "2026-09-28", end_date: "2026-12-18", reg_last_7d: 0 },
];

export const SEED_TASKS: Task[] = [
  { id: "t1", title: "Pause community WhatsApp sends and rewrite the invite (opt-outs at 2.5% per send)", owner: "Nisha Rao", due_date: "2026-12-01", priority: "high", status: "todo", source: "manual" },
  { id: "t2", title: "Add a second referral reward tier (referrals running at 122% of plan)", owner: "Dev Malhotra", due_date: "2026-12-03", priority: "high", status: "doing", source: "manual" },
  { id: "t3", title: "Sign the last 4 partner colleges and chase those under 20 group registrations", owner: "Meera Iyer", due_date: "2026-12-05", priority: "high", status: "todo", source: "manual" },
  { id: "t4", title: "Set up a daily registration-pace alert by channel", owner: "Meera Iyer", due_date: "2026-12-02", priority: "med", status: "done", source: "manual" },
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
