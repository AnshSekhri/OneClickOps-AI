"use client";

import Link from "next/link";
import { Trash2 } from "lucide-react";
import { useApp } from "@/lib/store";
import { Badge, EmptyState, PageHeader, Table, WorkflowStatusBadge } from "@/components/ui";
import { formatDuration } from "@/lib/metrics";

export default function Workflows() {
  const { workflows, removeWorkflow, ready } = useApp();
  return (
    <div>
      <PageHeader title="Workflow history" description="Every workflow you have planned or run, with its execution record." actions={<Link href="/workspace" className="btn-primary">New task</Link>} />
      {!ready ? null : !workflows.length ? (
        <EmptyState title="No workflows yet" body="Plans you create in the task workspace are recorded here." action={<Link className="btn-primary" href="/workspace?demo=1">Try the demo workflow</Link>} />
      ) : (
        <Table>
          <thead>
            <tr><th className="th">Task</th><th className="th">Created</th><th className="th">Status</th><th className="th">Steps</th><th className="th">Duration</th><th className="th">Result</th><th className="th"><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody className="divide-y divide-line bg-surface">
            {workflows.map((w) => (
              <tr key={w.id} className="hover:bg-stone-50">
                <td className="td max-w-xs"><Link className="font-medium hover:underline" href={`/workflows/${w.id}`}>{w.title}</Link>{w.isDemo && <> <Badge tone="warn">Demo</Badge></>}</td>
                <td className="td whitespace-nowrap text-ink-soft">{new Date(w.createdAt).toLocaleString()}</td>
                <td className="td"><WorkflowStatusBadge status={w.status} /></td>
                <td className="td tabular-nums">{w.steps.filter((s) => s.status === "completed").length}/{w.steps.length}</td>
                <td className="td tabular-nums text-ink-soft">{formatDuration(w.durationMs)}</td>
                <td className="td max-w-xs text-ink-soft">{w.resultSummary ?? "Not run yet"}</td>
                <td className="td"><button className="btn-ghost p-1.5" aria-label={`Delete workflow ${w.title}`} onClick={() => confirm("Delete this workflow record?") && removeWorkflow(w.id)}><Trash2 className="h-4 w-4" aria-hidden /></button></td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
