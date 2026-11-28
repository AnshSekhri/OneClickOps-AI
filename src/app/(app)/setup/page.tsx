"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, CircleDashed, ExternalLink, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Badge, Notice, PageHeader } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

interface Status {
  environment?: string;
  version?: string;
  ai: { configured: boolean; model: string; provider: string };
  database: { configured: boolean };
  auth: { configured: boolean };
  test?: { ok: boolean; latencyMs?: number; error?: string };
}

function Code({ children }: { children: string }) {
  return <pre className="mt-2 overflow-x-auto rounded-lg border border-line bg-stone-50 p-3 font-mono text-xs leading-relaxed">{children}</pre>;
}
function A({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-brand-dark underline">
      {children}<ExternalLink className="h-3 w-3" aria-hidden />
    </a>
  );
}
const K = ({ children }: { children: ReactNode }) => <code className="rounded bg-stone-100 px-1 font-mono text-xs">{children}</code>;

type State = "ok" | "todo" | "info" | "checking";
function Check({ state, title, detail }: { state: State; title: string; detail: ReactNode }) {
  const Icon = state === "ok" ? CheckCircle2 : state === "todo" ? XCircle : state === "checking" ? Loader2 : CircleDashed;
  return (
    <li className="flex gap-3 py-3">
      <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", state === "ok" && "text-ok", state === "todo" && "text-bad", state === "info" && "text-ink-mute", state === "checking" && "animate-spin text-brand")} aria-hidden />
      <div className="min-w-0">
        <div className="text-sm font-medium">{title}</div>
        <div className="mt-0.5 text-xs text-ink-soft">{detail}</div>
      </div>
    </li>
  );
}

