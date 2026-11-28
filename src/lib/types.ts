export type Campaign = {
  id: string;
  name: string;
  channel: string; // "ops" = support campaign (bet 4), not an acquisition channel
  owner: string;
  status: "active" | "paused" | "planned";
  bet: number | null; // 1..5, the five bets
  budget_inr: number;
  spend_inr: number;
  registrations: number;
  attendees: number; // verified attendance, known only after the event
  target_registrations: number;
  target_attendees: number;
  show_up_rate: number; // expected register→attend
  start_date: string | null;
  end_date: string | null;
  reg_last_7d: number;
  sessions: number;
  colleges_signed: number;
  group_registrations: number;
  messages_sent: number;
  opt_outs: number;
  confirmed_48h: number;
  cancellations: number;
};

/** Signal status shared by v_campaign_progress.pace_status and v_bet_signals.status. */
export type SignalStatus = "scale" | "on plan" | "change" | "stop" | "paused" | "planned" | "no target" | "not started" | "no data";

/** A campaign row from v_campaign_progress: the stored fields plus computed progress. */
export type CampaignProgress = Campaign & {
  is_acquisition: boolean;
  days_elapsed: number;
  days_total: number;
  days_left: number;
  plan_registrations_to_date: number;
  plan_registrations_7d: number;
  pace_ratio: number | null;
  to_date_ratio: number | null;
  projected_registrations: number;
  projected_attendees: number;
  expected_attendees_to_date: number;
  cost_per_expected_attendee: number | null;
  pace_status: SignalStatus;
};

export type BetSignal = {
  bet: number; // 0 = overall registration pace
  bet_name: string;
  metric: string;
  value: number | null;
  unit: "percent" | "ratio" | "count" | "inr";
  scale_rule: string;
  change_rule: string;
  stop_rule: string;
  status: SignalStatus;
  detail: string | null;
  action: string | null;
};

export type PlanMeta = {
  edition: string;
  city: string;
  runway_start: string;
  runway_end: string;
  event_start: string;
  event_end: string;
  as_of: string;
  simulated: boolean;
  note: string | null;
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
  | { kind: "campaign_update"; id: string; name?: string; fields: Partial<Omit<Campaign, "id">> };
