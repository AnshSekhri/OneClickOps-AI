import { NextResponse } from "next/server";
import { z } from "zod";
import { getProvider } from "@/lib/ai";
import { askSystemPrompt } from "@/lib/ai/prompts";
import { AppError } from "@/lib/utils/errors";
import { clientKey, rateLimit } from "@/lib/utils/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;

// Only aggregate facts computed by tools are accepted - never raw rows.
const Body = z.object({ question: z.string().trim().min(3).max(300), facts: z.string().min(2).max(8000) });

export async function POST(req: Request) {
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Ask a question of at least 3 characters (max 300)." }, { status: 400 });
  }
  const ai = getProvider();
  if (!ai.isConfigured()) return NextResponse.json({ error: "AI provider not configured.", code: "AI_UNAVAILABLE" }, { status: 503 });
  if (!rateLimit(`ask:${clientKey(req)}`)) return NextResponse.json({ error: "Too many requests. Try again shortly.", code: "RATE_LIMITED" }, { status: 429 });
  try {
    const text = await ai.generateText({
      system: askSystemPrompt(),
      user: `<facts_json>\n${body.facts}\n</facts_json>\n<question>\n${body.question}\n</question>`,
    });
    return NextResponse.json({ text: text.trim().slice(0, 1800), model: ai.model });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    console.error("[api/ask]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Could not answer that question." }, { status: 500 });
  }
}
