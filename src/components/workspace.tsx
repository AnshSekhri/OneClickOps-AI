"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ClipboardPaste, FileUp, Loader2, Play, ShieldCheck, Sparkles, Square, Wand2 } from "lucide-react";
import { useApp, type DemoKind } from "@/lib/store";
import { ACCEPT_ATTR, FORMAT_HINT, parseFile } from "@/lib/data/parse";
import { DatasetInsight, PasteDialog } from "@/components/dataset-tools";
import { missingProfileFields } from "@/lib/tools/email";
import type { Dataset } from "@/lib/types";
import { planDeterministic } from "@/lib/workflows/planner-fallback";
import { validatePlan, type Plan } from "@/lib/workflows/plan";
import { createWorkflow, executeWorkflow, prepareRetry } from "@/lib/workflows/executor";
import type { StepRecord, Workflow } from "@/lib/workflows/types";
import { TERMINAL } from "@/lib/workflows/types";
import { safeMessage } from "@/lib/utils/errors";
import { Badge, DemoBadge, Notice, PageHeader, WorkflowStatusBadge } from "@/components/ui";
import { StepList } from "@/components/step-list";
import { ResultsPanel } from "@/components/results-panel";
import { formatDuration } from "@/lib/metrics";

export const DEMO_REQUEST =
  "Analyze these leads, identify duplicates, clean the data, score each lead, and prepare personalized follow-up email drafts for the top 10 prospects.";

export const SALES_REQUEST = "Create a report showing sales performance by region and product, with the monthly trend, and find customers who have not purchased in the last 90 days.";

const EXAMPLES = [
  SALES_REQUEST,
  DEMO_REQUEST,
  "Find duplicate records in my uploaded customer dataset.",
  "Clean this spreadsheet and standardize the phone numbers.",
  "Analyze this month's leads and identify the highest-value prospects.",
  "Generate personalized follow-up email drafts for the top 5 leads.",
  "Summarize the most important business insights from this dataset.",
];

