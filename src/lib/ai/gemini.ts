import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { AppError } from "@/lib/utils/errors";
import type { AiProvider } from "./provider";

const DEFAULT_MODEL = "gemini-3.1-flash-lite";

function mapError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  const status = (e as { status?: number })?.status;
  console.error("[gemini] request failed:", status ?? "", msg.slice(0, 300));
  if (status === 429 || /429|RESOURCE_EXHAUSTED|quota|rate/i.test(msg)) {
    return new AppError("The AI provider is rate-limiting requests. Please wait a moment and try again.", "AI_RATE_LIMIT", 429);
  }
  if (status === 401 || status === 403 || /API key|PERMISSION_DENIED|UNAUTHENTICATED/i.test(msg)) {
    return new AppError("The AI provider rejected the configured credentials. Check GEMINI_API_KEY.", "AI_UNAVAILABLE", 503);
  }
  if (/timeout|timed out|abort/i.test(msg)) {
    return new AppError("The AI provider took too long to respond.", "AI_TIMEOUT", 504);
  }
  return new AppError("The AI provider is currently unavailable.", "AI_UNAVAILABLE", 503);
}

function jsonSchemaFor(schema: z.ZodTypeAny): Record<string, unknown> {
  const js = { ...(z.toJSONSchema(schema) as Record<string, unknown>) };
  delete js.$schema;
  return js;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, rej) => {
    t = setTimeout(() => rej(new AppError("The AI provider took too long to respond.", "AI_TIMEOUT", 504)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(t));
}

export class GeminiProvider implements AiProvider {
  readonly name = "Google Gemini";
  readonly model: string;
  private client?: GoogleGenAI;

  constructor(private apiKey = process.env.GEMINI_API_KEY, model = process.env.GEMINI_MODEL || DEFAULT_MODEL) {
    this.model = model;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim());
  }

  private get ai(): GoogleGenAI {
    if (!this.isConfigured()) throw new AppError("AI provider is not configured.", "AI_UNAVAILABLE", 503);
    return (this.client ??= new GoogleGenAI({ apiKey: this.apiKey! }));
  }

  async generateStructured<T extends z.ZodTypeAny>(args: { system: string; user: string; schema: T; timeoutMs?: number }): Promise<z.infer<T>> {
    let text: string | undefined;
    try {
      const res = await withTimeout(
        this.ai.models.generateContent({
          model: this.model,
          contents: args.user,
          config: {
            systemInstruction: args.system,
            responseMimeType: "application/json",
            responseJsonSchema: jsonSchemaFor(args.schema),
            temperature: 0.2,
          },
        }),
        args.timeoutMs ?? 40_000,
      );
      text = res.text;
    } catch (e) {
      throw mapError(e);
    }
    if (!text) throw new AppError("The AI returned an empty response.", "AI_INVALID_RESPONSE", 502);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new AppError("The AI returned a response that was not valid JSON.", "AI_INVALID_RESPONSE", 502);
    }
    const parsed = args.schema.safeParse(json);
    if (!parsed.success) throw new AppError("The AI response did not match the expected structure.", "AI_INVALID_RESPONSE", 502);
    return parsed.data;
  }

  async generateText(args: { system: string; user: string; timeoutMs?: number }): Promise<string> {
    try {
      const res = await withTimeout(
        this.ai.models.generateContent({
          model: this.model,
          contents: args.user,
          config: { systemInstruction: args.system, temperature: 0.3 },
        }),
        args.timeoutMs ?? 40_000,
      );
      if (!res.text) throw new AppError("The AI returned an empty response.", "AI_INVALID_RESPONSE", 502);
      return res.text;
    } catch (e) {
      throw mapError(e);
    }
  }
}
