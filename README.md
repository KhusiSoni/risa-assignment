# CampusFest Growth Center

**Live app: https://risa-assignment-ten.vercel.app** (Overview `/`, Campaigns `/campaigns`, Tasks `/tasks`, AI Analyst `/analyst`)

**Submitted by Khusi Soni** · RISA Labs Growth APM assignment · 3-slide strategy: [`docs/CampusFest-2026-Growth-Strategy-Khusi-Soni.pdf`](docs/CampusFest-2026-Growth-Strategy-Khusi-Soni.pdf) (source: `docs/strategy-slides.html`)

An attendee-growth **command center** for a Mumbai college festival (RISA Growth APM assignment, **Challenge A — Attendee Growth**). It combines a live analytics dashboard, a campaign & task management tool with persistent changes, and an **embedded AI Growth Analyst** that answers from real application data using **hybrid RAG + live SQL + web search**.

> All historical figures come from the provided *Attendee* dataset (fictional CampusFest 2025). **Mumbai** and the **2026** edition are clearly-labelled strategic assumptions.

### Why Mumbai
The dataset is city-agnostic, so the city is a strategic choice (an assumption, not a finding from the data):
- **A dense, commutable student base.** About 7 lakh Mumbai University students across ~800 colleges (Careers360, Times Higher Education), plus IIT Bombay, NMIMS, VJTI and others, all on one local-train network (Western, Central and Harbour lines). Low travel friction supports show-up, and makes peer referrals and campus ambassadors cheap to spread — the two bets the plan doubles down on.
- **Proven fest turnout.** Mood Indigo at IIT Bombay draws about 1.4 lakh (2019 footfall, IIT Bombay), so the core assumption — that students physically turn up for a two-day fest — has precedent.
- **Media and creator density** helps organic reach; paid social and creators are used only at the margin, given their 2025 cost per attendee.
- **Alternatives considered:** Delhi-NCR (more students, but campuses are spread out) and Bengaluru (stronger for a sponsorship track than for attendee volume).

---

## 1. What it does (mapped to the brief)

| Brief | Where |
|---|---|
| **Measure** — funnel, KPIs, targets vs actuals, conversion, budgets, projected outcomes | Dashboard (`/`): projected attendees vs base/stretch, spend vs plan, cost per expected attendee, registration pace, and a per-campaign targets-vs-actuals table; 2025 funnel and channel economics below |
| **Diagnose** — which campaigns win/lose, bottlenecks | Pace badges per campaign, the 2025 funnel's largest drop-off, and the AI Analyst |
| **Support decisions** — scale/change/stop | "Scale, change or stop" panel: one leading signal per bet with the slide-3 thresholds and the next action, computed in SQL (`v_bet_signals`) |
| **Manage execution** — campaigns, tasks, owners, deadlines; changes update analytics | Campaigns (`/campaigns`), Tasks (`/tasks`) → persisted in Postgres → dashboard recomputes |
| **Embedded AI analyst** — grounded answers, diagnosis, execution, honest uncertainty | AI Analyst (`/analyst`) |

