# CampusFest Growth Center

An attendee-growth **command center** for a Mumbai college festival (RISA Growth APM assignment, **Challenge A — Attendee Growth**). It combines a live analytics dashboard, a campaign & task management tool with persistent changes, and an **embedded AI Growth Analyst** that answers from real application data using **hybrid RAG + live SQL + web search**.

> All historical figures come from the provided *Attendee* dataset (fictional CampusFest 2025). **Mumbai** and the **2026** edition are clearly-labelled strategic assumptions.

---

## 1. What it does (mapped to the brief)

| Brief | Where |
|---|---|
| **Measure** — funnel, KPIs, targets vs actuals, conversion, budgets | Dashboard (`/`) |
| **Diagnose** — which campaigns win/lose, bottlenecks | Channel-efficiency table + AI Analyst |
| **Support decisions** — scale/change/stop | KPI thresholds (knowledge base) + AI Analyst recommendations |
| **Manage execution** — campaigns, tasks, owners, deadlines; changes update analytics | Campaigns (`/campaigns`), Tasks (`/tasks`) → persisted in Postgres → dashboard recomputes |
| **Embedded AI analyst** — grounded answers, diagnosis, execution, honest uncertainty | AI Analyst (`/analyst`) |

Edits to campaigns (spend, attendees, status) are saved to Postgres and the dashboard's KPIs, blended CAC and channel health recompute from them — the insight→action loop.

## 2. Architecture

```
Next.js 15 (App Router, TS, Tailwind)
├── Dashboard / Campaigns / Tasks / Analyst  (UI)
├── /api/campaigns, /api/tasks               (CRUD → Supabase)
└── /api/chat                                (AI Growth Analyst)
         │
         ▼  LangChain tool-calling loop (Gemini)
  ┌──────────────┬─────────────────┬───────────────┬────────────────────┐
  │ query_database│ retrieve_knowledge│  web_search  │ propose_task /     │
  │ (read-only SQL│  (RAG, pgvector) │(Google/Tavily)│ propose_campaign_… │
  │  via RPC)     │                 │              │ (write w/ confirm) │
  └──────┬────────┴────────┬────────┴──────┬───────┴─────────┬──────────┘
         ▼                 ▼               ▼                 ▼
   Supabase Postgres   documents+     public web       proposals returned
   (campaigns, tasks,  pgvector(768)                   to UI → user confirms
   funnel, daily…)     (Gemini embeds)                 → /api/tasks etc.
```

