import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { tool } from "@langchain/core/tools";
import { SystemMessage, HumanMessage, AIMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import { z } from "zod";
import { supabaseAdmin } from "./supabase";
import { retrieveKnowledge } from "./rag";
import { withChatModelFailover } from "./gemini";
import type { Proposal } from "./types";

// `tool()` + zod overloads conflict when LangChain bundles its own zod copy.
// The alias keeps the runtime identical and sidesteps the type-only clash.
const mkTool = tool as unknown as (fn: (input: any) => Promise<string>, cfg: any) => any;

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type AgentResult = {
  reply: string;
  proposals: Proposal[];
  sources: { type: "knowledge" | "web"; title: string; ref?: string }[];
  toolTrace: { tool: string; input: unknown }[];
};

const SCHEMA_DOC = `
Postgres. All money is whole INR. Two layers:

A) LIVE 2026 PLAN (editable in the app). The 2026 actuals are SIMULATED for demonstration, as of plan_meta.as_of; always say so when quoting them.
- plan_meta(edition, city, runway_start, runway_end, event_start, event_end, as_of, simulated, note)  -- one row: CampusFest 2026, Mumbai, runway 28 Sep–18 Dec 2026, event 19–20 Dec 2026, as of 29 Nov 2026
- campaigns(id, name, channel, owner, status['active'|'paused'|'planned'], bet[1..5], budget_inr, spend_inr, registrations, attendees, target_registrations, target_attendees, show_up_rate, start_date, end_date, reg_last_7d, sessions, colleges_signed, group_registrations, messages_sent, opt_outs, confirmed_48h, cancellations)
  The five bets as campaigns: C05 Referral engine (bet 1); C04 College partnership blitz + C01 Campus ambassadors (bet 2); C06 Search capture + C07 Community groups (bet 3); C08 Show-up guarantee (bet 4, channel 'ops' = support programme with its own ₹15,000 ops budget outside the ₹3L marketing plan; its confirmed_48h and cancellations are programme-wide totals); C02 Paid Social + C03 Creator Partners (bet 5, paused in the base plan). registrations/spend are to date; attendees stays 0 until the event (attendance is projected, not yet verified).
- v_campaign_progress: every campaigns column plus is_acquisition, days_elapsed, days_total, days_left, plan_registrations_to_date, plan_registrations_7d, pace_ratio (reg_last_7d ÷ plan for 7 days), to_date_ratio, projected_registrations (registrations + last-7-day run rate × days left), projected_attendees (× show_up_rate), expected_attendees_to_date, cost_per_expected_attendee, pace_status['scale'|'on plan'|'change'|'stop'|'paused'|'no target'|'not started']. PREFER this view for any 2026 progress, pace, projection or target-vs-actual question.
- v_bet_signals(bet, bet_name, metric, value, unit, scale_rule, change_rule, stop_rule, status, detail, action)  -- slide 3 scale/change/stop per bet; bet 0 = overall registration pace. PREFER this for "what should we scale/change/stop". Always select detail and the three rules too, and explain WHY the status follows from them (e.g. bet 3 can be 'stop' because opt-outs per send in detail exceed 2%, even when the session rate is in the change band).
  Bets map to campaigns through campaigns.bet. When an action concerns one campaign of a bet, name that campaign and its owner (e.g. community sends → C07 Community groups, Nisha Rao; colleges → C04 College partnership blitz, Meera Iyer).
- tasks(id, title, owner, due_date, priority['high'|'med'|'low'], status['todo'|'doing'|'done'], source['manual'|'analyst'])
- targets(scenario['historical'|'base'|'stretch'], attendees, budget_inr, blended_cac, note)  -- base 2,810 at ₹107 on ₹3L; stretch 3,958 at ₹150 on ₹5.95L (model assumptions); historical = 2025 actual
- funnel_stages, reg_status, daily_metrics  -- 2025 dashboard summaries (historical, not 2026)
2026 totals: sum acquisition campaigns only (is_acquisition, status <> 'planned'); report the ops budget separately. Before the event, use projected/expected attendees, never campaigns.attendees.
Basis: targets count CAMPAIGN-ATTRIBUTED verified external attendees (2025 historical: 1,925 at ₹142). Walk-ins (125 in 2025, no campaign) are excluded from targets; with them 2025 had 2,050 verified visitors (₹134 each). Say which basis you use when quoting attendance or cost per attendee.
The 2025 headline figures are stored: targets WHERE scenario = 'historical' (attendees 1925, budget_inr 274000 = actual net spend, blended_cac 142). Use them for "2025" comparisons; don't re-derive them another way. Spend always comes from spend_inr / marketing_spend_inr — never back-calculate spend by multiplying a cost per attendee.

B) ORIGINAL 2025 SOURCE DATASET (read-only facts, CampusFest 2025, fictional, 15 Jan–20 Apr 2025; event 12–13 Apr 2025; timestamps IST)
- src_event(event_name, history_start, history_end, event_starts_at, event_ends_at, timezone, currency, fictional)
- src_targets(target_version, effective_at, identified_external_people_goal, registration_goal, unique_external_visitors_goal, marketing_budget_inr)  -- official 2025 goals; two versions, latest effective_at wins
- src_campaigns(campaign_id, campaign_name, channel, target_audience, objective, owner_id, owner_name, created_at, planned_start_at, planned_end_at)  -- ids C01..C07, same ids as campaigns.id
- src_campaign_daily(activity_id, campaign_id, campaign_name, owner_name, activity_date, impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr, platform)  -- anonymous counts, NOT people; spend is net (can be negative = vendor credit); never sum reported_reach as unique people
- src_people(person_id, person_name, person_type['external'|'internal'|'staff'|'test'], first_seen_at, first_touch_source['campaign'|'internal_registration'|'walk_in'|'event_access'], first_campaign_id, first_campaign_name, owner_name)
- src_interactions(interaction_id, person_id, person_name, campaign_id, campaign_name, occurred_at, event_type['page_visit'|'brochure_download'|'registration_start'|'event_question_submitted'|'nurture_email_sent'|'nurture_email_opened'|'nurture_email_clicked'|'opted_out'], detail)
- src_registrations(registration_id, person_id, person_name, campaign_id, campaign_name, registered_at)
- src_registration_history(history_id, registration_id, person_id, campaign_id, campaign_name, effective_at, status['interested'|'confirmed'|'cancelled'|'waitlisted'])  -- many versions per registration
- src_checkins(event_id, person_id, person_name, registration_id, campaign_id, campaign_name, occurred_at, result['admitted'|'denied'|'pending'], verification['verified'|'unverified'], source['scanner'|'manual'])  -- one person can have several check-in events
Ready-made views that already apply the dataset's rules (prefer them):
- v_registration_status(registration_id, person_id, campaign_id, status, status_at)  -- latest status per registration
- v_verified_visitors(person_id, person_type, is_external, first_touch_source, campaign_id, first_admitted_at, admitted_events)  -- one row per person with an admitted+verified check-in
- v_campaign_funnel_2025(campaign_id, campaign_name, channel, impressions, clicks, landing_sessions, registration_starts, identified_people, registrants, confirmed_latest, cancelled_latest, waitlisted_latest, interested_latest, verified_attendees, spend_inr, cost_per_attendee, cost_per_registrant, show_up_rate)  -- external people only; includes an 'UNATTRIBUTED' walk-in row
EXACT VALUES (filter on these; names are case-sensitive):
- 2025 source campaigns (src_campaigns: id · campaign_name · channel): C01 · Campus Ambassadors · ambassadors | C02 · Paid Social · paid_social | C03 · Creator Partners · creators | C04 · College Partnerships · college_partners | C05 · Student Referrals · referrals | C06 · Organic Search · organic | C07 · Community Groups · community. The 2026 campaigns reuse these ids for the same channels (names differ), plus C08 Show-up guarantee. Prefer filtering by id.
- src_targets.target_version: 'Attendee launch plan' (effective 2025-01-15: 3,200 identified people, 2,800 registrations, 1,800 unique visitors, ₹2,40,000 budget) and 'Attendee revised plan' (effective 2025-03-15: 3,600 / 3,200 / 2,200 / ₹3,00,000). The revised plan is the final official goal. Query the table rather than relying on this note.
DATASET RULES: an attendee = a DISTINCT person_type='external' person with result='admitted' AND verification='verified' (count distinct person_id, not check-in events). Internal/staff/test people never count toward goals. Registration status = latest version per registration_id. Empty campaign_id = unattributed (walk-in), which is not proof of zero cost. Person names can repeat; use person_id.
"As of" a date D means end of day D in IST: e.g. as of 1 Mar 2025 -> occurred_at < timestamptz '2025-03-02 00:00+05:30' (use the latest status version effective by then, not v_registration_status).
The campaigns table is the 2026 plan (simulated actuals); the src_* tables are 2025 facts. Never add them into one total; compare them explicitly as 2026 vs 2025.`.trim();

const SYSTEM = `You are the AI Growth Analyst embedded in the CampusFest Growth Center (Challenge A — Attendee Growth, Mumbai). Today is 2026.

GROUNDING — in priority order:
1. For any number, comparison, trend, total or ranking about THIS campaign, use the \`query_database\` tool (read-only SQL). Never invent figures. Show the key numbers you used.
2. For strategy, rationale, assumptions, the growth model, channel playbooks or "why", use \`retrieve_knowledge\` to pull the team's own documents, and ground your answer in them.
3. For external or current facts the app cannot contain (Mumbai venues, other college fests, benchmark CACs, dates, vendors), use \`web_search\`. Clearly mark web facts as external and cite the source.

WRITES — never act directly. To add a task use \`propose_task\`; to change a campaign use \`propose_campaign_update\`. These only PROPOSE; the user confirms in the UI. Never claim a task was created or a campaign changed — say you've proposed it for confirmation.

HONESTY:
- Distinguish sourced facts (the 2025 dataset) from assumptions (base/stretch targets, Mumbai/2026, model projections) and from SIMULATED data (all 2026 campaign actuals and signals). Whenever you quote a 2026 actual, projection or signal, say it is simulated.
- If the data cannot answer, say so plainly and name what's missing. Do not guess.
- An empty result or SQL error is NOT proof the data is missing. Before saying data is unavailable, check your filters (e.g. SELECT DISTINCT on the column, or query the table without the WHERE clause) and retry with corrected SQL. Only conclude "not in the data" when no table or column can hold it.
- NEVER do arithmetic in your head. Compute every total, sum, difference, share, rate and average in SQL (one query can return the parts and the result), then quote the numbers the query returned.
- Be concise: tight paragraphs or bullet lists, **bold** key numbers, round money to whole rupees.

${SCHEMA_DOC}`;

type WebResult = { title: string; url: string; content: string };
type WebSearchOut = { note: string; summary: string; results: WebResult[] };

async function tavilySearch(query: string, key: string): Promise<WebSearchOut> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ api_key: key, query, max_results: 5, search_depth: "basic" }),
  });
  if (!res.ok) throw new Error(`Tavily search failed (${res.status})`);
  const json = await res.json();
  return { note: "", summary: "", results: (json.results ?? []) as WebResult[] };
}