Edits to campaigns (budgets, spend, registrations, the last-7-day count, targets, status, or a bet's signal inputs) are saved to Postgres; pace, projections, badges and every dashboard number recompute from them — the insight→action loop.

**2026 plan and simulated data.** The Campaigns table holds the 2026 plan: the five bets as eight campaigns, with the model's budgets and target attendees (₹3,00,000 and 2,810; plus a ₹15,000 ops budget for the show-up programme). Because the fest is in the future, the 2026 actuals are **simulated** as a snapshot on 29 Nov 2026, day 63 of an 82-day runway before a 19–20 Dec event (`plan_meta`). The snapshot is deliberately mixed so the badges show real decisions: referrals scale, colleges change, community stops on opt-outs. Projections carry each campaign's last-7-day pace to the close and multiply by its 2025 show-up rate (`v_campaign_progress`). Full definitions are in `data/knowledge/07-plan-2026.md`. Everything labelled 2025 is sourced from the dataset.

**Reset to original data.** The Campaigns and Tasks pages have a *Reset to original data* button. After a plain-language confirmation it puts the 8 campaigns (the 2026 plan snapshot), the 4 starting tasks and the base/stretch targets back to the original starting data, and deletes any campaigns or tasks that were added (`POST /api/reset`). It writes the original rows first and only then removes extras, so a failure never leaves a table empty. The source dataset tables (`src_*`) and `plan_meta` are never edited by the app, so they need no reset. The starting rows live in `src/lib/seed-data.ts` and must match `supabase/seed.sql`; `npm run reset-data` does the same from the terminal. There is no passcode: anyone with the link can reset, which suits a review demo.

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
- **Google Gemini** — `gemini-3.5-flash-lite` with `gemini-2.5-flash` as fallback (chat/agent; when every key is rate-limited on one model the next model is used, since free quotas are per model) and `gemini-embedding-001` (embeddings, requested at **768 dims** via `outputDimensionality` to match the pgvector column). Supports **multiple API keys with automatic failover**: set `GOOGLE_API_KEYS` to a comma-separated list; on a 429/quota error the app rotates to the next key and sticks to the one that works (`src/lib/gemini.ts`).
- **LangChain** (`@langchain/google-genai`, `@langchain/core`) — chat model, tool definitions, tool-calling loop. (Embeddings call Google's REST `batchEmbedContents` directly so the output dimension can be pinned to 768 — see `src/lib/embeddings.ts`.)
- **Web search** — Google Search via Gemini's built-in grounding tool (uses the same Gemini key, no extra signup). If `TAVILY_API_KEY` is set, Tavily is used first and Gemini Google Search is the fallback.
- **Vercel** — deploy target (you host it).

**AI tools used to build this.** *Claude Code* (Anthropic's AI coding assistant) was used, under the submitter's direction, to write and refactor the app code, SQL schema and views, the data loader and summary scripts, the slide HTML and this README; to run the builds, tests and screenshots; and to render the PDF. The figures were not taken on trust: every 2025 number was recomputed independently from the raw spreadsheet (Python) and checked against the SQL views, the growth model was reconstructed and re-run on the corrected baseline, and the analyst was tested against hand-computed answers (section 6). Inside the product, the AI analyst runs on Google Gemini (above). Other tools: headless Chrome to render the slide PDF, `exceljs` to read the dataset, Python for cross-checks.

## 4. Setup

### Prerequisites
- Node ≥ 20, a free **Supabase** project, a **Gemini** API key ([aistudio.google.com](https://aistudio.google.com/app/apikey)). A **Tavily** key ([tavily.com](https://app.tavily.com)) is optional.

### Steps
```bash
cp .env.example .env.local      # fill in all keys
npm install
```
1. In the **Supabase SQL editor**, run `supabase/schema.sql`, then `supabase/plan2026.sql`, then `supabase/seed.sql`, then `supabase/dataset.sql`.
2. Load the original dataset (`data/raw/Attendee Dataset.xlsx`, ~28k rows) into the `src_*` tables. The loader removes import-retry duplicates and verifies every table's row count:
   ```bash
   npm run load-dataset            # add -- --dry to parse without writing
   ```
3. Embed the knowledge base into pgvector:
   ```bash
   npm run ingest
   ```
4. Run it:
   ```bash
   npm run dev        # http://localhost:3000
   ```
5. Optional — question the analyst from the terminal, with the SQL it ran (`||` separates follow-ups in one conversation):
   ```bash
   npm run ask -- "Did we hit the 2025 visitor goal? || And the registration goal?"
   ```

### Deploy (Vercel)

The submitted build is live at **https://risa-assignment-ten.vercel.app**.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FKhusiSoni%2Frisa-assignment&env=NEXT_PUBLIC_SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,GOOGLE_API_KEYS&envDescription=Supabase%20project%20URL%20%2B%20service-role%20key%2C%20and%20one%20or%20more%20comma-separated%20Gemini%20API%20keys&project-name=campusfest-growth-center)

The Next.js app is at the **repository root**, so Vercel auto-detects it — no Root Directory or build settings to change. Either click the button above, or in Vercel choose **Add New → Project → Import** this repo and click **Deploy**.

Environment variables (Vercel → Project → Settings → Environment Variables):

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Yes** | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | Server-only; never exposed to the browser |
| `GOOGLE_API_KEYS` | **Yes** | One or more Gemini keys, comma-separated (failover on rate limits). `GOOGLE_API_KEY` also works |
| `TAVILY_API_KEY` | No | Web search is on without it (Google Search via Gemini). If set, Tavily is tried first |
| `GEMINI_CHAT_MODEL` | No | Default `gemini-3.5-flash-lite,gemini-2.5-flash` — one model or a comma-separated fallback list (free quotas are per model) |
| `GEMINI_EMBED_MODEL` | No | Default `gemini-embedding-001` |
| `GEMINI_EMBED_DIM` | No | Default `768` (must match `vector(768)` in `supabase/schema.sql`) |

The database must be set up once (steps 1–3 above: the three SQL files, `npm run load-dataset`, `npm run ingest`) — Vercel only hosts the app. The chat route runs on the Node.js runtime (`maxDuration = 60`).

## 5. Data sources, assumptions & calculations

- **Source data:** the provided *Attendee* dataset (CampusFest 2025), kept at `data/raw/Attendee Dataset.xlsx` and loaded **in full** into nine `src_*` tables (event, targets, campaigns, 481 daily marketing rows, 3,685 people, 11,650 interactions, 2,840 registrations, 5,907 status versions, 3,370 check-ins). The 26 exact import-retry duplicates (2 daily, 4 status, 20 check-in records) are removed by stable ID, as the dataset's Read me instructs. The dashboard summaries in `supabase/seed.sql` are aggregates of the same data.
- **Counting rules (encoded once, in SQL views in `supabase/dataset.sql`):** an attendee is a *distinct external person with an admitted + verified check-in* (`v_verified_visitors`); registration status is the latest version per registration (`v_registration_status`); `v_campaign_funnel_2025` gives each campaign's full funnel for external people, plus an unattributed walk-in row. On these rules 2025 had **2,050** verified external attendees (1,925 campaign-attributed + 125 walk-ins) and **2,800** external registrants, against the official revised goals of 2,200 visitors and 3,200 registrations. Internal, staff and test people (40 admitted) never count.
- **Key calculations** (all reproducible in SQL from the `src_*` tables; `npm run derive-summaries` regenerates the dashboard's funnel, status and daily tables from them): cost per attendee = net spend ÷ verified attendees; register→attend = registered attendees ÷ registrants; funnel step-conversions.
- **One basis for attendees:** the dashboard, the targets and the 2025 baseline all count *campaign-attributed* verified external attendees (2025: **1,925** at **₹142** each, 68.8% of 2,800 registrants). The 125 walk-ins are reported separately, so they never inflate a comparison; with them, 2025 had 2,050 verified visitors (₹134 each) against the official 2,200 goal.
- **Model (assumptions):** base **2,810** attendees @ ₹3.0L (₹107 each) and stretch **3,958 ≈ 4,000** @ ₹5.95L (₹150 each), from a greedy ₹1,000-step budget allocation where each channel's marginal cost rises linearly to 2× at its cap (referrals 3×, partnerships and community 2.2×, ambassadors 2×, organic search 1.8× their 2025 attendees), with costs 10%/20% below 2025. The reconstruction reproduces the deck's channel budgets (e.g. referrals ₹77k base / ₹69k stretch). Correcting the 2025 baseline to the dataset's counting rules lowered organic search by 36 attendees, moving the targets from 2,846 / 3,994. Full reasoning in `data/knowledge/01-growth-model.md` and `06-assumptions-sources.md`.
- **Prioritization framework:** **ICE** (Impact × Confidence × Ease, each 1–10) for the five bets — `data/knowledge/03-five-bets.md`.
- Facts vs assumptions are separated throughout, and the analyst is instructed to keep them separate.

## 6. Testing the analyst

The analyst is tested on unfamiliar questions, changed data, and when to refuse. Try:
- *"How are we tracking vs the base-case target?"* → runs SQL on live totals, compares to `targets`.
- *"Which campaign should we cut and why?"* → SQL on cost/attendee + RAG playbook → recommends Creator Partners.
- *"Benchmark our ₹142 cost per attendee against other Indian college fests."* → web search, cites sources, marks as external.
- *"Create a task to pause Paid Social."* → proposes a task; nothing is written until you click **Confirm**.
- Change a campaign's attendees in `/campaigns`, then ask *"what's our blended CAC now?"* → the answer reflects the edit.
- Ask something the data can't answer (e.g. *"what's the weather on event day?"* with no web result) → it says so instead of guessing.

**Verified results** (run with `npm run ask`; expected answers computed independently from the raw spreadsheet in Python):

| Question | Analyst answer | Expected | Notes |
|---|---|---|---|
| Compare 2025 cancellation rate, Paid Social vs Campus Ambassadors | 8.82% vs 4.42% | 60/680, 23/520 | latest status per registration |
| Did we hit the official 2025 unique visitor goal? | No — 2,050 vs 2,200 | 2,050 / 2,200 | uses the revised target version |
| *Follow-up:* And what about the registration goal? | No — 2,800 vs 3,200 | 2,800 / 3,200 | resolves "what about" from history |
| How many external people had registered as of 1 March 2025? | 1,144 | 1,144 | end-of-day IST cut-off |
| Which campaign generated the most opt-outs, and its share? | Paid Social, 117 (51.09%) | 117 / 229 | share computed in SQL |
| What was the gender split of attendees? | Not in the data; lists the fields that exist | refuse | checked the schema first |

Fixes these tests drove: exact campaign ids/channels and target versions in the analyst's schema notes (it had filtered on display names); "an empty result is not proof the data is missing — check your filters and retry"; all arithmetic in SQL (it once mis-added a total in prose); a model fallback chain for free-tier quota.

## 7. Security notes
- The service-role key is server-only (API routes). Never exposed to the browser.
- The SQL tool executes through `run_read_query`, a `SECURITY DEFINER` function that **accepts only a single `SELECT`/`WITH` query**, caps rows at 500 and runtime at 10 s, and is executable **only by the service role** (revoked from `anon`/`authenticated`) — defence in depth against the model generating a write. The `src_*` tables have RLS enabled with no policies and the views are `security_invoker`, so the public anon key reads nothing from them. For a multi-tenant deployment, also add RLS to the operational tables and a dedicated read-only role.
- No auth is included (single-team demo). Add Supabase Auth before exposing it publicly.

## 8. Known limitations
- `ivfflat` index uses `lists = 100`; fine for this small corpus, tune for larger ones.
- The analyst caps tool loops at 8 steps and history at the last 8 turns.
- **2026 actuals are simulated** (one snapshot, as of 29 Nov 2026), not a live feed. To use real numbers, edit the campaigns (or update `plan_meta.as_of`) and everything recomputes. The projection is a simple run-rate: it does not model a late registration surge or seasonality.
- Before the event, two slide-3 rules use proxies: show-up (bet 4) is read from 48-hour confirmations, and paid cost (bet 5) uses expected rather than verified attendees. Bet 2's "show-up ≥ 80%" condition can only be checked after the event. The "after 3 weeks" qualifiers are not enforced in SQL (every bet is past 3 weeks in the snapshot).
- Target registrations are rounded per campaign, so they total 3,504 against the model's unrounded 3,501.
- Web search uses Google Search grounding through Gemini (counts against the Gemini key's free-tier grounding quota) or Tavily when configured. Grounded source links are Google redirect URLs titled by domain. If search fails, the analyst says so and answers from SQL + RAG only.
- Daily spend can be negative (credits/refunds in the source data) — kept as-is for fidelity; totals use net spend.
- Embeddings are Gemini `gemini-embedding-001`, reduced to **768 dims** (`GEMINI_EMBED_DIM`) to fit the `vector(768)` column and stay under pgvector's 2000-dim index limit. The plan originally named `all-MiniLM-L6-v2`; swapped to Gemini for simpler Vercel cold starts (documented trade-off). To change the dimension, update `GEMINI_EMBED_DIM`, the `vector(...)` column in `supabase/schema.sql`, and re-run `npm run ingest`.

## 9. Project layout
```
supabase/schema.sql · seed.sql        DB schema (pgvector, RPCs) + seed data
supabase/dataset.sql                  src_* tables for the original dataset + rule-encoding views
supabase/plan2026.sql                 2026 plan columns, plan_meta timeline, v_campaign_progress, v_bet_signals
data/knowledge/*.md                   RAG knowledge base (strategy, bets, KPIs)
data/raw/Attendee Dataset.xlsx        original provided dataset (Challenge A), kept for testing
docs/                                 3-slide strategy PDF + its HTML source
scripts/ingest.ts                     embed knowledge base → pgvector
scripts/load-dataset.ts               load + dedupe the original xlsx into src_* tables
scripts/ask.ts                        question the analyst from the terminal (shows its SQL)
scripts/derive-summaries.ts           rebuild dashboard funnel/status/daily tables from src_* (--sql prints seed rows)
scripts/reset-data.ts                 reset campaigns/tasks/targets to the starting data (same as the in-app button)
src/lib/                              supabase, embeddings, rag, agent, metrics
src/app/                             dashboard, campaigns, tasks, analyst + /api
```
