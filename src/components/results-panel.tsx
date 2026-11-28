"use client";

import { Fragment, useState } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Printer, Check, Copy, Download, Loader2, Sparkles } from "lucide-react";
import type { Dataset, WorkflowState } from "@/lib/types";
import { Badge, Notice, Table } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import {
  downloadFile, exportAnalysisCsv, exportCleanedCsv, exportDuplicateReport, exportEmailDraftsCsv, exportEmailDraftsMd, exportInactiveCsv, exportLeadScoresCsv, exportReportMd,
  type ExportFile,
} from "@/lib/tools/export";
import { reportFacts } from "@/lib/tools/report";
import { safeMessage } from "@/lib/utils/errors";

type Tab = "report" | "metrics" | "inactive" | "duplicates" | "cleaning" | "scores" | "pipeline" | "drafts" | "exports";

interface Props {
  state: WorkflowState;
  dataset?: Dataset;
  aiConfigured?: boolean;
  onReportChange?: (r: NonNullable<WorkflowState["report"]>) => void;
}

const catTone = { Hot: "bad", Warm: "warn", Cool: "brand", Cold: "neutral" } as const;

export function ResultsPanel({ state, dataset, aiConfigured, onReportChange }: Props) {
  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: "report", label: "Report", show: !!state.report },
    { id: "metrics", label: "Metrics", show: !!state.analysis },
    { id: "inactive", label: `Inactive${state.inactive ? ` (${state.inactive.inactive.length})` : ""}`, show: !!state.inactive },
    { id: "duplicates", label: `Duplicates${state.duplicates ? ` (${state.duplicates.groups.length})` : ""}`, show: !!state.duplicates },
    { id: "cleaning", label: `Cleaning${state.cleaned ? ` (${state.cleaned.changes.length})` : ""}`, show: !!state.cleaned },
    { id: "scores", label: "Lead scores", show: !!state.scores },
    { id: "pipeline", label: "Pipeline", show: !!state.scores },
    { id: "drafts", label: `Email drafts${state.drafts ? ` (${state.drafts.length})` : ""}`, show: !!state.drafts },
    { id: "exports", label: "Export", show: Object.values({ ...state, dataset: undefined }).some(Boolean) },
  ];
  const visible = tabs.filter((t) => t.show);
  const [tab, setTab] = useState<Tab>(visible[0]?.id ?? "report");
  const active = visible.find((t) => t.id === tab) ? tab : visible[0]?.id;
  if (!visible.length) return null;

  return (
    <section aria-label="Results" className="card animate-fadein">
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line px-3 pt-2">
        {visible.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={active === t.id}
            onClick={() => setTab(t.id)}
            className={cn("whitespace-nowrap rounded-t-md border-b-2 px-3 py-2 text-sm", active === t.id ? "border-brand font-medium text-brand-dark" : "border-transparent text-ink-soft hover:text-ink")}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="p-4 md:p-5">
        {active === "report" && state.report && <ReportView state={state} aiConfigured={aiConfigured} onReportChange={onReportChange} />}
        {active === "metrics" && state.analysis && <Metrics state={state} />}
        {active === "inactive" && state.inactive && <Inactive state={state} />}
        {active === "duplicates" && state.duplicates && dataset && <Duplicates state={state} dataset={dataset} />}
        {active === "cleaning" && state.cleaned && <Cleaning state={state} />}
        {active === "scores" && state.scores && <Scores state={state} />}
        {active === "pipeline" && state.scores && <Pipeline state={state} />}
        {active === "drafts" && state.drafts && <Drafts state={state} />}
        {active === "exports" && <Exports state={state} dataset={dataset} />}
      </div>
    </section>
  );
}

