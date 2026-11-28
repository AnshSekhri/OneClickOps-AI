/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import {
  ArrowRight, Copy, Database, FileCheck2, FileText, Gauge, ListChecks, Mail, ShieldCheck, UserCheck, Zap,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { AiBadge } from "@/components/ai-badge";
import { LiveMock } from "@/components/live-mock";
import { CountUp, Reveal } from "@/components/motion";

const STEPS = [
  { t: "Describe", d: "Write the task in plain English and attach a CSV or XLSX file." },
  { t: "Plan", d: "AI turns the request into a validated, ordered list of registered tools." },
  { t: "Approve", d: "Read-only steps run automatically. Anything that transforms data waits for you." },
  { t: "Execute", d: "Steps run one at a time with live status, inputs, outputs and timings." },
  { t: "Review", d: "Inspect results, edit drafts and export. Every number comes from real tool output." },
];

const OPS = [
  { icon: Database, t: "Dataset reader", d: "Validates CSV/XLSX, detects columns, previews data, rejects malformed files." },
  { icon: Copy, t: "Duplicate detection", d: "Exact email/phone and fuzzy name matching, with reasons and a record to keep." },
  { icon: Gauge, t: "Lead scoring", d: "Deterministic, configurable scores with explanations, gaps and next actions." },
  { icon: ListChecks, t: "Data cleaning", d: "Whitespace, casing, emails, phones, countries and companies, with a change log." },
  { icon: FileText, t: "Business reports", d: "Executive summary, metrics and actions built from actual results." },
  { icon: Mail, t: "Email drafts", d: "Personalized drafts from available fields only. Never sent automatically." },
];

const FLOWS = [
  "Analyze leads, remove duplicates, score them and draft emails for the top 10",
  "Clean a spreadsheet and standardize phone numbers and countries",
  "Find duplicate customer records and export a review report",
  "Summarize data quality and key insights from a dataset",
];

const TOOLS = ["read_dataset", "detect_duplicates", "clean_data", "score_leads", "draft_followups", "generate_report", "export_results"];

export default function Landing() {
  return (
    <div className="min-h-screen overflow-x-clip bg-bg">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/70 backdrop-blur-lg">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-white"><Zap className="h-4 w-4" aria-hidden /></span>
            OneClickOps AI
          </Link>
          <nav className="flex items-center gap-1 text-sm" aria-label="Primary">
            <a href="#how" className="hidden rounded-lg px-3 py-2 text-ink-soft hover:bg-stone-100 sm:block">How it works</a>
            <a href="#ops" className="hidden rounded-lg px-3 py-2 text-ink-soft hover:bg-stone-100 sm:block">Operations</a>
            <a href="#safety" className="hidden rounded-lg px-3 py-2 text-ink-soft hover:bg-stone-100 sm:block">Safety</a>
            <ThemeToggle />
            <Link href="/dashboard" className="btn-primary">Open app</Link>
          </nav>
        </div>
      </header>

      <main>
        {/* HERO */}
        <section className="relative">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[38rem] bg-[radial-gradient(60%_60%_at_50%_0%,rgb(var(--brand)/0.16),transparent)]" />
          <div aria-hidden className="pointer-events-none absolute -left-24 top-24 -z-10 h-72 w-72 rounded-full bg-violet-400/20 blur-3xl animate-blob" />
          <div aria-hidden className="pointer-events-none absolute -right-24 top-40 -z-10 h-72 w-72 rounded-full bg-indigo-400/20 blur-3xl animate-blob [animation-delay:3s]" />
          <div className="mx-auto max-w-4xl px-4 pb-16 pt-20 text-center">
            <Reveal><AiBadge /></Reveal>
            <Reveal delay={80}>
              <h1 className="text-4xl font-semibold tracking-tight md:text-6xl">
                Your business operations.<br /><span className="grad-text">One intelligent workspace.</span>
              </h1>
            </Reveal>
            <Reveal delay={160}>
              <p className="mx-auto mt-5 max-w-2xl text-lg text-ink-soft">
                Turn repetitive business tasks into structured, AI-powered workflows. Plan, execute, and review operations from one place.
              </p>
            </Reveal>
            <Reveal delay={240}>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <Link href="/workspace" className="btn-primary px-5 py-2.5 shadow-lg shadow-brand/25 transition hover:-translate-y-0.5">Start a task <ArrowRight className="h-4 w-4" aria-hidden /></Link>
                <Link href="/workspace?demo=1" className="btn-secondary px-5 py-2.5 transition hover:-translate-y-0.5">Try with sample leads</Link>
              </div>
            </Reveal>
            <LiveMock />
          </div>
        </section>

        {/* TOOL MARQUEE */}
        <section aria-label="Registered tools" className="border-y border-line bg-surface/60 py-4">
          <div className="relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
            <div className="flex w-max animate-marquee gap-3">
              {[...TOOLS, ...TOOLS, ...TOOLS, ...TOOLS].map((t, i) => (
                <code key={i} className="rounded-full border border-line bg-surface px-3 py-1 font-mono text-xs text-ink-soft">{t}</code>
              ))}
            </div>
          </div>
        </section>

        {/* STATS */}
        <section className="mx-auto grid max-w-5xl grid-cols-2 gap-6 px-4 py-16 text-center md:grid-cols-4" aria-label="Highlights">
          {[
            { n: 7, s: "", l: "registered tools" },
            { n: 3, s: "", l: "action safety tiers" },
            { n: 100, s: "%", l: "of numbers from real tool output" },
            { n: 0, s: "", l: "emails sent automatically" },
          ].map((x, i) => (
            <Reveal key={x.l} delay={i * 90}>
              <div className="text-4xl font-semibold tracking-tight"><span className="grad-text"><CountUp to={x.n} suffix={x.s} /></span></div>
              <div className="mt-1 text-xs text-ink-mute">{x.l}</div>
            </Reveal>
          ))}
        </section>

        {/* HOW */}
        <section id="how" className="mx-auto max-w-5xl px-4 pb-20" aria-labelledby="how-h">
          <div className="grid items-center gap-10 md:grid-cols-2">
            <Reveal>
              <h2 id="how-h" className="text-2xl font-semibold tracking-tight md:text-3xl">An operations platform, not a chat box</h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                Every request becomes a typed plan built only from a fixed registry of tools. You see the plan, the risk level and exactly which steps need approval before anything runs. The AI proposes; deterministic code executes; you decide.
              </p>
              <Link href="/workspace" className="mt-5 inline-flex items-center gap-1 text-sm font-medium text-brand-dark hover:gap-2 transition-all">Open the workspace <ArrowRight className="h-4 w-4" aria-hidden /></Link>
            </Reveal>
            <Reveal delay={120}>
              <div className="group relative overflow-hidden rounded-2xl border border-line shadow-xl shadow-brand/10">
                <img src="/img/photo-analytics.jpg" alt="Laptop showing an analytics dashboard with charts" width={1400} height={933} className="h-72 w-full object-cover transition duration-700 group-hover:scale-105" loading="lazy" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent" />
                <div className="absolute bottom-3 left-3 right-3 rounded-lg bg-surface/90 p-3 text-xs backdrop-blur"><b>Plan ready</b> · 6 steps · 1 needs your approval</div>
              </div>
            </Reveal>
          </div>
          <ol className="mt-12 grid gap-3 md:grid-cols-5">
            {STEPS.map((s, i) => (
              <Reveal as="li" key={s.t} delay={i * 80} className="card p-4 transition hover:-translate-y-1 hover:shadow-lg">
                <div className="grid h-6 w-6 place-items-center rounded-full bg-brand-tint text-xs font-semibold text-brand-dark">{i + 1}</div>
                <div className="mt-2 text-sm font-semibold">{s.t}</div>
                <p className="mt-1 text-xs leading-relaxed text-ink-soft">{s.d}</p>
              </Reveal>
            ))}
          </ol>
        </section>

        {/* OPERATIONS */}
        <section id="ops" className="mx-auto max-w-5xl px-4 pb-20" aria-labelledby="ops-h">
          <Reveal><h2 id="ops-h" className="text-2xl font-semibold tracking-tight md:text-3xl">Supported operations</h2></Reveal>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {OPS.map((o, i) => (
              <Reveal key={o.t} delay={i * 70} className="card group p-5 transition hover:-translate-y-1 hover:border-brand/50 hover:shadow-lg hover:shadow-brand/10">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-tint transition group-hover:scale-110 group-hover:bg-brand"><o.icon className="h-5 w-5 text-brand-dark transition group-hover:text-white" aria-hidden /></span>
                <div className="mt-3 text-sm font-semibold">{o.t}</div>
                <p className="mt-1 text-sm text-ink-soft">{o.d}</p>
              </Reveal>
            ))}
          </div>
          <p className="mt-3 text-xs text-ink-mute">Exports: cleaned CSV, lead-scoring CSV, duplicate report, business report and email drafts. No third-party integrations are included yet.</p>
        </section>

        {/* BENTO WITH PHOTOS */}
        <section className="mx-auto max-w-5xl px-4 pb-20" aria-label="Built for teams">
          <div className="grid gap-4 md:grid-cols-3">
            <Reveal className="group relative overflow-hidden rounded-2xl border border-line md:col-span-2">
              <img src="/img/photo-team.jpg" alt="Team working at a shared desk with laptops" width={1400} height={933} className="h-64 w-full object-cover transition duration-700 group-hover:scale-105 md:h-80" loading="lazy" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
              <div className="absolute bottom-0 p-5 text-white"><h3 className="text-lg font-semibold">Built for founders and ops teams</h3><p className="mt-1 max-w-md text-sm text-white/80">Hand off the repetitive spreadsheet work. Keep the decisions.</p></div>
            </Reveal>
            <Reveal delay={120} className="group relative overflow-hidden rounded-2xl border border-line">
              <img src="/img/photo-dashboard.jpg" alt="Dark analytics dashboard with charts on a monitor" width={1400} height={933} className="h-64 w-full object-cover transition duration-700 group-hover:scale-105 md:h-80" loading="lazy" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
              <div className="absolute bottom-0 p-5 text-white"><h3 className="text-lg font-semibold">Explainable results</h3><p className="mt-1 text-sm text-white/80">Every score shows its reasoning.</p></div>
            </Reveal>
          </div>
        </section>

        {/* FLOWS */}
        <section className="mx-auto max-w-5xl px-4 pb-20" aria-labelledby="flows-h">
          <Reveal><h2 id="flows-h" className="text-2xl font-semibold tracking-tight md:text-3xl">Example workflows</h2></Reveal>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {FLOWS.map((f, i) => (
              <Reveal as="li" key={f} delay={i * 80}>
                <Link href={`/workspace?request=${encodeURIComponent(f)}`} className="card flex items-center justify-between gap-3 p-4 text-sm transition hover:translate-x-1 hover:border-brand/50">
                  {f}<ArrowRight className="h-4 w-4 shrink-0 text-ink-mute" aria-hidden />
                </Link>
              </Reveal>
            ))}
          </ul>
        </section>

        {/* SAFETY */}
        <section id="safety" className="mx-auto max-w-5xl px-4 pb-20" aria-labelledby="safe-h">
          <Reveal className="card grid items-center gap-8 p-6 md:grid-cols-2 md:p-8">
            <img src="/img/shield.svg" alt="Illustration of a shield with a checkmark" className="w-full rounded-2xl dark:opacity-90" width={480} height={300} loading="lazy" />
            <div>
              <h2 id="safe-h" className="text-2xl font-semibold tracking-tight md:text-3xl">Safety and approval model</h2>
              <ul className="mt-5 space-y-4">
                {[
                  [ShieldCheck, "Three tiers of action", "Read-only runs automatically. Reversible transformations preview their changes and wait for approval. External actions always need explicit approval."],
                  [FileCheck2, "Original data is preserved", "Cleaning makes a copy with a full change log. Duplicates are reported, never deleted. Emails are drafted, never sent."],
                  [UserCheck, "Uploaded data is untrusted", "Files are size- and type-checked. Text inside a dataset is data - it can never change the plan or call a tool."],
                ].map(([Icon, t, d]) => {
                  const I = Icon as typeof ShieldCheck;
                  return (
                    <li key={t as string} className="flex gap-3">
                      <I className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden />
                      <div><h3 className="text-sm font-semibold">{t as string}</h3><p className="mt-0.5 text-sm text-ink-soft">{d as string}</p></div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </Reveal>
        </section>

        {/* CTA */}
        <section className="px-4 pb-24">
          <Reveal className="relative mx-auto max-w-5xl overflow-hidden rounded-3xl">
            <img src="/img/photo-work.jpg" alt="" width={1400} height={933} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
            <div className="absolute inset-0 bg-gradient-to-r from-indigo-950/90 via-indigo-900/80 to-violet-900/70" />
            <div className="relative px-6 py-16 text-center text-white md:py-20">
              <h2 className="text-3xl font-semibold tracking-tight">See a real workflow run in under a minute</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-white/80">Upload a CSV or load the sample leads, review the plan, approve, and export.</p>
              <Link href="/workspace?demo=1" className="mt-7 inline-flex items-center gap-2 rounded-lg bg-white px-6 py-3 text-sm font-medium text-indigo-900 shadow-lg transition hover:-translate-y-0.5">Open the app <ArrowRight className="h-4 w-4" aria-hidden /></Link>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-line py-6 text-center text-xs text-ink-mute">
        OneClickOps AI · sample data is fictional · photos from <a className="underline" href="https://unsplash.com" target="_blank" rel="noreferrer noopener">Unsplash</a>
      </footer>
    </div>
  );
}
