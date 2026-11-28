import { z } from "zod";
import { getTool, registry, toolNames, toolRequiresApproval } from "@/lib/tools/registry";
import { AppError } from "@/lib/utils/errors";

export const RiskLevel = z.enum(["low", "medium", "high"]);

/** Schema the AI must produce. Approval flags from the AI are ignored and recomputed from the registry. */
export const AiPlanSchema = z.object({
  supported: z.boolean(),
  /** Shown when unsupported or when clarification is needed. */
  message: z.string().max(600).optional(),
  alternative: z.string().max(400).optional(),
  clarifyingQuestions: z.array(z.string().max(200)).max(3).default([]),
  objective: z.string().min(3).max(300),
  inputRequirements: z.array(z.string().max(200)).max(6).default([]),
  expectedOutputs: z.array(z.string().max(200)).max(8).default([]),
  steps: z
    .array(
      z.object({
        tool: z.string(),
        description: z.string().min(3).max(240),
        rationale: z.string().max(300).optional(),
        input: z
          .object({
            top: z.number().int().min(1).max(50).optional(),
            threshold: z.number().min(0.5).max(1).optional(),
            title: z.string().max(120).optional(),
            days: z.number().int().min(7).max(1095).optional(),
            topN: z.number().int().min(3).max(20).optional(),
          })
          .default({}),
      }),
    )
    .max(10),
});
export type AiPlan = z.infer<typeof AiPlanSchema>;

export interface PlanStep {
  id: string;
  tool: string;
  description: string;
  rationale?: string;
  input: Record<string, unknown>;
  requiresApproval: boolean;
}

export interface Plan {
  supported: boolean;
  message?: string;
  alternative?: string;
  clarifyingQuestions: string[];
  objective: string;
  inputRequirements: string[];
  expectedOutputs: string[];
  steps: PlanStep[];
  riskLevel: z.infer<typeof RiskLevel>;
  source: "gemini" | "deterministic";
}

/**
 * Validate an untrusted plan (from AI or anywhere) and turn it into an executable one.
 * - rejects unknown tools
 * - validates each step's input against the tool's schema
 * - recomputes approval requirements and risk from the registry
 * - ensures dependency order (read_dataset first)
 */
export function validatePlan(raw: unknown, source: Plan["source"]): Plan {
  const parsed = AiPlanSchema.safeParse(raw);
  if (!parsed.success) throw new AppError("The AI returned a plan in an invalid format.", "INVALID_PLAN");
  const p = parsed.data;

  if (!p.supported) {
    return { ...p, message: p.message, steps: [], riskLevel: "low", source };
  }
  if (p.steps.length === 0) throw new AppError("The plan has no steps.", "INVALID_PLAN");

  const steps: PlanStep[] = [];
  for (const [i, s] of p.steps.entries()) {
    if (!registry.has(s.tool)) {
      throw new AppError(`The plan referenced an unregistered tool ("${s.tool.slice(0, 40)}"). Allowed tools: ${toolNames.join(", ")}.`, "INVALID_PLAN");
    }
    const tool = getTool(s.tool);
    const input = tool.inputSchema.safeParse(s.input ?? {});
    if (!input.success) throw new AppError(`Invalid input for step ${i + 1} (${s.tool}).`, "INVALID_PLAN");
    steps.push({
      id: `step_${i + 1}`,
      tool: s.tool,
      description: s.description,
      rationale: s.rationale,
      input: input.data as Record<string, unknown>,
      requiresApproval: toolRequiresApproval(s.tool),
    });
  }

  // Enforce prerequisites: scoring/drafting need data; drafts need scores earlier in the plan.
  const order = steps.map((s) => s.tool);
  if (order[0] !== "read_dataset") {
    steps.unshift({
      id: "step_0", tool: "read_dataset", description: "Read and validate the uploaded dataset", input: {}, requiresApproval: false,
    });
  }
  const di = steps.findIndex((s) => s.tool === "draft_followups");
  const feeders = steps.map((s, i) => (s.tool === "score_leads" || s.tool === "find_inactive" ? i : -1)).filter((i) => i !== -1);
  if (di !== -1 && !feeders.some((i) => i < di)) {
    throw new AppError("Email drafts require lead scoring or an inactive-customer search to run first.", "INVALID_PLAN");
  }
  steps.forEach((s, i) => (s.id = `step_${i + 1}`));

  const riskLevel: Plan["riskLevel"] = steps.some((s) => getTool(s.tool).effect === "external")
    ? "high"
    : steps.some((s) => s.requiresApproval) ? "medium" : "low";

  return { ...p, steps, riskLevel, source };
}
