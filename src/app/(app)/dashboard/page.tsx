"use client";

import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { useApp } from "@/lib/store";
import { Badge, DemoBadge, EmptyState, PageHeader, Stat, WorkflowStatusBadge } from "@/components/ui";
import { estimateMinutesSaved, formatDuration, formatMinutes } from "@/lib/metrics";
import { DEMO_REQUEST } from "@/components/workspace";
import { DashboardCharts } from "@/components/dashboard-charts";

export default function Dashboard() {
  const { workflows, ready, settings } = useApp();
  const finished = workflows.filter((w) => ["COMPLETED", "FAILED", "PARTIALLY_COMPLETED", "CANCELLED"].includes(w.status));
  const ok = finished.filter((w) => w.status === "COMPLETED").length;
  const failed = finished.filter((w) => w.status === "FAILED").length;
  const saved = estimateMinutesSaved(workflows, settings.minutes);
  const hasDemo = workflows.some((w) => w.isDemo);
  const recent = workflows.slice(0, 5);
  const events = workflows
    .flatMap((w) => w.events.map((e) => ({ ...e, wf: w })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Metrics are computed from workflows you have run in this browser. Nothing here is fabricated."
        actions={<Link href="/workspace" className="btn-primary"><Sparkles className="h-4 w-4" aria-hidden /> New task</Link>}
      />

      {hasDemo && <p className="mb-3 text-xs text-ink-mute">Includes workflows run on the built-in <DemoBadge /> sample dataset.</p>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Tasks executed" value={ready ? finished.length : "-"} />
        <Stat label="Successful" value={ready ? ok : "-"} hint="Completed all steps" />
        <Stat label="Failed" value={ready ? failed : "-"} />
        <Stat label="Time saved (estimate)" value={ready ? formatMinutes(saved) : "-"} hint={<>Based on assumed manual minutes per step. <Link href="/settings" className="underline">Edit assumptions</Link></>} />
      </div>

      <DashboardCharts workflows={workflows} />

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <section className="card p-4 lg:col-span-3" aria-label="Recent workflows">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent workflows</h2>
            <Link href="/workflows" className="text-xs text-brand-dark hover:underline">View all</Link>
          </div>
          {!recent.length ? (
            <EmptyState
              title="No workflows yet"
              body="Run the sample task on the fictional demo leads to see planning, approval, execution and exports end to end."
              action={<Link className="btn-primary" href="/workspace?demo=1">Try the demo workflow <ArrowRight className="h-4 w-4" aria-hidden /></Link>}
            />
          ) : (
            <ul className="divide-y divide-line">
              {recent.map((w) => (
                <li key={w.id}>
                  <Link href={`/workflows/${w.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-stone-50">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{w.title}</div>
                      <div className="text-xs text-ink-mute">{new Date(w.createdAt).toLocaleString()} · {w.steps.length} steps · {formatDuration(w.durationMs)}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">{w.isDemo && <Badge tone="warn">Demo</Badge>}<WorkflowStatusBadge status={w.status} /></div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-6 lg:col-span-2">
          <section className="card p-4" aria-label="Quick task">
            <h2 className="mb-2 text-sm font-semibold">Quick task creation</h2>
            <p className="mb-3 text-sm text-ink-soft">Start with a prepared request:</p>
            <div className="space-y-2">
              <Link href="/workspace?demo=1" className="block rounded-lg border border-line p-3 text-sm hover:border-brand">
                <span className="font-medium">Demo: analyze, clean, score &amp; draft</span>
                <span className="mt-0.5 block text-xs text-ink-mute">{DEMO_REQUEST.slice(0, 90)}...</span>
              </Link>
              <Link href="/workspace" className="block rounded-lg border border-line p-3 text-sm hover:border-brand">
                <span className="font-medium">Use my own file</span>
                <span className="mt-0.5 block text-xs text-ink-mute">Upload a CSV/XLSX and describe the task.</span>
              </Link>
            </div>
          </section>

          <section className="card p-4" aria-label="Recent activity">
            <h2 className="mb-3 text-sm font-semibold">Recent activity</h2>
            {!events.length ? <p className="text-sm text-ink-soft">Activity will appear here as you run workflows.</p> : (
              <ul className="space-y-2.5">
                {events.map((e, i) => (
                  <li key={i} className="text-xs">
                    <span className="text-ink-mute">{new Date(e.at).toLocaleTimeString()}</span>{" "}
                    <span className="font-medium">{e.type.replace(/_/g, " ").toLowerCase()}</span>
                    <div className="text-ink-soft">{e.detail}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
