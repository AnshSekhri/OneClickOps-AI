import type { Workflow } from "@/lib/workflows/types";

/**
 * Assumed minutes of manual work replaced by each tool. These are ESTIMATES, editable in Settings,
 * and are never presented as measured values.
 */
export const DEFAULT_MINUTES: Record<string, number> = {
  read_dataset: 5,
  detect_duplicates: 25,
  clean_data: 30,
  score_leads: 30,
  draft_followups: 20,
  generate_report: 25,
  export_results: 3,
};

export function estimateMinutesSaved(workflows: Workflow[], minutes: Record<string, number> = DEFAULT_MINUTES): number {
  return workflows.reduce(
    (sum, w) => sum + w.steps.filter((s) => s.status === "completed").reduce((a, s) => a + (minutes[s.tool] ?? 0), 0),
    0,
  );
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${Math.round(min)} min`;
  const h = min / 60;
  return `${h.toFixed(h >= 10 ? 0 : 1)} h`;
}

export function formatDuration(ms?: number): string {
  if (ms === undefined) return "-";
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}
