import type { z } from "zod";

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  isConfigured(): boolean;
  /** Generate JSON conforming to a schema. Implementations must validate and throw AppError on failure. */
  generateStructured<T extends z.ZodTypeAny>(args: {
    system: string;
    /** Untrusted content is passed here, never in `system`. */
    user: string;
    schema: T;
    timeoutMs?: number;
  }): Promise<z.infer<T>>;
  generateText(args: { system: string; user: string; timeoutMs?: number }): Promise<string>;
}
