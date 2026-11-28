"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { Typewriter } from "@/components/motion";
import { cn } from "@/lib/utils/cn";

const STEPS = [
  { t: "Read & validate dataset", tag: "read_dataset" },
  { t: "Identify duplicate records", tag: "detect_duplicates" },
  { t: "Create cleaned copy + change log", tag: "clean_data", approval: true },
  { t: "Score and rank leads", tag: "score_leads" },
  { t: "Draft follow-up emails (never sent)", tag: "draft_followups" },
  { t: "Generate summary report", tag: "generate_report" },
];

/** Self-playing illustration of the workflow (decorative; real runs happen in the app). */
export function LiveMock() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setTick(STEPS.length * 2 + 2);
    const id = setInterval(() => setTick((t) => (t >= STEPS.length * 2 + 3 ? 0 : t + 1)), 900);
    return () => clearInterval(id);
  }, []);
  // each step takes 2 ticks: running -> done
  const state = (i: number) => (tick >= i * 2 + 2 ? "done" : tick === i * 2 + 1 ? (STEPS[i].approval ? "wait" : "run") : "idle");
  const done = STEPS.filter((_, i) => state(i) === "done").length;
  const waiting = STEPS.some((_, i) => state(i) === "wait");

  return (
    <div className="relative mx-auto mt-14 max-w-3xl" aria-hidden>
      <div className="absolute -inset-8 -z-10 rounded-[2.5rem] bg-gradient-to-tr from-brand/25 via-violet-400/15 to-fuchsia-300/10 blur-3xl animate-blob" />
      <div className="card overflow-hidden text-left shadow-2xl shadow-brand/15 [transform:perspective(1400px)_rotateX(2deg)] transition-transform duration-500 hover:[transform:perspective(1400px)_rotateX(0deg)]">
        <div className="flex items-center gap-1.5 border-b border-line bg-stone-50 px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" /><span className="h-2.5 w-2.5 rounded-full bg-green-400/80" />
          <span className="ml-3 text-xs text-ink-mute">Task workspace</span>
        </div>
        <div className="grid md:grid-cols-5">
          <div className="space-y-3 border-b border-line p-4 md:col-span-2 md:border-b-0 md:border-r">
            <div className="text-xs font-medium text-ink-mute">Request</div>
            <div className="min-h-[5.5rem] rounded-lg border border-line bg-surface p-3 text-xs leading-relaxed text-ink-soft">
              <Typewriter text="Analyze these leads, remove duplicates, score each lead and draft emails for the top 10 prospects." />
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[["152", "rows"], ["12", "dup groups"], ["74", "quality"]].map(([v, l]) => (
                <div key={l} className="rounded-lg bg-stone-50 py-2"><div className="text-sm font-semibold">{v}</div><div className="text-[10px] text-ink-mute">{l}</div></div>
              ))}
            </div>
          </div>
          <div className="p-4 md:col-span-3">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-xs font-medium text-ink-mute">Execution plan</div>
              <span className={cn("rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors", done === STEPS.length ? "bg-green-50 text-ok" : waiting ? "bg-amber-50 text-warn" : "bg-brand-tint text-brand-dark")}>
                {done === STEPS.length ? "Completed" : waiting ? "Awaiting approval" : "Executing"}
              </span>
            </div>
            <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-brand transition-all duration-700" style={{ width: `${(done / STEPS.length) * 100}%` }} /></div>
            <ul className="space-y-1.5">
              {STEPS.map((r, i) => {
                const s = state(i);
                return (
                  <li key={r.tag} className={cn("flex items-center gap-2.5 rounded-lg border px-3 py-2 transition-all duration-500", s === "idle" ? "border-line opacity-60" : "border-line bg-surface", s === "run" && "border-brand/50 shadow-sm shadow-brand/10")}>
                    {s === "done" ? <CheckCircle2 className="h-4 w-4 text-ok" /> : s === "wait" ? <ShieldCheck className="h-4 w-4 text-warn" /> : s === "run" ? <Loader2 className="h-4 w-4 animate-spin text-brand" /> : <span className="h-4 w-4 rounded-full border-2 border-line" />}
                    <span className="flex-1 truncate text-xs">{r.t}</span>
                    <code className="hidden rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] text-ink-mute sm:block">{r.tag}</code>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