export default function Setup() {
  const [s, setS] = useState<Status | null>(null);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async (test = false) => {
    setTesting(test);
    try { setS(await (await fetch(test ? "/api/status?test=1" : "/api/status")).json()); } catch { setS(null); } finally { setTesting(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const core = [s?.ai.configured, s?.test?.ok].filter(Boolean).length;

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Setup & go-live guide"
        description="A checklist to take OneClickOps AI from local to a live production site. The app works without any keys (deterministic engine); each one unlocks a capability."
        actions={<button className="btn-secondary" onClick={() => load(true)} disabled={testing}>{testing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />} Re-check &amp; test AI</button>}
      />

      <section className="card mb-6 p-5" aria-label="Readiness checklist">
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Production readiness</h2><Badge tone={core === 2 ? "ok" : "warn"}>{core}/2 core checks</Badge></div>
        <ul className="mt-1 divide-y divide-line">
          <Check state={!s ? "checking" : s.ai.configured ? "ok" : "todo"} title="Gemini API key" detail={s?.ai.configured ? `Detected for ${s.ai.model}.` : <>Not set. Add <K>GEMINI_API_KEY</K> (step 1 below).</>} />
          <Check state={testing ? "checking" : !s?.test ? "info" : s.test.ok ? "ok" : "todo"} title="Live AI connection" detail={!s?.test ? "Press “Re-check & test AI” to make one real call." : s.test.ok ? `Connected in ${s.test.latencyMs} ms.` : s.test.error} />
          <Check state={s?.database.configured ? "ok" : "info"} title="Supabase (optional for now)" detail={s?.database.configured ? "URL and anon key detected." : "Not set. Data is stored per browser until you wire up Supabase (step 2)."} />
          <Check state={s?.auth.configured ? "ok" : "info"} title="AUTH_SECRET (needed once sign-in is added)" detail={s?.auth.configured ? "Detected." : "Not set. Generate one in step 3."} />
          <Check state="ok" title="Security headers" detail="CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy and HSTS (in production) are applied to every response." />
          <Check state="ok" title="Server-side secrets and rate limiting" detail="The AI key is only used in API routes; AI endpoints are rate limited and inputs are schema-validated." />
          <Check state="info" title="Accounts & shared storage" detail={s?.database.configured ? <>Available: people can sign in at <K>/login</K> and sync across devices. Guests keep data in their browser.</> : "Not configured. Without Supabase each browser keeps its own data; use Settings → Backup to move it."} />
        </ul>
        {s?.environment && <p className="mt-2 text-xs text-ink-mute">Running in {s.environment} mode · v{s.version}</p>}
      </section>

      <div className="space-y-6">
        <section className="card p-5" aria-label="Gemini">
          <h2 className="text-base font-semibold">1. Google Gemini API key <span className="ml-1 text-xs font-normal text-ink-mute">recommended</span></h2>
          <p className="mt-1 text-sm text-ink-soft">Enables AI-generated plans, the AI report narrative and &quot;Ask about this report&quot;.</p>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-ink-soft">
            <li>Open <A href="https://aistudio.google.com/apikey">Google AI Studio: Get API key</A> and sign in.</li>
            <li>Click <b>Create API key</b> and copy it.</li>
            <li>Put it in <K>GEMINI_API_KEY</K> (local: <K>.env.local</K>; production: your host&apos;s environment settings).</li>
            <li>If you see a &quot;model no longer available&quot; error, set <K>GEMINI_MODEL</K> to a current model (default: gemini-3.1-flash-lite). <A href="https://ai.google.dev/gemini-api/docs/models">Model list</A>.</li>
          </ol>
          <p className="mt-2 text-xs text-ink-mute">Free-tier keys have rate limits. For a public site, enable billing in Google AI Studio so planning stays fast and reliable. <A href="https://ai.google.dev/gemini-api/docs/pricing">Pricing</A></p>
        </section>

        <section className="card p-5" aria-label="Supabase">
          <h2 className="text-base font-semibold">2. Supabase <span className="ml-1 text-xs font-normal text-ink-mute">for accounts and cloud storage</span></h2>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-ink-soft">
            <li>Create a project at <A href="https://supabase.com/dashboard">supabase.com/dashboard</A>.</li>
            <li><b>Project Settings → API</b>: copy the Project URL into <K>NEXT_PUBLIC_SUPABASE_URL</K> and the anon/publishable key into <K>NEXT_PUBLIC_SUPABASE_ANON_KEY</K>. Never ship the service-role key to the browser.</li>
            <li><b>SQL Editor</b>: run <K>supabase/migrations/0001_init.sql</K>, then <K>0002_cloud_sync.sql</K> (tables, indexes, per-user Row Level Security and cloud sync columns).</li>
            <li><b>Authentication → Providers</b>: enable Email. <b>Authentication → URL Configuration</b>: set Site URL to your live address (and add <K>http://localhost:3000</K> under Redirect URLs for local testing) so confirmation and magic links work.</li>
          </ol>
        </section>

        <section className="card p-5" aria-label="Auth secret">
          <h2 className="text-base font-semibold">3. AUTH_SECRET <span className="ml-1 text-xs font-normal text-ink-mute">you generate it</span></h2>
          <Code>{`# macOS / Linux / Git Bash
openssl rand -base64 32

# Windows PowerShell
[Convert]::ToBase64String((1..32 | % { Get-Random -Max 256 }) -as [byte[]])`}</Code>
        </section>

        <section className="card p-5" aria-label="Deploy">
          <h2 className="text-base font-semibold">4. Go live on Vercel</h2>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-ink-soft">
            <li>Run the checks locally: <K>npm run typecheck && npm run lint && npm test && npm run build</K> (CI runs the same on every push).</li>
            <li>Push the repo to GitHub, then <A href="https://vercel.com/new">import it in Vercel</A> (framework: Next.js, no config needed).</li>
            <li>Project → Settings → Environment Variables: add <K>GEMINI_API_KEY</K>, <K>GEMINI_MODEL</K> (and the Supabase / AUTH values when ready) for Production.</li>
            <li>Deploy, then open <K>/setup</K> on the live URL and press <b>Re-check &amp; test AI</b>.</li>
            <li>Add your custom domain under Project → Settings → Domains (HTTPS is automatic).</li>
          </ol>
          <Code>{`GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.1-flash-lite
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
AUTH_SECRET=...`}</Code>
          <div className="mt-3"><Notice tone="warn">Never commit <K>.env*</K> files, paste keys into chat, or give a secret a <K>NEXT_PUBLIC_</K> prefix: those values are shipped to every visitor.</Notice></div>
        </section>

        <section className="card p-5" aria-label="Before inviting customers">
          <h2 className="text-base font-semibold">Before you invite real customers</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink-soft">
            <li>In Supabase, decide whether to keep &quot;Confirm email&quot; on (recommended) and configure an SMTP provider for reliable email delivery at scale.</li>
            <li>Publish a privacy policy and terms; mention that task text and column names are sent to Google Gemini.</li>
            <li>Replace the in-memory rate limiter with a shared store (e.g. Upstash Redis) if you expect heavy traffic.</li>
            <li>Replace the <K>xlsx</K> package with a maintained build if you accept untrusted spreadsheets from the public.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
