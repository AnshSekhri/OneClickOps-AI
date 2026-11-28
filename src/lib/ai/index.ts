import { GeminiProvider } from "./gemini";
import type { AiProvider } from "./provider";

let instance: AiProvider | undefined;

/** Provider factory. Add new providers here (e.g. based on AI_PROVIDER env var). */
export function getProvider(): AiProvider {
  return (instance ??= new GeminiProvider());
}