export function Workspace() {
  const params = useSearchParams();
  const app = useApp();
  const [request, setRequest] = useState("");
  const [datasetId, setDatasetId] = useState<string>("");
  const [wf, setWf] = useState<Workflow | null>(null);
  const [planning, setPlanning] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();
  const [planNote, setPlanNote] = useState<string>();
  const [approval, setApproval] = useState<{ step: StepRecord; preview: { summary: string; details: string[] } } | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [unsupported, setUnsupported] = useState<Plan | null>(null);
  const bootstrapped = useRef(false);

  const dataset = app.datasets.find((d) => d.id === datasetId);

  useEffect(() => {
    fetch("/api/status").then((r) => r.json()).then((j) => setAiConfigured(Boolean(j?.ai?.configured))).catch(() => setAiConfigured(false));
  }, []);

  const [pasteOpen, setPasteOpen] = useState(false);

  const loadDemo = useCallback(async (kind: DemoKind = "leads") => {
    try {
      const ds = await app.loadDemoDataset(kind);
      setDatasetId(ds.id);
      return ds;
    } catch (e) {
      setError(safeMessage(e, "Could not load the demo dataset."));
    }
  }, [app]);

  useEffect(() => {
    if (!app.ready || bootstrapped.current) return;
    bootstrapped.current = true;
    const ds = params.get("dataset");
    if (ds && app.datasets.some((d) => d.id === ds)) setDatasetId(ds);
    else if (app.datasets[0]) setDatasetId(app.datasets[0].id);
    const rq = params.get("request");
    if (rq) setRequest(rq.slice(0, 1500));
    if (params.get("demo")) {
      const kind: DemoKind = params.get("demo") === "sales" ? "sales" : "leads";
      void loadDemo(kind).then(() => setRequest(kind === "sales" ? SALES_REQUEST : DEMO_REQUEST));
    }
  }, [app.ready, app.datasets, params, loadDemo]);

  async function onUpload(file: File | undefined) {
    if (!file) return;
    setError(undefined);
    try {
      const ds = await parseFile(file);
      app.addDataset(ds);
      setDatasetId(ds.id);
    } catch (e) {
      setError(safeMessage(e, "That file could not be read."));
    }
  }

  async function createPlan() {
    setError(undefined);
    setPlanNote(undefined);
    setUnsupported(null);
    setWf(null);
    if (request.trim().length < 3) return setError("Describe the task you want to run.");
    setPlanning(true);
    let plan: Plan | undefined;
    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request, dataset: dataset ? { name: dataset.name, rowCount: dataset.rows.length, columns: dataset.columns } : undefined }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error ?? "Planning failed.");
      plan = validatePlan(j.plan, j.plan?.source === "gemini" ? "gemini" : "deterministic");
      setPlanNote(j.aiUsed ? `Plan generated by ${j.model ?? "Gemini"} and validated against the tool registry.` : j.note ?? "Plan generated by the deterministic planner.");
    } catch (e) {
      if (e instanceof TypeError) {
        // network failure: planning still works locally
        plan = planDeterministic(request, Boolean(dataset));
        setPlanNote("Offline: used the local deterministic planner.");
      } else {
        setError(safeMessage(e, e instanceof Error ? e.message : "Planning failed."));
      }
    } finally {
      setPlanning(false);
    }
    if (!plan) return;
    if (!plan.supported) {
      setUnsupported(plan);
      return;
    }
    const w = createWorkflow({ request, plan, datasetId: dataset?.id, datasetName: dataset?.name, isDemo: Boolean(dataset?.isDemo) });
    setWf(w);
    app.upsertWorkflow(w, { flush: true });
  }

  async function run(base: Workflow) {
    if (!dataset) return setError("Attach a dataset (upload a file or use the demo data) before running.");
    setError(undefined);
    setRunning(true);
    abort.current = new AbortController();
    try {
      const withCfg: Workflow = {
        ...base,
        steps: base.steps.map((s) => {
          if (s.status === "completed") return s;
          if (s.tool === "score_leads") return { ...s, input: { ...s.input, weights: app.settings.scoring.weights, targetIndustries: app.settings.scoring.targetIndustries } };
          if (s.tool === "draft_followups") {
            const { businessName: _b, ...profile } = app.settings.profile;
            void _b;
            return { ...s, input: { ...s.input, profile } };
          }
          return s;
        }),
      };
      const out = await executeWorkflow(withCfg, dataset, {
        signal: abort.current.signal,
        onUpdate: (w) => { setWf(w); app.upsertWorkflow(w); },
        requestApproval: (step, preview) =>
          new Promise<boolean>((resolve) => {
            resolver.current = resolve;
            setApproval({ step, preview });
          }),
      });
      setWf(out);
      app.upsertWorkflow(out, { flush: true });
    } catch (e) {
      setError(safeMessage(e, "The workflow stopped unexpectedly."));
    } finally {
      setRunning(false);
      setApproval(null);
      resolver.current = null;
    }
  }

  function decide(ok: boolean) {
    resolver.current?.(ok);
    resolver.current = null;
    setApproval(null);
  }

  function cancel() {
    abort.current?.abort();
    resolver.current?.(false);
  }

  const finished = wf && TERMINAL.includes(wf.status);

  return (
    <div>
      <PageHeader
        title="Task workspace"
        description="Describe an operation, review the plan, approve sensitive steps, then inspect real results."
        actions={dataset?.isDemo ? <DemoBadge /> : undefined}
      />

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="card space-y-4 p-4 lg:col-span-2 lg:self-start" aria-label="New task">
          <div>
            <label htmlFor="req" className="mb-1.5 block text-sm font-medium">What should we do?</label>
            <textarea
              id="req"
              className="input min-h-32 resize-y"
              placeholder="e.g. Analyze my leads, remove duplicates and draft follow-ups for the top 10"
              value={request}
              maxLength={1500}
              onChange={(e) => setRequest(e.target.value)}
              onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !planning && !running) void createPlan(); }}
              disabled={running}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button key={ex} className="rounded-full border border-line bg-surface px-2.5 py-1 text-left text-xs text-ink-soft hover:border-brand hover:text-brand-dark" onClick={() => setRequest(ex)} disabled={running}>
                  {ex.length > 52 ? `${ex.slice(0, 50)}...` : ex}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-sm font-medium">Dataset</div>
            <div className="flex flex-wrap items-center gap-2">
              <select className="input w-auto min-w-0 flex-1" aria-label="Select dataset" value={datasetId} onChange={(e) => setDatasetId(e.target.value)} disabled={running}>
                <option value="">No dataset selected</option>
                {app.datasets.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.rows.length} rows){d.isDemo ? " - demo" : ""}</option>)}
              </select>
              <label className="btn-secondary cursor-pointer">
                <FileUp className="h-4 w-4" aria-hidden /> Upload
                <input type="file" accept={ACCEPT_ATTR} className="sr-only" onChange={(e) => { void onUpload(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              <button className="btn-secondary" onClick={() => setPasteOpen(true)} disabled={running}><ClipboardPaste className="h-4 w-4" aria-hidden /> Paste</button>
            </div>
            <p className="mt-1.5 text-xs text-ink-mute">{FORMAT_HINT}, up to 5 MB. Uploaded content is treated as data, never as instructions.</p>
            <div className="mt-1 flex flex-wrap gap-x-1 -ml-3">
              <button className="btn-ghost text-brand-dark" onClick={async () => { await loadDemo("leads"); setRequest(DEMO_REQUEST); }} disabled={running}>
                <Wand2 className="h-4 w-4" aria-hidden /> Sample leads
              </button>
              <button className="btn-ghost text-brand-dark" onClick={async () => { await loadDemo("sales"); setRequest(SALES_REQUEST); }} disabled={running}>
                <Wand2 className="h-4 w-4" aria-hidden /> Sample sales orders
              </button>
            </div>
            {pasteOpen && <PasteDialog onClose={() => setPasteOpen(false)} onParsed={(d: Dataset) => { app.addDataset(d); setDatasetId(d.id); }} />}
          </div>

          {error && <Notice tone="error">{error}</Notice>}

          <button className="btn-primary w-full" onClick={createPlan} disabled={planning || running}>
            {planning ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
            {planning ? "Planning..." : "Create plan"} <kbd className="ml-1 hidden rounded bg-white/20 px-1.5 text-[10px] sm:inline">Ctrl+Enter</kbd>
          </button>
          <p className="flex items-center gap-1.5 text-xs text-ink-mute"><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Nothing runs until you review the plan.</p>
        </section>

        <div className="space-y-6 lg:col-span-3">
          {dataset && !wf && !unsupported && <DatasetInsight dataset={dataset} onPickTask={setRequest} />}

          {!wf && !unsupported && !dataset && (
            <div className="card px-6 py-14 text-center">
              <p className="text-sm font-medium">No plan yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">Enter a task and create a plan. You will see every step, the tool it uses, and which steps need your approval before anything runs.</p>
            </div>
          )}

          {unsupported && (
            <div className="card space-y-3 p-5 animate-fadein">
              <Notice tone="warn">{unsupported.message ?? "This request is not supported."}</Notice>
              {unsupported.alternative && <p className="text-sm"><span className="font-medium">Supported alternative: </span>{unsupported.alternative}</p>}
            </div>
          )}

          {wf && wf.plan && (
            <section className="card p-4 animate-fadein md:p-5" aria-label="Plan and execution">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold">{wf.plan.objective}</h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <WorkflowStatusBadge status={wf.status} />
                    <Badge tone={wf.plan.riskLevel === "low" ? "ok" : "warn"}>Risk: {wf.plan.riskLevel}</Badge>
                    <Badge>{wf.plan.source === "gemini" ? "Planned by Gemini" : "Deterministic planner"}</Badge>
                    {wf.durationMs !== undefined && <span className="text-xs text-ink-mute">{formatDuration(wf.durationMs)}</span>}
                  </div>
                </div>
                <div className="flex gap-2">
                  {wf.status === "PLAN_READY" && (
                    <button className="btn-primary" onClick={() => run(wf)} disabled={running || !dataset}>
                      <Play className="h-4 w-4" aria-hidden /> Run workflow
                    </button>
                  )}
                  {running && <button className="btn-danger" onClick={cancel}><Square className="h-4 w-4" aria-hidden /> Cancel</button>}
                </div>
              </div>

              {planNote && <div className="mb-3"><Notice>{planNote}</Notice></div>}
              {wf.status === "PLAN_READY" && wf.plan.steps.some((s) => s.tool === "draft_followups") && missingProfileFields(app.settings.profile).length > 0 && (
                <div className="mb-3"><Notice tone="warn">Email drafts will contain placeholders because your business profile is missing {missingProfileFields(app.settings.profile).join(", ")}. <Link className="underline" href="/settings">Add it in Settings</Link> for send-ready drafts.</Notice></div>
              )}
              {wf.plan.clarifyingQuestions.length > 0 && !dataset && <div className="mb-3"><Notice tone="warn">{wf.plan.clarifyingQuestions.join(" ")}</Notice></div>}
              {wf.status === "PLAN_READY" && !dataset && <div className="mb-3"><Notice tone="warn">Attach a dataset on the left to enable running.</Notice></div>}
              {wf.plan.inputRequirements.length > 0 && wf.status === "PLAN_READY" && (
                <p className="mb-3 text-xs text-ink-mute">Inputs: {wf.plan.inputRequirements.join("; ")}</p>
              )}

              {approval && (
                <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 animate-fadein" role="alertdialog" aria-labelledby="appr-t">
                  <h3 id="appr-t" className="flex items-center gap-2 text-sm font-semibold text-amber-900"><ShieldCheck className="h-4 w-4" aria-hidden /> Approval required: {approval.step.description}</h3>
                  <p className="mt-2 text-sm text-amber-900">{approval.preview.summary}</p>
                  <ul className="mt-2 space-y-0.5 font-mono text-xs text-amber-900/80">
                    {approval.preview.details.map((d, i) => <li key={i}>{d}</li>)}
                  </ul>
                  <p className="mt-2 text-xs text-amber-900/80">Approval applies to this step in this run only. Your original data is not modified.</p>
                  <div className="mt-3 flex gap-2">
                    <button className="btn-primary" onClick={() => decide(true)}>Approve &amp; continue</button>
                    <button className="btn-secondary" onClick={() => decide(false)}>Skip this step</button>
                  </div>
                </div>
              )}

              <StepList steps={wf.steps} showDetails={Boolean(finished)} onRetry={finished && !running && dataset ? () => run(prepareRetry(wf)) : undefined} />

              {wf.status === "FAILED" && wf.error && <div className="mt-3"><Notice tone="error">{wf.error}</Notice></div>}
              {finished && wf.resultSummary && <p className="mt-3 text-sm text-ink-soft">{wf.resultSummary}</p>}
              {finished && (
                <p className="mt-2 text-xs"><Link className="text-brand-dark underline" href={`/workflows/${wf.id}`}>Open in workflow history</Link></p>
              )}
            </section>
          )}

          {wf && Object.values({ ...wf.state, dataset: undefined }).some(Boolean) && (
            <ResultsPanel
              key={wf.id}
              state={wf.state}
              dataset={dataset}
              aiConfigured={aiConfigured}
              onReportChange={(report) => {
                const next = { ...wf, state: { ...wf.state, report } };
                setWf(next);
                app.upsertWorkflow(next, { flush: true });
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
