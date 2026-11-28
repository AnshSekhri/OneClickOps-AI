import { NextResponse } from "next/server";
import { z } from "zod";
import { getProvider } from "@/lib/ai";
import { plannerSystemPrompt, plannerUserPrompt } from "@/lib/ai/prompts";
import { AiPlanSchema, validatePlan } from "@/lib/workflows/plan";
import { planDeterministic } from "@/lib/workflows/planner-fallback";
import { AppError } from "@/lib/utils/errors";
import { clientKey, rateLimit } from "@/lib/utils/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

const Body = z.object({
  request: z.string().trim().min(3, "Describe the task you want to run.").max(1500),
  dataset: z.object({ name: z.string().max(200), rowCount: z.number().int().min(0), columns: z.array(z.string().max(200)).max(80) }).optional(),
});

export async function POST(req: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch (e) {
    const msg = e instanceof z.ZodError ? e.issues[0]?.message : "Invalid request.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
  const hasDataset = Boolean(body.dataset);
  const ai = getProvider();
  const fallback = (note?: string) => {
    const plan = planDeterministic(body.request, hasDataset);
    return NextResponse.json({ plan, aiUsed: false, note });
  };

  if (!ai.isConfigured()) return fallback("AI provider not configured - used the deterministic planner.");
  if (!rateLimit(`plan:${clientKey(req)}`)) return fallback("Rate limit reached - used the deterministic planner.");

  try {
    const raw = await ai.generateStructured({
      system: plannerSystemPrompt(),
      user: plannerUserPrompt(body.request, body.dataset),
      schema: AiPlanSchema,
    });
    const plan = validatePlan(raw, "gemini");
    return NextResponse.json({ plan, aiUsed: true, model: ai.model });
  } catch (e) {
    const note = e instanceof AppError ? e.message : "The AI planner failed.";
    if (!(e instanceof AppError)) console.error("[api/plan]", e instanceof Error ? e.message : e);
    return fallback(`${note} Used the deterministic planner instead.`);
  }
}
