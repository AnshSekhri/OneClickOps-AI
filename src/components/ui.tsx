import type { ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { StepStatus, WorkflowStatus } from "@/lib/workflows/types";

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "ok" | "warn" | "bad" | "brand"; className?: string }) {
  const tones = {
    neutral: "bg-stone-100 text-ink-soft",
    ok: "bg-green-50 text-ok",
    warn: "bg-amber-50 text-warn",
    bad: "bg-red-50 text-bad",
    brand: "bg-brand-tint text-brand-dark",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium", tones[tone], className)}>{children}</span>;
}

export function DemoBadge() {
  return <Badge tone="warn">Demo data</Badge>;
}

const wfTone: Record<WorkflowStatus, "neutral" | "ok" | "warn" | "bad" | "brand"> = {
  DRAFT: "neutral", PLANNING: "brand", PLAN_READY: "brand", WAITING_FOR_APPROVAL: "warn", EXECUTING: "brand",
  COMPLETED: "ok", FAILED: "bad", CANCELLED: "neutral", PARTIALLY_COMPLETED: "warn",
};
export function WorkflowStatusBadge({ status }: { status: WorkflowStatus }) {
  return <Badge tone={wfTone[status]}>{status.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</Badge>;
}

const stepTone: Record<StepStatus, "neutral" | "ok" | "warn" | "bad" | "brand"> = {
  pending: "neutral", running: "brand", awaiting_approval: "warn", completed: "ok", failed: "bad", skipped: "neutral", rejected: "warn",
};
export function StepStatusBadge({ status }: { status: StepStatus }) {
  return <Badge tone={stepTone[status]}>{status.replace("_", " ")}</Badge>;
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-ink-soft">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium text-ink-mute">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-ink-mute">{hint}</div>}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/img/empty.svg" alt="" width={168} height={112} className="mb-3 dark:opacity-80" />
      <div className="text-sm font-medium">{title}</div>
      <p className="mt-1 max-w-md text-sm text-ink-soft">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "warn"; children: ReactNode }) {
  const styles = {
    info: "border-indigo-100 bg-brand-tint/60 text-indigo-900",
    error: "border-red-200 bg-red-50 text-red-900",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
  };
  const Icon = tone === "info" ? Info : AlertTriangle;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("flex gap-2 rounded-lg border px-3 py-2.5 text-sm", styles[tone])}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="min-w-full divide-y divide-line">{children}</table>
    </div>
  );
}

export function QualityGauge({ score }: { score: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const color = score >= 80 ? "#16a34a" : score >= 60 ? "#d97706" : "#dc2626";
  return (
    <div className="card flex items-center gap-4 p-4">
      <svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={`Data quality score ${score} out of 100`}>
        <circle cx="42" cy="42" r={r} fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="8" />
        <circle cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform="rotate(-90 42 42)" style={{ transition: "stroke-dashoffset 1s ease-out" }} />
        <text x="42" y="47" textAnchor="middle" fontSize="20" fontWeight="600" fill="currentColor">{score}</text>
      </svg>
      <div><div className="text-xs font-medium text-ink-mute">Data-quality score</div><div className="mt-0.5 text-xs text-ink-mute">Completeness 60 · email validity 20 · uniqueness 20</div></div>
    </div>
  );
}