/**
 * Google Search via Gemini's built-in grounding tool — needs no extra API key.
 * Runs as a separate request (built-in search can't share a call with our
 * function tools) and returns Gemini's grounded summary plus the cited pages.
 */
async function geminiGoogleSearch(query: string): Promise<WebSearchOut> {
  const json = await withChatModelFailover(async (model, apiKey) => {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: `Search the web and report the key facts, with figures and dates where available, for: ${query}` }],
          },
        ],
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 0.1 },
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw Object.assign(new Error(`Google Search via Gemini failed (${res.status}): ${body.slice(0, 200)}`), { status: res.status });
    }
    return res.json();
  });
  const cand = json?.candidates?.[0];
  const summary = ((cand?.content?.parts ?? []) as { text?: string }[]).map((p) => p.text ?? "").join("").trim();
  const chunks = (cand?.groundingMetadata?.groundingChunks ?? []) as { web?: { uri?: string; title?: string } }[];
  const seen = new Set<string>();
  const results: WebResult[] = [];
  for (const c of chunks) {
    const url = c.web?.uri;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    results.push({ title: c.web?.title || url, url, content: "" });
  }
  if (!summary && !results.length) return { note: "No web results.", summary: "", results: [] };
  return { note: "", summary, results: results.slice(0, 6) };
}

