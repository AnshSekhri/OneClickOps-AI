"use client";

import { AlertCircle, CheckCircle2, Circle, Loader2, MinusCircle, ShieldAlert } from "lucide-react";
import type { StepRecord } from "@/lib/workflows/types";
import { getTool } from "@/lib/tools/registry";
import { Badge, StepStatusBadge } from "@/components/ui";

function Icon({ s }: { s: StepRecord["status"] }) {
  const c = "h-5 w-5 shrink-0";
  if (s === "completed") return <CheckCircle2 className={`${c} text-ok`} aria-hidden />;
  if (s === "running") return <Loader2 className={`${c} animate-spin text-brand`} aria-hidden />;
  if (s === "failed") return <AlertCircle className={`${c} text-bad`} aria-hidden />;
  if (s === "awaiting_approval") return <ShieldAlert className={`${c} text-warn`} aria-hidden />;
  if (s === "skipped" || s === "rejected") return <MinusCircle className={`${c} text-ink-mute`} aria-hidden />;
  return <Circle className={`${c} text-stone-300`} aria-hidden />;
}

const effectLabel = { read: "Read-only", transform: "Data transform", external: "External action" } as const;

export function StepList({ steps, showDetails = false, onRetry }: { steps: StepRecord[]; showDetails?: boolean; onRetry?: () => void }) {
  const done = steps.filter((s) => s.status === "completed").length;
  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={steps.length} aria-label="Workflow progress">
          <div className="h-full rounded-full bg-brand transition-all duration-500" style={{ width: `${steps.length ? (done / steps.length) * 100 : 0}%` }} />
        </div>
        <span className="text-xs tabular-nums text-ink-mute">{done}/{steps.length}</span>
      </div>
      <ol className="space-y-2">
        {steps.map((s, i) => {
          let effect: keyof typeof effectLabel = "read";
          try { effect = getTool(s.tool).effect; } catch { /* unknown tool */ }
          return (
            <li key={s.id} className="rounded-lg border border-line bg-surface p-3">
              <div className="flex items-start gap-3">
                <Icon s={s.status} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{i + 1}. {s.description}</span>
                    <StepStatusBadge status={s.status} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-mute">
                    <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono">{s.tool}</code>
                    <Badge tone={effect === "read" ? "neutral" : "warn"}>{effectLabel[effect]}</Badge>
                    {s.requiresApproval && <Badge tone="warn">Needs approval</Badge>}
                    {s.approval && <Badge tone={s.approval === "approved" ? "ok" : "bad"}>{s.approval}</Badge>}
                  </div>
                  {s.rationale && <p className="mt-1.5 text-xs text-ink-soft">Why: {s.rationale}</p>}
                  {s.summary && <p className="mt-1.5 text-sm text-ink-soft">{s.summary}</p>}
                  {s.error && <p className="mt-1.5 text-sm text-bad" role="alert">{s.error}</p>}
                  {showDetails && (s.startedAt || s.completedAt) && (
                    <dl className="mt-2 grid grid-cols-2 gap-x-4 text-xs text-ink-mute sm:grid-cols-3">
                      <div><dt className="inline">Started: </dt><dd className="inline">{s.startedAt ? new Date(s.startedAt).toLocaleTimeString() : "-"}</dd></div>
                      <div><dt className="inline">Completed: </dt><dd className="inline">{s.completedAt ? new Date(s.completedAt).toLocaleTimeString() : "-"}</dd></div>
                      <div><dt className="inline">Input: </dt><dd className="inline font-mono">{JSON.stringify(s.input)}</dd></div>
                      {s.output && <div className="col-span-full"><dt className="inline">Output: </dt><dd className="inline font-mono">{JSON.stringify(s.output)}</dd></div>}
                    </dl>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {onRetry && steps.some((s) => s.status === "failed" || s.status === "skipped") && (
        <button className="btn-secondary mt-3" onClick={onRetry}>Retry failed steps</button>
      )}
    </div>
  );
}
