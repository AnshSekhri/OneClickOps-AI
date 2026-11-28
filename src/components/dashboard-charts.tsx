"use client";

import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Workflow } from "@/lib/workflows/types";
import { getTool } from "@/lib/tools/registry";

const COLORS: Record<string, string> = {
  COMPLETED: "#16a34a", PARTIALLY_COMPLETED: "#d97706", FAILED: "#dc2626", CANCELLED: "#a8a29e", PLAN_READY: "#6366f1",
};

function label(tool: string): string {
  try { return getTool(tool).label; } catch { return tool; }
}

export function DashboardCharts({ workflows }: { workflows: Workflow[] }) {
  const byStatus = Object.entries(
    workflows.reduce<Record<string, number>>((a, w) => ((a[w.status] = (a[w.status] ?? 0) + 1), a), {}),
  ).map(([name, value]) => ({ name, value }));

  const toolCounts = workflows
    .flatMap((w) => w.steps.filter((s) => s.status === "completed"))
    .reduce<Record<string, number>>((a, s) => ((a[s.tool] = (a[s.tool] ?? 0) + 1), a), {});
  const byTool = Object.entries(toolCounts)
    .map(([tool, count]) => ({ name: label(tool), count }))
    .sort((a, b) => b.count - a.count);

  if (!workflows.length) return null;
  return (
    <div className="mt-6 grid gap-6 md:grid-cols-2">
      <section className="card p-4" aria-label="Workflows by status">
        <h2 className="mb-2 text-sm font-semibold">Workflows by status</h2>
        <div className="flex items-center gap-4">
          <div className="h-40 w-40 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={byStatus} dataKey="value" innerRadius={40} outerRadius={68} paddingAngle={2} stroke="none">
                  {byStatus.map((d) => <Cell key={d.name} fill={COLORS[d.name] ?? "#a8a29e"} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-1.5 text-xs">
            {byStatus.map((d) => (
              <li key={d.name} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[d.name] ?? "#a8a29e" }} />
                {d.name.replace(/_/g, " ").toLowerCase()} <span className="tabular-nums text-ink-mute">{d.value}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="card p-4" aria-label="Tool usage">
        <h2 className="mb-2 text-sm font-semibold">Completed steps by tool</h2>
        {byTool.length ? (
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byTool} layout="vertical" margin={{ left: 8, right: 24 }}>
                <XAxis type="number" hide allowDecimals={false} />
                <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: "rgba(120,113,108,.12)" }} />
                <Bar dataKey="count" fill="#6366f1" radius={4} label={{ position: "right", fontSize: 11 }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-ink-soft">No completed steps yet.</p>
        )}
      </section>
    </div>
  );
}