/** Tavily when TAVILY_API_KEY is set; otherwise (or if Tavily fails) Google Search via Gemini. */
async function webSearch(query: string): Promise<WebSearchOut> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (tavilyKey) {
    try {
      return await tavilySearch(query, tavilyKey);
    } catch {
      /* fall through to Gemini Google Search */
    }
  }
  try {
    return await geminiGoogleSearch(query);
  } catch (e) {
    return { note: `Web search is unavailable right now (${(e as Error).message}).`, summary: "", results: [] };
  }
}

export async function runAnalyst(history: ChatTurn[], question: string): Promise<AgentResult> {
  const proposals: Proposal[] = [];
  const sources: AgentResult["sources"] = [];
  const toolTrace: AgentResult["toolTrace"] = [];
  const db = supabaseAdmin();

  const tools = [
    mkTool(
      async ({ sql }: { sql: string }) => {
        toolTrace.push({ tool: "query_database", input: sql });
        const { data, error } = await db.rpc("run_read_query", { q: sql });
        if (error) return `SQL error: ${error.message}. Rewrite as a single read-only SELECT.`;
        const rows = (data ?? []) as unknown[];
        return `Rows (${rows.length}):\n${JSON.stringify(rows).slice(0, 6000)}`;
      },
      {
        name: "query_database",
        description: `Run ONE read-only SQL SELECT against the live Postgres database and get JSON rows. Use for every numeric/analytical question.\n${SCHEMA_DOC}`,
        schema: z.object({ sql: z.string().describe("A single SELECT statement. No semicolons, no writes.") }),
      }
    ),

    mkTool(
      async ({ query }: { query: string }) => {
        toolTrace.push({ tool: "retrieve_knowledge", input: query });
        const docs = await retrieveKnowledge(query, 5);
        if (!docs.length) return "No matching strategy documents found.";
        docs.forEach((d) =>
          sources.push({ type: "knowledge", title: String((d.metadata as any)?.title ?? "strategy note"), ref: String((d.metadata as any)?.source ?? "") })
        );
        return docs
          .map((d, i) => `[doc ${i + 1} · ${(d.metadata as any)?.title ?? "note"} · sim ${d.similarity.toFixed(2)}]\n${d.content}`)
          .join("\n\n---\n\n")
          .slice(0, 7000);
      },
      {
        name: "retrieve_knowledge",
        description:
          "Semantic search over the team's own strategy knowledge base (growth model, channel playbooks, five bets, Mumbai rationale, assumptions, KPI thresholds). Use for 'why', strategy, assumptions and rationale.",
        schema: z.object({ query: z.string() }),
      }
    ),

    mkTool(
      async ({ query }: { query: string }) => {
        toolTrace.push({ tool: "web_search", input: query });
        const { note, summary, results } = await webSearch(query);
        if (note) return note;
        results.forEach((r) => sources.push({ type: "web", title: r.title, ref: r.url }));
        const parts = [
          summary ? `EXTERNAL web summary (not campaign data):\n${summary}` : "",
          results.length ? `Sources:\n${results.map((r) => `${r.title} — ${r.url}${r.content ? `\n${r.content}` : ""}`).join("\n\n")}` : "",
        ].filter(Boolean);
        return parts.join("\n\n").slice(0, 6000) || "No web results.";
      },
      {
        name: "web_search",
        description:
          "Search the public web for external/current facts the app does not store (Mumbai venues, other college festivals, benchmark costs, dates, vendors). Mark results as external and cite sources.",
        schema: z.object({ query: z.string() }),
      }
    ),

    mkTool(
      async (a: { title: string; owner?: string; due_date?: string; priority?: "high" | "med" | "low" }) => {
        proposals.push({ kind: "task", title: a.title, owner: a.owner ?? "Unassigned", due_date: a.due_date ?? null, priority: a.priority ?? "med" });
        return "Task PROPOSED and shown to the user for confirmation. Do not say it was created — tell the user to confirm it below.";
      },
      {
        name: "propose_task",
        description: "Propose a task for the execution board. Does NOT create it — the user must confirm in the UI.",
        schema: z.object({
          title: z.string(),
          owner: z.string().optional(),
          due_date: z.string().optional().describe("YYYY-MM-DD"),
          priority: z.enum(["high", "med", "low"]).optional(),
        }),
      }
    ),

    mkTool(
      async (a: { id: string; fields: Record<string, number | string> }) => {
        proposals.push({ kind: "campaign_update", id: a.id, fields: a.fields as any });
        return `Campaign update to ${a.id} PROPOSED for user confirmation. Do not say it was applied.`;
      },
      {
        name: "propose_campaign_update",
        description:
          "Propose a change to a campaign (e.g. status, budget_inr, target_registrations, target_attendees, reg_last_7d, or a leading-signal input such as opt_outs). Does NOT apply it — the user confirms. Pass the campaign id (look it up with query_database first). Computed view columns (pace, projections) cannot be set.",
        schema: z.object({
          id: z.string().describe("campaign id, e.g. C02"),
          fields: z.record(z.union([z.number(), z.string()])).describe("columns to change, e.g. {\"status\":\"paused\"}"),
        }),
      }
    ),
  ];

  const toolMap = Object.fromEntries(tools.map((t) => [t.name, t]));

  const buildLlm = (model: string, apiKey: string) =>
    new ChatGoogleGenerativeAI({ apiKey, model, temperature: 0.2, maxRetries: 0 }).bindTools(tools);

  const messages: BaseMessage[] = [
    new SystemMessage(SYSTEM),
    ...history.slice(-8).map((m) => (m.role === "user" ? new HumanMessage(m.content) : new AIMessage(m.content))),
    new HumanMessage(question),
  ];

  let reply = "";
  for (let step = 0; step < 8; step++) {
    const ai = (await withChatModelFailover((model, apiKey) => buildLlm(model, apiKey).invoke(messages))) as AIMessage;
    messages.push(ai);
    const calls = ai.tool_calls ?? [];
    if (!calls.length) {
      reply = typeof ai.content === "string" ? ai.content : JSON.stringify(ai.content);
      break;
    }
    for (const call of calls) {
      const t = toolMap[call.name];
      let out = `Unknown tool: ${call.name}`;
      if (t) {
        try {
          out = (await t.invoke(call.args)) as string;
        } catch (e) {
          out = `Tool error: ${(e as Error).message}`;
        }
      }
      messages.push(new ToolMessage({ content: out, tool_call_id: call.id ?? call.name }));
    }
  }
  if (!reply) reply = "I wasn't able to complete that — try rephrasing, or ask something more specific about the campaign data.";

  return { reply, proposals, sources, toolTrace };
}
