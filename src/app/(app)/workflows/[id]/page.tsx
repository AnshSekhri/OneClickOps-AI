"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useApp } from "@/lib/store";
import { Badge, EmptyState, Notice, PageHeader, WorkflowStatusBadge } from "@/components/ui";
import { StepList } from "@/components/step-list";
import { ResultsPanel } from "@/components/results-panel";
import { formatDuration } from "@/lib/metrics";
import { downloadFile } from "@/lib/tools/export";

export default function WorkflowDetail() {
  const { id } = useParams<{ id: string }>();
  const { workflows, datasets, ready, upsertWorkflow } = useApp();
  const wf = workflows.find((w) => w.id === id);
  if (!ready) return null;
  if (!wf) return <EmptyState title="Workflow not found" body="It may have been deleted, or it was created in a different browser." action={<Link className="btn-secondary" href="/workflows">Back to history</Link>} />;
  const dataset = datasets.find((d) => d.id === wf.datasetId);

  return (
    <div>
      <Link href="/workflows" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink"><ArrowLeft className="h-4 w-4" aria-hidden /> All workflows</Link>
      <PageHeader title={wf.title} description={wf.request} actions={<>
        <WorkflowStatusBadge status={wf.status} />
        <Link className="btn-secondary" href={`/workspace?request=${encodeURIComponent(wf.request)}${wf.datasetId ? `&dataset=${wf.datasetId}` : ""}`}>Re-run task</Link>
        <button className="btn-secondary" onClick={() => downloadFile({ filename: `workflow-${wf.id}.json`, mime: "application/json", content: JSON.stringify({ ...wf, state: { ...wf.state, dataset: undefined } }, null, 2) })}>Export JSON</button>
      </>} />
      <div className="mb-6 flex flex-wrap gap-2 text-xs text-ink-soft">
        <Badge>Created {new Date(wf.createdAt).toLocaleString()}</Badge>
        <Badge>Duration {formatDuration(wf.durationMs)}</Badge>
        {wf.datasetName && <Badge>Dataset: {wf.datasetName}</Badge>}
        {wf.isDemo && <Badge tone="warn">Demo data</Badge>}
        {wf.plan && <Badge tone={wf.plan.riskLevel === "low" ? "ok" : "warn"}>Risk: {wf.plan.riskLevel}</Badge>}
        {wf.plan && <Badge>{wf.plan.source === "gemini" ? "Planned by Gemini" : "Deterministic planner"}</Badge>}
      </div>
      {wf.error && <div className="mb-4"><Notice tone="error">{wf.error}</Notice></div>}

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="card p-4 lg:col-span-2" aria-label="Execution history">
          <h2 className="mb-3 text-sm font-semibold">Steps</h2>
          <StepList steps={wf.steps} showDetails />
          {wf.status === "PLAN_READY" && <p className="mt-3 text-xs text-ink-mute">This workflow was planned but never run. Open the task workspace to create and run a new one.</p>}
        </section>
        <section className="card p-4 lg:col-span-3" aria-label="Event log">
          <h2 className="mb-3 text-sm font-semibold">Event log</h2>
          <ol className="space-y-2">
            {wf.events.map((e, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="w-20 shrink-0 text-xs tabular-nums text-ink-mute">{new Date(e.at).toLocaleTimeString()}</span>
                <span><span className="font-medium">{e.type.replace(/_/g, " ").toLowerCase()}</span> <span className="text-ink-soft">{e.detail}</span></span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {Object.values({ ...wf.state, dataset: undefined }).some(Boolean) && (
        <div className="mt-6">
          {!dataset && <div className="mb-3"><Notice tone="warn">The source dataset is no longer stored, so duplicate rows cannot be displayed. Other results are intact.</Notice></div>}
          <ResultsPanel
            state={wf.state}
            dataset={dataset}
            onReportChange={(report) => upsertWorkflow({ ...wf, state: { ...wf.state, report } }, { flush: true })}
          />
        </div>
      )}
    </div>
  );
}
