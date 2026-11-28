export type ErrorCode =
  | "INVALID_FILE" | "UNSUPPORTED_FORMAT" | "EMPTY_DATASET" | "MISSING_COLUMN"
  | "AI_UNAVAILABLE" | "AI_RATE_LIMIT" | "AI_TIMEOUT" | "AI_INVALID_RESPONSE"
  | "INVALID_PLAN" | "TOOL_FAILED" | "RATE_LIMITED" | "BAD_REQUEST" | "NETWORK";

/** Errors whose message is safe to show to end users. */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: ErrorCode,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** Convert any thrown value into a message that is safe to display (no stack, no secrets). */
export function safeMessage(e: unknown, fallback = "Something went wrong."): string {
  if (e instanceof AppError) return e.message;
  if (e instanceof TypeError && /fetch|network/i.test(e.message)) {
    return "Network error. Check your connection and try again.";
  }
  return fallback;
}
