import type { WorkflowState } from "@/lib/types";
import { getTool } from "@/lib/tools/registry";
import { AppError, safeMessage } from "@/lib/utils/errors";
import { uid } from "@/lib/utils/id";
import type { Plan } from "./plan";
import type { StepRecord, Workflow } from "./types";

export function createWorkflow(init: { request: string; plan: Plan; datasetId?: string; datasetName?: string; isDemo: boolean }): Workflow {
  const now = new Date().toISOString();
  return {
    id: uid("wf"),
    title: init.plan.objective.length > 70 ? `${init.plan.objective.slice(0, 67)}...` : init.plan.objective,
    request: init.request,
    status: "PLAN_READY",
    createdAt: now,
    datasetId: init.datasetId,
    datasetName: init.datasetName,
    isDemo: init.isDemo,
    plan: init.plan,
    steps: init.plan.steps.map<StepRecord>((s) => ({
      id: s.id, tool: s.tool, description: s.description, rationale: s.rationale, input: s.input,
      status: "pending", requiresApproval: s.requiresApproval,
    })),
    state: {},
    events: [{ at: now, type: "PLAN_READY", detail: `Plan created by ${init.plan.source} planner with ${init.plan.steps.length} step(s).` }],
  };
}

export interface ExecHooks {
  /** Called after any mutation so the UI can re-render / persist. Receives an immutable snapshot. */
  onUpdate: (wf: Workflow) => void;
  /** Must resolve true only on explicit user approval. */
  requestApproval: (step: StepRecord, preview: { summary: string; details: string[] }) => Promise<boolean>;
  signal?: AbortSignal;
}

const clone = <T,>(v: T): T => structuredClone(v);

/**
 * Run (or resume) a workflow sequentially.
 * - completed steps are preserved and skipped on resume (retry-safe)
 * - read-only steps run automatically; transform/external steps wait for explicit approval
 * - if a step fails, steps that depend on it are skipped; independent later steps still don't run
 *   automatically (execution is strictly sequential), so the failure is surfaced immediately
 */
export async function executeWorkflow(input: Workflow, dataset: WorkflowState["dataset"], hooks: ExecHooks): Promise<Workflow> {
  const { dataset: _omit, ...restState } = input.state;
  void _omit;
  const wf: Workflow = clone({ ...input, state: restState });
  wf.state.dataset = dataset; // dataset is shared by reference (never mutated by tools)
  const started = Date.now();
  const priorMs = input.durationMs ?? 0;

  const emit = (type: string, detail: string) => wf.events.push({ at: new Date().toISOString(), type, detail });
  const push = () => hooks.onUpdate({ ...wf, steps: wf.steps.map((s) => ({ ...s })), state: { ...wf.state }, events: [...wf.events] });

  if (!dataset) {
    wf.status = "FAILED";
    wf.error = "No dataset is attached to this workflow.";
    push();
    return wf;
  }

  wf.status = "EXECUTING";
  wf.error = undefined;
  emit("EXECUTING", "Execution started.");
  push();

  let failed = false;
  for (const step of wf.steps) {
    if (hooks.signal?.aborted) { wf.status = "CANCELLED"; emit("CANCELLED", "Cancelled by user."); break; }
    if (step.status === "completed") continue;
    if (step.status === "rejected") continue;

    const tool = getTool(step.tool);
    const missing = tool.requires.filter((k) => wf.state[k] === undefined);
    if (failed || missing.length) {
      step.status = "skipped";
      step.error = failed ? "Skipped because an earlier step failed." : `Missing prerequisite: ${missing.join(", ")}.`;
      push();
      continue;
    }

    try {
      const parsed = tool.inputSchema.safeParse(step.input);
      if (!parsed.success) throw new AppError("Step input failed validation.", "TOOL_FAILED");

      if (tool.effect !== "read") {
        // Approvals are never inherited from prior runs or tasks.
        const preview = tool.preview?.(wf.state, parsed.data) ?? {
          summary: `${tool.label} will run with permissions: ${tool.permissions.join(", ")}.`,
          details: [step.description],
        };
        step.status = "awaiting_approval";
        step.approvalPreview = preview;
        step.approval = undefined;
        wf.status = "WAITING_FOR_APPROVAL";
        emit("WAITING_FOR_APPROVAL", `${tool.label}: ${preview.summary}`);
        push();
        const ok = await hooks.requestApproval({ ...step }, preview);
        if (hooks.signal?.aborted) { step.status = "pending"; wf.status = "CANCELLED"; emit("CANCELLED", "Cancelled by user."); break; }
        if (!ok) {
          step.status = "rejected";
          step.approval = "rejected";
          step.completedAt = new Date().toISOString();
          wf.status = "EXECUTING";
          emit("APPROVAL_REJECTED", `${tool.label} was not approved and was skipped.`);
          push();
          continue;
        }
        step.approval = "approved";
        wf.status = "EXECUTING";
        emit("APPROVAL_GRANTED", `${tool.label} approved.`);
      }

      step.status = "running";
      step.startedAt = new Date().toISOString();
      step.error = undefined;
      push();
      const res = tool.run(wf.state, parsed.data);
      const checked = tool.outputSchema.safeParse(res.output);
      if (!checked.success) throw new AppError("Tool produced output that failed validation.", "TOOL_FAILED");
      wf.state = { ...wf.state, ...res.patch };
      step.output = res.output;
      step.summary = res.summary;
      step.status = "completed";
      step.completedAt = new Date().toISOString();
      emit("STEP_COMPLETED", `${tool.label}: ${res.summary}`);
    } catch (e) {
      failed = true;
      step.status = "failed";
      step.error = safeMessage(e, `${tool.label} failed unexpectedly.`);
      step.completedAt = new Date().toISOString();
      emit("STEP_FAILED", `${tool.label}: ${step.error}`);
      console.error(`[executor] step ${step.id} (${step.tool}) failed`, e instanceof Error ? e.message : e);
    }
    push();
  }

  const statuses = wf.steps.map((s) => s.status);
  if (wf.status !== "CANCELLED") {
    const done = statuses.filter((s) => s === "completed").length;
    if (statuses.every((s) => s === "completed")) wf.status = "COMPLETED";
    else if (done === 0) wf.status = "FAILED";
    else wf.status = "PARTIALLY_COMPLETED";
  }
  const done = wf.steps.filter((s) => s.status === "completed").length;
  wf.completedAt = new Date().toISOString();
  wf.durationMs = priorMs + (Date.now() - started);
  wf.resultSummary = `${done}/${wf.steps.length} steps completed.${wf.steps.some((s) => s.status === "failed") ? " A step failed - see details." : ""}${wf.steps.some((s) => s.status === "rejected") ? " Some steps were not approved." : ""}`;
  if (wf.status === "FAILED") wf.error = wf.steps.find((s) => s.status === "failed")?.error ?? "Workflow failed.";
  emit(wf.status, wf.resultSummary);
  push();
  return wf;
}

/** Reset failed/skipped steps so a resume re-runs them. Completed and rejected steps are preserved. Safe because tools are idempotent derived-copy operations. */
export function prepareRetry(wf: Workflow): Workflow {
  const next = clone(wf);
  next.steps.forEach((s) => {
    if (s.status === "failed" || s.status === "skipped") { s.status = "pending"; s.error = undefined; }
  });
  next.status = "PLAN_READY";
  return next;
}
