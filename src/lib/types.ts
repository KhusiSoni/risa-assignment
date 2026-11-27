export type Campaign = {
  id: string;
  name: string;
  channel: string;
  owner: string;
  status: "active" | "paused" | "planned";
  budget_inr: number;
  spend_inr: number;
  registrations: number;
  attendees: number;
};

export type Task = {
  id: string;
  title: string;
  owner: string;
  due_date: string | null;
  priority: "high" | "med" | "low";
  status: "todo" | "doing" | "done";
  source: "manual" | "analyst";
};

export type Target = {
  scenario: "historical" | "base" | "stretch";
  attendees: number;
  budget_inr: number;
  blended_cac: number;
  note: string | null;
};

export type FunnelStage = { stage_order: number; stage: string; value: number };
export type RegStatus = { status: string; count: number };
export type DailyMetric = {
  day: string;
  impressions: number;
  spend_inr: number;
  reg_starts: number;
  registrations: number;
  checkins: number;
};

/** A write the analyst proposes; applied only after the user confirms in the UI. */
export type Proposal =
  | { kind: "task"; title: string; owner: string; due_date: string | null; priority: "high" | "med" | "low" }
  | { kind: "campaign_update"; id: string; name?: string; fields: Partial<Pick<Campaign, "status" | "budget_inr" | "spend_inr" | "registrations" | "attendees">> };
