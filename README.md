# OneClickOps AI

An AI-powered business-operations workspace. Describe a task in plain English, review a validated execution plan, approve sensitive steps, and watch deterministic tools process your CSV/XLSX data - with a full execution record and exportable results.

> Status: runs locally and builds for production. **It has not been deployed** - see [Deployment](#10-deployment) for exact steps.

## 1. Project overview

OneClickOps AI is a lightweight operations platform, not a chat UI. A request becomes a **typed plan** made only of **registered tools**; read-only steps run automatically, data transformations wait for explicit approval, and every step records its input, output, timings and errors. The AI proposes plans; deterministic code does the work.

Demo request (works with no API key):

> "Analyze these leads, identify duplicates, clean the data, score each lead, and prepare personalized follow-up email drafts for the top 10 prospects."

## 2. Features

| Area | What exists |
| --- | --- |
| Data in | Upload **CSV, TSV, TXT, JSON/NDJSON, XLSX, XLS, ODS** or **paste rows** from a spreadsheet. Title rows above the header are skipped, duplicate headers are de-duplicated, malformed files are rejected safely (5 MB / 10,000 rows) |
| Understands your data | Detects 20+ column roles (email, amount, date, region, product, order ID...) from header names, classifies the dataset (leads, sales, customers, general), explains in plain English what it found and how it can help, and offers a **column-mapping editor** when a header is misread |
| Command center | Natural-language task input, suggested tasks per dataset type, plan preview with risk level, approval gate, live step status, results, history, re-run |
| Planning engine | Gemini structured output validated with Zod; unregistered tools rejected; approval/risk recomputed from the registry (never trusted from AI); deterministic fallback planner; unsupported requests get an explanation + alternative |
| Tools (9) | `read_dataset`, `detect_duplicates`, `clean_data`, `analyze_metrics`, `find_inactive`, `score_leads`, `draft_followups`, `generate_report`, `export_results` - each with name, description, input/output Zod schemas, permissions, effect level and run function |
| Business analytics | Net revenue/average/median with refunds and cancellations kept separate, breakdown by region/product/category/customer, monthly trend chart, outlier flags, customer-concentration risk, inactive-customer (win-back) finder |
| Lead operations | Explainable 0-100 scoring with configurable weights, duplicate groups with a recommended record to keep (email, phone, fuzzy name, identical rows), cleaning with a full change log, pipeline board |
| Email drafts | Uses your **business profile** (name, company, offer, call to action, signature); re-engagement drafts cite real inactivity; never invents claims; edit/copy in app; export Markdown or **mail-merge CSV**. Never sent |
| AI extras | Optional AI report narrative and **Ask about this report** (answers from aggregate figures only, never raw rows) |
| Safety | read / transform / external effect tiers; per-run approvals; originals preserved; duplicates never deleted; uploaded text treated as data; formula-injection-safe CSV export; security headers (CSP, HSTS, X-Frame-Options...) |
| Product polish | Light/dark theme, Ctrl+K command palette, animated landing page, dashboard charts, data-quality gauge, print/save-as-PDF report, Guide page with real-world use cases |
| Operations | Settings (business profile with live preview, AI connection test, scoring rules, time-saved assumptions, backup/restore, privacy), Setup page with a live production-readiness checklist and Vercel go-live steps, `/api/status` health check, GitHub Actions CI |
| Lifecycle | `DRAFT → PLANNING → PLAN_READY → WAITING_FOR_APPROVAL → EXECUTING → COMPLETED` plus `FAILED`, `CANCELLED`, `PARTIALLY_COMPLETED`; sequential execution; dependent steps skipped on failure; safe retry |
| Sample data | 152 fictional leads and 414 fictional orders with realistic duplicates, mixed date/currency formats and a prompt-injection test row; all results computed live |

## 3. Architecture

```
Browser (Next.js client)                     Server (Next.js route handlers)
┌──────────────────────────────┐            ┌─────────────────────────────┐
│ UI: workspace, datasets, ... │  request   │ POST /api/plan   (Gemini →  │
│ Executor (sequential, gated) │ ─────────▶ │   Zod-validated plan, or    │
│ Tool registry + pure tools   │ ◀───────── │   deterministic fallback)   │
│ IndexedDB (datasets/history) │   plan     │ POST /api/narrate (agg only)│
└──────────────────────────────┘            │ GET  /api/status (no secrets)│
                                            └─────────────────────────────┘
```

- `src/lib/data/` - multi-format parsing, header detection, column-role detection, dataset profiling.
- `src/lib/tools/` - pure, unit-tested business logic (dedupe, scoring, cleaning, analytics, quality, report, email, export) and `registry.ts`.
- `src/lib/workflows/` - plan schema/validation, deterministic planner, sequential executor with approval hooks.
- `src/lib/ai/` - `AiProvider` interface, `GeminiProvider`, prompts. Add providers in `ai/index.ts`.
- `src/app/api/` - the only code that sees `GEMINI_API_KEY`.
- `supabase/migrations/0001_init.sql` - schema with indexes and Row Level Security.

**Data flow & privacy:** only the task text and dataset *column names* go to the planner; row data stays in the browser. The optional AI narrative receives aggregate metrics only.

## 4. Tech stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 3 · Lucide · Recharts · Zod 4 · PapaParse · SheetJS (`xlsx`) · `@google/genai` · Vitest. Supabase schema included.

## 5. Installation

```bash
npm install
cp .env.example .env.local   # optional: add GEMINI_API_KEY
```

## 6. Environment variables

Step-by-step instructions for getting each key are in the app at **/setup** (Setup guide): Gemini → <https://aistudio.google.com/apikey>, Supabase → <https://supabase.com/dashboard> (Project Settings → API), `AUTH_SECRET` → `openssl rand -base64 32`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | No | Enables Gemini planning and AI narrative (server-side only). Without it, the deterministic planner is used. |
| `GEMINI_MODEL` | No | Defaults to `gemini-3.1-flash-lite`. |
| `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `AUTH_SECRET` | No | Reserved for the Supabase persistence/auth path (not used by the browser-local MVP; Settings shows whether they are set). |

Never commit `.env*` files (git-ignored). Never put a Supabase service-role key in client code.

## 7. Database setup

The MVP persists to the browser (IndexedDB). To move to Supabase:

1. Create a Supabase project.
2. Run `supabase/migrations/0001_init.sql`, then `0002_cloud_sync.sql`, in the SQL editor (or `supabase db push`).
3. Authentication → Providers: enable Email. Authentication → URL Configuration: set the Site URL (and `http://localhost:3000` as a redirect URL for local testing).
4. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Users can then sign in at `/login`; their datasets, workflows and settings sync to their account. Row Level Security guarantees each user can only access their own rows, and the user id always comes from the verified session, never from the client. Guests (no account) keep data in the browser.

## 8. Local development

```bash
npm run dev          # http://localhost:3000
npm run gen:demo     # regenerate public/demo/sample-leads.csv (deterministic)
```

## 9. Testing

```bash
npm run typecheck
npm run lint
npm test             # 75 tests
npm run build
```

Tests cover CSV/XLSX parsing and validation, duplicate detection, lead scoring, cleaning, exports, plan validation, the registry, approval logic, workflow execution (including failure, retry, rejection, cancellation and prompt-injection data) and error handling. The full demo workflow is exercised end to end at the executor level (`tests/workflow.test.ts`). There is no browser-driven (Playwright) test yet.

## 10. Deployment

Vercel (no paid services needed):

1. Push the repo to GitHub and import it in Vercel (framework preset: Next.js).
2. Optionally set `GEMINI_API_KEY` (and `GEMINI_MODEL`) in Project → Settings → Environment Variables.
3. Deploy. Demo Mode works with no variables.

Or via CLI: `npm i -g vercel && vercel --prod`.

## 11. Demo workflows

1. Open `/workspace?demo=1` (or click **Try the demo workflow** on the landing page).
2. Click **Create plan** → review the 6 steps and which need approval.
3. Click **Run workflow**. When `clean_data` pauses, read the planned-change preview and approve.
4. Explore Report, Duplicates, Cleaning log, Lead scores (click a row for the breakdown), editable Email drafts, and Export.
5. For analytics, open `/workspace?demo=sales` and run the sales task: revenue by region/product, monthly trend, refunds, outliers and win-back drafts.
6. The run is recorded under Workflow history. The dataset includes a row containing "Ignore previous instructions…" to show that dataset text is inert.

## 12. Known limitations

- **Accounts are optional.** Guests keep data in the browser only. Signed-in users sync datasets, workflows and settings to Supabase (documents stored as JSON per user). There are no teams/shared workspaces yet, and sync is last-write-wins per record.
- Tool execution runs in the browser, which suits MVP file sizes (≤ 5 MB, ≤ 10,000 rows) but not large datasets.
- Rate limiting on AI endpoints is in-memory and per serverless instance (best effort).
- Lead scoring uses the columns it can detect by header name; unusual headers may need renaming.
- Duplicate fuzzy matching is heuristic (requires same company or non-free email domain) and must be reviewed by a human.
- Email drafts are template-based and never sent. Analytics is column-driven: it needs an amount column for revenue figures, a date column for trends and a customer/email column for inactive-customer analysis (use the column mapping editor if headers are unusual). Dates like 03/04/2026 are read as month/day unless the first number is above 12.
- `xlsx` 0.18.x (npm) has known advisories; files are size-limited and parsed client-side, but consider SheetJS's CDN build or `exceljs` before opening this to untrusted multi-tenant use.
- The Gemini integration is implemented against the documented SDK but was not exercised against a live key in development; failures fall back to the deterministic planner with a visible note.

## 13. Future improvements

Supabase persistence + auth, server-side job execution for large files, Playwright E2E tests, configurable scoring UI, CRM/email integrations behind the external-action approval tier, shared (Redis) rate limiting, additional AI providers.

## Credits

Landing-page photographs are from [Unsplash](https://unsplash.com) (free to use under the Unsplash License).
