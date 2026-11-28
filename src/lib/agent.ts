import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { tool } from "@langchain/core/tools";
import { SystemMessage, HumanMessage, AIMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import { z } from "zod";
import { supabaseAdmin } from "./supabase";
import { retrieveKnowledge } from "./rag";
import { withGeminiFailover } from "./gemini";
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
Tables (Postgres, all amounts in INR):
- campaigns(id, name, channel, owner, status['active'|'paused'|'planned'], budget_inr, spend_inr, registrations, attendees)
- tasks(id, title, owner, due_date, priority['high'|'med'|'low'], status['todo'|'doing'|'done'], source)
- targets(scenario['historical'|'base'|'stretch'], attendees, budget_inr, blended_cac, note)
- funnel_stages(stage_order, stage, value)   -- historical acquisition funnel
- reg_status(status, count)                   -- latest status per registration
- daily_metrics(day, impressions, spend_inr, reg_starts, registrations, checkins)
Hints: cost per attendee = spend_inr::float / nullif(attendees,0).
Only campaigns where status <> 'planned' count toward live totals.`.trim();

const SYSTEM = `You are the AI Growth Analyst embedded in the CampusFest Growth Center (Challenge A — Attendee Growth, Mumbai). Today is 2026.

GROUNDING — in priority order:
1. For any number, comparison, trend, total or ranking about THIS campaign, use the \`query_database\` tool (read-only SQL). Never invent figures. Show the key numbers you used.
2. For strategy, rationale, assumptions, the growth model, channel playbooks or "why", use \`retrieve_knowledge\` to pull the team's own documents, and ground your answer in them.
3. For external or current facts the app cannot contain (Mumbai venues, other college fests, benchmark CACs, dates, vendors), use \`web_search\`. Clearly mark web facts as external and cite the source.

WRITES — never act directly. To add a task use \`propose_task\`; to change a campaign use \`propose_campaign_update\`. These only PROPOSE; the user confirms in the UI. Never claim a task was created or a campaign changed — say you've proposed it for confirmation.

HONESTY:
- Distinguish sourced facts (campaign records, historical funnel) from assumptions (base/stretch targets, Mumbai/2026, model projections).
- If the data cannot answer, say so plainly and name what's missing. Do not guess.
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
  const model = process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash";
  const json = await withGeminiFailover(async (apiKey) => {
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
          "Propose a change to a campaign (e.g. status, budget_inr, spend_inr, attendees). Does NOT apply it — the user confirms. Pass the campaign id (look it up with query_database first).",
        schema: z.object({
          id: z.string().describe("campaign id, e.g. C02"),
          fields: z.record(z.union([z.number(), z.string()])).describe("columns to change, e.g. {\"status\":\"paused\"}"),
        }),
      }
    ),
  ];

  const toolMap = Object.fromEntries(tools.map((t) => [t.name, t]));

  const chatModel = process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash";
  const buildLlm = (apiKey: string) =>
    new ChatGoogleGenerativeAI({ apiKey, model: chatModel, temperature: 0.2, maxRetries: 1 }).bindTools(tools);

  const messages: BaseMessage[] = [
    new SystemMessage(SYSTEM),
    ...history.slice(-8).map((m) => (m.role === "user" ? new HumanMessage(m.content) : new AIMessage(m.content))),
    new HumanMessage(question),
  ];

  let reply = "";
  for (let step = 0; step < 6; step++) {
    const ai = (await withGeminiFailover((apiKey) => buildLlm(apiKey).invoke(messages))) as AIMessage;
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