function ReportView({ state, aiConfigured, onReportChange }: { state: WorkflowState; aiConfigured?: boolean; onReportChange?: Props["onReportChange"] }) {
  const r = state.report!;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  async function aiSummary() {
    setBusy(true);
    setErr(undefined);
    try {
      const res = await fetch("/api/narrate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ facts: reportFacts(r) }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Failed");
      onReportChange?.({ ...r, aiSummary: { text: j.text, model: j.model } });
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : safeMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-start justify-between gap-3 print:hidden">
          <h3 className="text-base font-semibold">{r.title}</h3>
          <button className="btn-secondary" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden /> Print / save as PDF</button>
        </div>
        <h3 className="hidden text-lg font-semibold print:block">{r.title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">{r.executiveSummary}</p>
        {r.aiSummary ? (
          <div className="mt-3 rounded-lg border border-indigo-100 bg-brand-tint/50 p-3 text-sm">
            <Badge tone="brand"><Sparkles className="h-3 w-3" aria-hidden /> AI-generated · {r.aiSummary.model}</Badge>
            <p className="mt-2 leading-relaxed">{r.aiSummary.text}</p>
          </div>
        ) : aiConfigured && onReportChange ? (
          <button className="btn-secondary mt-3" onClick={aiSummary} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />} Add AI narrative
          </button>
        ) : null}
        {err && <div className="mt-2"><Notice tone="error">{err}</Notice></div>}
      </div>

      {aiConfigured && <AskReport facts={reportFacts(r)} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {r.metrics.map((m) => (
          <div key={m.label} className="rounded-lg border border-line p-3">
            <div className="text-xs text-ink-mute">{m.label}</div>
            <div className="mt-0.5 text-lg font-semibold tabular-nums">{m.value}</div>
          </div>
        ))}
      </div>

      {r.insights.length > 0 && (
        <div>
          <h4 className="mb-2 text-sm font-semibold">Key insights</h4>
          <div className="space-y-3">
            {r.insights.map((i, k) => (
              <div key={k} className="rounded-lg border border-line p-3 text-sm">
                <p><span className="font-medium">What we found: </span>{i.found}</p>
                <p className="mt-1 text-ink-soft"><span className="font-medium text-ink">Why it matters: </span>{i.why}</p>
                <p className="mt-1 text-ink-soft"><span className="font-medium text-ink">Recommended next action: </span>{i.action}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <List title="Observations" items={r.observations} />
        <List title={`Data quality · ${r.dataQuality.score}/100`} items={r.dataQuality.issues} empty="No major issues found." />
        <List title="Recommended actions" items={r.recommendedActions} />
        <List title="Limitations" items={r.limitations} />
      </div>
    </div>
  );
}

function Metrics({ state }: { state: WorkflowState }) {
  const a = state.analysis!;
  const money = (n: number) => `${n < 0 ? "-" : ""}${a.currency}${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
  return (
    <div className="space-y-6">
      {a.measure ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[["Net " + a.measure.toLowerCase(), money(a.total)], ["Records", String(a.count)], ["Average", money(a.average)], ["Median", money(a.median)]].map(([l, v]) => (
            <div key={l} className="rounded-lg border border-line p-3"><div className="text-xs text-ink-mute">{l}</div><div className="mt-0.5 text-lg font-semibold tabular-nums">{v}</div></div>
          ))}
        </div>
      ) : <Notice tone="warn">No amount column was found, so these are record counts. Map an amount column in the Data workspace for revenue figures.</Notice>}
      {a.excluded && <Notice>{a.excluded.count} refunded/cancelled/failed record(s) worth {money(a.excluded.value)} are kept out of the totals.</Notice>}
      {a.trend.length > 1 && (
        <figure className="rounded-lg border border-line p-3" aria-label="Monthly trend">
          <figcaption className="mb-1 text-xs font-medium text-ink-mute">Monthly trend (net)</figcaption>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={a.trend} margin={{ left: 0, right: 8 }}>
                <XAxis dataKey="period" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={48} tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
                <Tooltip cursor={{ fill: "rgba(120,113,108,.12)" }} formatter={(v) => money(Number(v))} />
                <Bar dataKey="value" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </figure>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {a.breakdowns.map((b) => (
          <div key={b.dimension} className="rounded-lg border border-line p-3">
            <h4 className="mb-2 text-sm font-semibold">By {b.dimension.toLowerCase()}</h4>
            <ul className="space-y-1.5">
              {b.rows.map((r) => (
                <li key={r.key} className="text-xs">
                  <div className="flex justify-between gap-2"><span className="truncate">{r.key}</span><span className="tabular-nums text-ink-soft">{a.measure && !/count/.test(b.dimension) ? money(r.value) : r.count} · {Math.round(r.share * 100)}%</span></div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-stone-100"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.max(2, r.share * 100)}%` }} /></div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {a.outliers.length > 0 && <Notice tone="warn">Unusually large values to verify: {a.outliers.map((o) => `row ${o.row + 2} (${money(o.value)})`).join(", ")}.</Notice>}
    </div>
  );
}

function Inactive({ state }: { state: WorkflowState }) {
  const r = state.inactive!;
  if (!r.inactive.length) return <p className="text-sm text-ink-soft">No customers have been inactive for {r.thresholdDays}+ days (as of {r.asOf}).</p>;
  return (
    <div className="space-y-3">
      <Notice>Inactive means no activity for {r.thresholdDays}+ days as of {r.asOf}, using the &quot;{r.dateColumn}&quot; column. Ranked by past value, then by time inactive.</Notice>
      <Table>
        <thead><tr><th className="th">Customer</th><th className="th">Email</th><th className="th">Last activity</th><th className="th">Days inactive</th><th className="th">Past value</th></tr></thead>
        <tbody className="divide-y divide-line">
          {r.inactive.slice(0, 100).map((x) => (
            <tr key={x.rowIndex}>
              <td className="td"><div className="font-medium">{x.name || x.company || "(unnamed)"}</div>{x.name && x.company && <div className="text-xs text-ink-mute">{x.company}</div>}</td>
              <td className="td text-ink-soft">{x.email || "-"}</td>
              <td className="td tabular-nums">{x.lastActivity}</td>
              <td className="td tabular-nums">{x.daysInactive}</td>
              <td className="td tabular-nums">{x.value !== null ? x.value.toLocaleString("en-US", { maximumFractionDigits: 0 }) : "-"}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      {r.inactive.length > 100 && <p className="text-xs text-ink-mute">Showing 100 of {r.inactive.length}. Export the CSV for the full list.</p>}
    </div>
  );
}

function Pipeline({ state }: { state: WorkflowState }) {
  const cols = (["Hot", "Warm", "Cool", "Cold"] as const).map((c) => ({ c, items: state.scores!.filter((s) => s.category === c) }));
  const bar = { Hot: "bg-red-500", Warm: "bg-amber-500", Cool: "bg-indigo-500", Cold: "bg-stone-400" } as const;
  return (
    <div className="grid gap-3 md:grid-cols-4">
      {cols.map(({ c, items }) => (
        <div key={c} className="rounded-xl bg-stone-50 p-2.5">
          <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold"><span className="flex items-center gap-1.5"><span className={cn("h-2 w-2 rounded-full", bar[c])} />{c}</span><span className="tabular-nums text-ink-mute">{items.length}</span></div>
          <div className="space-y-2">
            {items.slice(0, 6).map((x) => (
              <div key={x.rowIndex} className="rounded-lg border border-line bg-surface p-2.5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                <div className="truncate text-sm font-medium">{x.name || "(no name)"}</div>
                <div className="truncate text-xs text-ink-mute">{x.company}</div>
                <div className="mt-2 flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100"><div className={cn("h-full rounded-full", bar[c])} style={{ width: `${x.score}%` }} /></div><span className="text-xs tabular-nums">{x.score}</span></div>
              </div>
            ))}
            {items.length > 6 && <p className="px-1 text-xs text-ink-mute">+{items.length - 6} more</p>}
            {!items.length && <p className="px-1 py-3 text-xs text-ink-mute">None</p>}
          </div>
        </div>
      ))}
    </div>
  );
}

function AskReport({ facts }: { facts: string }) {
  const [q, setQ] = useState("");
  const [a, setA] = useState<{ text: string; model: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const SUGGEST = ["What should I do first?", "Which data problems matter most?", "How reliable are these results?"];
  async function ask(question: string) {
    if (question.trim().length < 3) return;
    setBusy(true);
    setErr(undefined);
    setA(null);
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, facts }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Failed");
      setA(j);
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : safeMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-lg border border-indigo-100 bg-brand-tint/40 p-3">
      <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Sparkles className="h-4 w-4 text-brand" aria-hidden /> Ask about this report</div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void ask(q); }}>
        <input className="input" placeholder="e.g. Which leads should I contact first?" value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} aria-label="Question about the report" />
        <button className="btn-primary" disabled={busy || q.trim().length < 3}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Ask"}</button>
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">{SUGGEST.map((s) => <button key={s} className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink-soft hover:border-brand" onClick={() => { setQ(s); void ask(s); }}>{s}</button>)}</div>
      {err && <div className="mt-2"><Notice tone="error">{err}</Notice></div>}
      {a && <div className="mt-3 animate-fadein rounded-lg bg-surface p-3 text-sm leading-relaxed"><Badge tone="brand"><Sparkles className="h-3 w-3" aria-hidden /> AI-generated · {a.model}</Badge><p className="mt-2">{a.text}</p><p className="mt-1 text-[11px] text-ink-mute">Answers use only aggregate report figures, never raw rows.</p></div>}
    </div>
  );
}

function List({ title, items, empty = "None." }: { title: string; items: string[]; empty?: string }) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold">{title}</h4>
      <ul className="space-y-1.5 text-sm text-ink-soft">
        {items.length ? items.map((x, i) => <li key={i} className="flex gap-2"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-mute" />{x}</li>) : <li>{empty}</li>}
      </ul>
    </div>
  );
}

function Duplicates({ state, dataset }: { state: WorkflowState; dataset: Dataset }) {
  const d = state.duplicates!;
  if (!d.groups.length) return <p className="text-sm text-ink-soft">No duplicates were found with the configured rules.</p>;
  const cols = [dataset.columnMap.name ?? dataset.columnMap.firstName, dataset.columnMap.email, dataset.columnMap.phone, dataset.columnMap.company].filter(Boolean) as string[];
  return (
    <div className="space-y-4">
      <Notice>Nothing has been deleted. Review each group; the recommendation is the most complete record.</Notice>
      {d.groups.map((g) => (
        <div key={g.id} className="rounded-lg border border-line">
          <div className="border-b border-line bg-stone-50 px-3 py-2 text-xs text-ink-soft">
            <span className="font-medium text-ink">{g.id.replace("dup_", "Group ")}</span> · {g.reasons.join(" · ")}
          </div>
          <Table>
            <thead><tr><th className="th">Row</th>{cols.map((c) => <th key={c} className="th">{c}</th>)}<th className="th">Recommendation</th></tr></thead>
            <tbody className="divide-y divide-line">
              {g.rowIndexes.map((i) => (
                <tr key={i}>
                  <td className="td tabular-nums">{i + 2}</td>
                  {cols.map((c) => <td key={c} className="td">{dataset.rows[i]?.[c] || <span className="text-ink-mute">-</span>}</td>)}
                  <td className="td">{i === g.keep ? <Badge tone="ok">Keep</Badge> : <Badge tone="warn">Review</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="px-3 py-2 text-xs text-ink-mute">{g.keepReason}</p>
        </div>
      ))}
    </div>
  );
}

function Cleaning({ state }: { state: WorkflowState }) {
  const c = state.cleaned!;
  const byRule = new Map<string, number>();
  c.changes.forEach((x) => byRule.set(x.rule, (byRule.get(x.rule) ?? 0) + 1));
  return (
    <div className="space-y-4">
      <Notice>The original dataset is unchanged. This is a change log for the cleaned copy.</Notice>
      <div className="flex flex-wrap gap-2">
        {[...byRule.entries()].sort((a, b) => b[1] - a[1]).map(([r, n]) => <Badge key={r}>{r}: {n}</Badge>)}
        {c.invalidEmails.length > 0 && <Badge tone="bad">{c.invalidEmails.length} invalid email(s)</Badge>}
      </div>
      <Table>
        <thead><tr><th className="th">Row</th><th className="th">Column</th><th className="th">Before</th><th className="th">After</th><th className="th">Rule</th></tr></thead>
        <tbody className="divide-y divide-line">
          {c.changes.slice(0, 150).map((x, i) => (
            <tr key={i}>
              <td className="td tabular-nums">{x.row + 2}</td><td className="td">{x.column}</td>
              <td className="td font-mono text-xs text-ink-soft">{JSON.stringify(x.before)}</td>
              <td className="td font-mono text-xs">{JSON.stringify(x.after)}</td>
              <td className="td text-ink-soft">{x.rule}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      {c.changes.length > 150 && <p className="text-xs text-ink-mute">Showing 150 of {c.changes.length}. Export the cleaned CSV for the full dataset.</p>}
    </div>
  );
}

function Scores({ state }: { state: WorkflowState }) {
  const [open, setOpen] = useState<number | null>(null);
  const s = state.scores!;
  const dist = (["Hot", "Warm", "Cool", "Cold"] as const).map((c) => ({ name: c, count: s.filter((x) => x.category === c).length }));
  const fill = { Hot: "#b91c1c", Warm: "#b45309", Cool: "#4f46e5", Cold: "#a8a29e" } as const;
  return (
    <div className="space-y-3">
      <figure className="rounded-lg border border-line p-3" aria-label="Lead priority distribution">
        <figcaption className="mb-1 text-xs font-medium text-ink-mute">Leads by priority category</figcaption>
        <div className="h-32">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dist} layout="vertical" margin={{ left: 8, right: 16 }}>
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis type="category" dataKey="name" width={48} tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "#f5f5f4" }} />
              <Bar dataKey="count" radius={4} label={{ position: "right", fontSize: 12 }}>
                {dist.map((d) => <Cell key={d.name} fill={fill[d.name]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </figure>
      <Table>
        <thead><tr><th className="th">#</th><th className="th">Lead</th><th className="th">Score</th><th className="th">Priority</th><th className="th">Next action</th></tr></thead>
        <tbody className="divide-y divide-line">
          {s.slice(0, 50).map((x, i) => (
            <Fragment key={x.rowIndex}>
              <tr className="cursor-pointer hover:bg-stone-50" onClick={() => setOpen(open === x.rowIndex ? null : x.rowIndex)}>
                <td className="td tabular-nums text-ink-mute">{i + 1}</td>
                <td className="td"><div className="font-medium">{x.name || "(no name)"}</div><div className="text-xs text-ink-mute">{x.company}</div></td>
                <td className="td tabular-nums font-semibold">{x.score}</td>
                <td className="td"><Badge tone={catTone[x.category]}>{x.category}</Badge></td>
                <td className="td max-w-xs text-ink-soft">{x.nextAction}</td>
              </tr>
              {open === x.rowIndex && (
                <tr key={`${x.rowIndex}-d`}>
                  <td colSpan={5} className="bg-stone-50 px-4 py-3 text-sm">
                    <p className="text-ink-soft">{x.explanation}</p>
                    <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                      {x.factors.map((f) => (
                        <li key={f.label} className="flex justify-between gap-3 text-xs"><span>{f.label} <span className="text-ink-mute">- {f.note}</span></span><span className="tabular-nums">{f.points}/{f.max}</span></li>
                      ))}
                    </ul>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </Table>
      {s.length > 50 && <p className="text-xs text-ink-mute">Showing top 50 of {s.length}. Export the CSV for all leads. Click a row for the score breakdown.</p>}
    </div>
  );
}

function Drafts({ state }: { state: WorkflowState }) {
  const [edits, setEdits] = useState<Record<number, { subject: string; body: string }>>({});
  const [copied, setCopied] = useState<number | null>(null);
  const drafts = state.drafts!;
  if (!drafts.length) return <p className="text-sm text-ink-soft">No drafts were generated (no leads with a valid email).</p>;
  return (
    <div className="space-y-4">
      <Notice>Drafts are for your review and are never sent by this application. Edit freely, then copy.</Notice>
      {drafts.map((d) => {
        const e = edits[d.rowIndex] ?? { subject: d.subject, body: d.body };
        return (
          <div key={d.rowIndex} className="rounded-lg border border-line p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <div><span className="font-medium">{d.name || d.to}</span> <span className="text-ink-mute">· {d.company} · {d.to}</span></div>
              <div className="flex items-center gap-1.5">{d.basedOn.map((b) => <Badge key={b}>{b}</Badge>)}</div>
            </div>
            <label className="sr-only" htmlFor={`s-${d.rowIndex}`}>Subject</label>
            <input id={`s-${d.rowIndex}`} className="input mb-2 font-medium" value={e.subject} onChange={(ev) => setEdits({ ...edits, [d.rowIndex]: { ...e, subject: ev.target.value } })} />
            <label className="sr-only" htmlFor={`b-${d.rowIndex}`}>Body</label>
            <textarea id={`b-${d.rowIndex}`} className="input min-h-40 font-sans leading-relaxed" value={e.body} onChange={(ev) => setEdits({ ...edits, [d.rowIndex]: { ...e, body: ev.target.value } })} />
            <button
              className="btn-secondary mt-2"
              onClick={async () => {
                await navigator.clipboard.writeText(`Subject: ${e.subject}\n\n${e.body}`);
                setCopied(d.rowIndex);
                setTimeout(() => setCopied(null), 1500);
              }}
            >
              {copied === d.rowIndex ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied === d.rowIndex ? "Copied" : "Copy"}
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function Exports({ state, dataset }: { state: WorkflowState; dataset?: Dataset }) {
  const base = dataset?.name ?? "results";
  const items: { label: string; desc: string; make: () => ExportFile }[] = [];
  if (state.cleaned) items.push({ label: "Cleaned dataset (CSV)", desc: "Cleaned copy of your data", make: () => exportCleanedCsv(state.cleaned!, base) });
  if (state.scores) items.push({ label: "Lead scoring (CSV)", desc: "Ranked leads with explanations", make: () => exportLeadScoresCsv(state.scores!, base) });
  if (state.duplicates && dataset) items.push({ label: "Duplicate report (CSV)", desc: "Duplicate groups and recommendations", make: () => exportDuplicateReport(state.duplicates!, dataset.rows, base) });
  if (state.report) items.push({ label: "Business report (Markdown)", desc: "Summary, metrics, insights", make: () => exportReportMd(state.report!, base) });
  if (state.drafts) items.push({ label: "Email drafts (Markdown)", desc: "Drafts for review; not sent", make: () => exportEmailDraftsMd(state.drafts!, base) });
  if (state.drafts) items.push({ label: "Email drafts (CSV for mail merge)", desc: "Import into Gmail / Outlook mail merge", make: () => exportEmailDraftsCsv(state.drafts!, base) });
  if (state.analysis) items.push({ label: "Metrics & breakdowns (CSV)", desc: "Totals by region, product, month", make: () => exportAnalysisCsv(state.analysis!, base) });
  if (state.inactive) items.push({ label: "Inactive customers (CSV)", desc: "Win-back list with past value", make: () => exportInactiveCsv(state.inactive!, base) });
  if (!items.length) return <p className="text-sm text-ink-soft">Nothing to export yet.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((it) => (
        <button key={it.label} className="card flex items-center justify-between gap-3 p-3 text-left hover:bg-stone-50" onClick={() => downloadFile(it.make())}>
          <span><span className="block text-sm font-medium">{it.label}</span><span className="text-xs text-ink-mute">{it.desc}</span></span>
          <Download className="h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
        </button>
      ))}
    </div>
  );
}
