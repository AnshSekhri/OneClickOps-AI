import { NextResponse } from "next/server";
import { getProvider } from "@/lib/ai";
import { AppError } from "@/lib/utils/errors";
import { clientKey, rateLimit } from "@/lib/utils/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Reports configuration status only - never secret values.
 * `?test=1` makes one tiny live call to the AI provider and reports latency (rate-limited).
 */
export async function GET(req: Request) {
  const ai = getProvider();
  const base = {
    ok: true,
    app: "oneclickops-ai",
    version: process.env.npm_package_version ?? "0.1.0",
    environment: process.env.NODE_ENV,
    ai: { provider: ai.name, model: ai.model, configured: ai.isConfigured() },
    database: { configured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) },
    auth: { configured: Boolean(process.env.AUTH_SECRET) },
  };

  if (new URL(req.url).searchParams.get("test") !== "1") return NextResponse.json(base);
  if (!ai.isConfigured()) return NextResponse.json({ ...base, test: { ok: false, error: "GEMINI_API_KEY is not set." } });
  if (!rateLimit(`status-test:${clientKey(req)}`, 5)) {
    return NextResponse.json({ ...base, test: { ok: false, error: "Too many tests. Wait a minute and try again." } }, { status: 429 });
  }
  const t0 = Date.now();
  try {
    await ai.generateText({ system: "Reply with the single word: ok", user: "ping", timeoutMs: 30_000 });
    return NextResponse.json({ ...base, test: { ok: true, latencyMs: Date.now() - t0 } });
  } catch (e) {
    return NextResponse.json({ ...base, test: { ok: false, error: e instanceof AppError ? e.message : "The AI provider could not be reached." } });
  }
}