**Hybrid grounding:** the analyst uses **live SQL** for numbers (totals, rankings, trends), **RAG** for strategy/rationale/assumptions (the team's own notes), and **web search** for external facts the app can't contain (benchmarks, Mumbai venues). Writes are **proposals only** — the user confirms in the UI before anything changes.

## 3. Tech stack & tools used

- **Next.js 15** (App Router, React 19, TypeScript, Tailwind CSS) — app + API routes.
- **Supabase** (Postgres + **pgvector**) — persistent records and the vector store.
- **Google Gemini** — `gemini-2.5-flash` (chat/agent) and `gemini-embedding-001` (embeddings, requested at **768 dims** via `outputDimensionality` to match the pgvector column). Supports **multiple API keys with automatic failover**: set `GOOGLE_API_KEYS` to a comma-separated list; on a 429/quota error the app rotates to the next key and sticks to the one that works (`src/lib/gemini.ts`).
- **LangChain** (`@langchain/google-genai`, `@langchain/core`) — chat model, tool definitions, tool-calling loop. (Embeddings call Google's REST `batchEmbedContents` directly so the output dimension can be pinned to 768 — see `src/lib/embeddings.ts`.)
- **Web search** — Google Search via Gemini's built-in grounding tool (uses the same Gemini key, no extra signup). If `TAVILY_API_KEY` is set, Tavily is used first and Gemini Google Search is the fallback.
- **Vercel** — deploy target (you host it).

## 4. Setup

### Prerequisites
- Node ≥ 20, a free **Supabase** project, a **Gemini** API key ([aistudio.google.com](https://aistudio.google.com/app/apikey)). A **Tavily** key ([tavily.com](https://app.tavily.com)) is optional.

### Steps
```bash
cp .env.example .env.local      # fill in all keys
npm install
```
1. In the **Supabase SQL editor**, run `supabase/schema.sql`, then `supabase/seed.sql`.
2. Embed the knowledge base into pgvector:
   ```bash
   npm run ingest
   ```
3. Run it:
   ```bash
   npm run dev        # http://localhost:3000
   ```

### Deploy (Vercel)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FKhusiSoni%2Frisa-assignment&env=NEXT_PUBLIC_SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,GOOGLE_API_KEYS&envDescription=Supabase%20project%20URL%20%2B%20service-role%20key%2C%20and%20one%20or%20more%20comma-separated%20Gemini%20API%20keys&project-name=campusfest-growth-center)

The Next.js app is at the **repository root**, so Vercel auto-detects it — no Root Directory or build settings to change. Either click the button above, or in Vercel choose **Add New → Project → Import** this repo and click **Deploy**.

Environment variables (Vercel → Project → Settings → Environment Variables):

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Yes** | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | Server-only; never exposed to the browser |
| `GOOGLE_API_KEYS` | **Yes** | One or more Gemini keys, comma-separated (failover on rate limits). `GOOGLE_API_KEY` also works |
| `TAVILY_API_KEY` | No | Web search is on without it (Google Search via Gemini). If set, Tavily is tried first |
| `GEMINI_CHAT_MODEL` | No | Default `gemini-2.5-flash` |
| `GEMINI_EMBED_MODEL` | No | Default `gemini-embedding-001` |
| `GEMINI_EMBED_DIM` | No | Default `768` (must match `vector(768)` in `supabase/schema.sql`) |

The database must be set up once (steps 1–2 above: `schema.sql`, `seed.sql`, `npm run ingest`) — Vercel only hosts the app. The chat route runs on the Node.js runtime (`maxDuration = 60`).

## 5. Data sources, assumptions & calculations

- **Source data:** the provided *Attendee* dataset (CampusFest 2025). Aggregated to the 7 channels, the 6-stage funnel, registration-status mix, and an 81-day metric series — see `supabase/seed.sql`.
- **Key calculations** (all reproducible from the seed): blended CAC = spend ÷ attendees; cost per attendee per channel; register→attend = attendees ÷ registrations; funnel step-conversions.
- **Model (assumptions):** base **2,850** attendees @ ₹3L (CAC ₹105) and stretch **~4,000** @ ₹6L (CAC ₹149), from a greedy budget allocation with a diminishing-returns curve (marginal CAC → 2× at saturation) and per-channel scale caps. Full reasoning in `data/knowledge/01-growth-model.md` and `06-assumptions-sources.md`.
- **Prioritization framework:** **ICE** (Impact × Confidence ÷ Effort) for the five bets — `data/knowledge/03-five-bets.md`.
- Facts vs assumptions are separated throughout, and the analyst is instructed to keep them separate.

## 6. Testing the analyst

The analyst is tested on unfamiliar questions, changed data, and when to refuse. Try:
- *"How are we tracking vs the base-case target?"* → runs SQL on live totals, compares to `targets`.
- *"Which campaign should we cut and why?"* → SQL on cost/attendee + RAG playbook → recommends Creator Partners.
- *"Benchmark our ₹131 CAC against other Indian college fests."* → web search, cites sources, marks as external.
- *"Create a task to pause Paid Social."* → proposes a task; nothing is written until you click **Confirm**.
- Change a campaign's attendees in `/campaigns`, then ask *"what's our blended CAC now?"* → the answer reflects the edit.
- Ask something the data can't answer (e.g. *"what's the weather on event day?"* with no web result) → it says so instead of guessing.

## 7. Security notes
- The service-role key is server-only (API routes). Never exposed to the browser.
- The SQL tool executes through `run_read_query`, a `SECURITY DEFINER` function that **rejects anything but a single `SELECT`** and caps rows — defence in depth against the model generating a write. For a multi-tenant deployment, add Supabase RLS and a dedicated read-only role.
- No auth is included (single-team demo). Add Supabase Auth before exposing it publicly.

## 8. Known limitations
- `ivfflat` index uses `lists = 100`; fine for this small corpus, tune for larger ones.
- The analyst caps tool loops at 6 steps and history at the last 8 turns.
- Web search uses Google Search grounding through Gemini (counts against the Gemini key's free-tier grounding quota) or Tavily when configured. Grounded source links are Google redirect URLs titled by domain. If search fails, the analyst says so and answers from SQL + RAG only.
- Daily spend can be negative (credits/refunds in the source data) — kept as-is for fidelity; totals use net spend.
- Embeddings are Gemini `gemini-embedding-001`, reduced to **768 dims** (`GEMINI_EMBED_DIM`) to fit the `vector(768)` column and stay under pgvector's 2000-dim index limit. The plan originally named `all-MiniLM-L6-v2`; swapped to Gemini for simpler Vercel cold starts (documented trade-off). To change the dimension, update `GEMINI_EMBED_DIM`, the `vector(...)` column in `supabase/schema.sql`, and re-run `npm run ingest`.

## 9. Project layout
```
supabase/schema.sql · seed.sql        DB schema (pgvector, RPCs) + seed data
data/knowledge/*.md                   RAG knowledge base (strategy, bets, KPIs)
data/raw/Attendee Dataset.xlsx        original provided dataset (Challenge A), kept for testing
docs/                                 3-slide strategy PDF + its HTML source
scripts/ingest.ts                     embed knowledge base → pgvector
src/lib/                              supabase, embeddings, rag, agent, metrics
src/app/                             dashboard, campaigns, tasks, analyst + /api
```
