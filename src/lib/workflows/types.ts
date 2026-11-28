import type { WorkflowState } from "@/lib/types";
import type { Plan } from "./plan";

export type WorkflowStatus =
  | "DRAFT" | "PLANNING" | "PLAN_READY" | "WAITING_FOR_APPROVAL" | "EXECUTING"
  | "COMPLETED" | "FAILED" | "CANCELLED" | "PARTIALLY_COMPLETED";

export type StepStatus = "pending" | "running" | "awaiting_approval" | "completed" | "failed" | "skipped" | "rejected";

export interface StepRecord {
  id: string;
  tool: string;
  description: string;
  rationale?: string;
  input: Record<string, unknown>;
  output?: Record<string, unknown>;
  summary?: string;
  status: StepStatus;
  requiresApproval: boolean;
  approval?: "approved" | "rejected";
  approvalPreview?: { summary: string; details: string[] };
  error?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface ActivityEvent { at: string; type: string; detail: string }

export interface Workflow {
  id: string;
  title: string;
  request: string;
  status: WorkflowStatus;
  createdAt: string;
  completedAt?: string;
  durationMs?: number;
  datasetId?: string;
  datasetName?: string;
  isDemo: boolean;
  plan?: Plan;
  steps: StepRecord[];
  /** Results of completed steps. `dataset` is stripped before persistence and restored from the dataset store. */
  state: WorkflowState;
  resultSummary?: string;
  error?: string;
  events: ActivityEvent[];
}

export const TERMINAL: WorkflowStatus[] = ["COMPLETED", "FAILED", "CANCELLED", "PARTIALLY_COMPLETED"];
