import { z } from "zod";
import type { WorkflowState } from "@/lib/types";
import { AppError } from "@/lib/utils/errors";
import { detectDuplicates } from "./dedupe";
import { DEFAULT_SCORING, scoreLeads } from "./scoring";
import { cleanDataset } from "./clean";
import { buildReport } from "./report";
import { draftFollowups, draftReengagement } from "./email";
import { analyzeMetrics, findInactive } from "./analytics";
import { profileDataset } from "@/lib/data/profile";
import { assessQuality } from "./quality";
import type { ExportKind } from "./export";

/** read = no data changes; transform = reversible derived copy; external = data leaves the app / affects outside world. */
export type ToolEffect = "read" | "transform" | "external";

export interface ToolResult {
  patch: Partial<WorkflowState>;
  /** Short, factual summary of what actually happened. */
  summary: string;
  /** Small JSON-safe output persisted on the step record. */
  output: Record<string, unknown>;
}

export interface ToolDefinition<I extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  label: string;
  description: string;
  effect: ToolEffect;
  /** Permissions the tool needs. Informational + enforced by the executor's approval rules. */
  permissions: string[];
  inputSchema: I;
  outputSchema: z.ZodTypeAny;
  /** State keys that must exist before this tool can run. */
  requires: (keyof WorkflowState)[];
  /** Describe what will change, without applying it (used by the approval gate). */
  preview?: (state: WorkflowState, input: z.infer<I>) => { summary: string; details: string[] };
  run: (state: WorkflowState, input: z.infer<I>) => ToolResult;
}

/** Preserves per-tool input typing while exposing a uniform ToolDefinition. */
function defineTool<I extends z.ZodTypeAny>(t: ToolDefinition<I>): ToolDefinition {
  return t as unknown as ToolDefinition;
}

const emptyInput = z.object({}).strict();

const readDataset = defineTool({
  name: "read_dataset",
  label: "Read dataset",
  description: "Validate the uploaded CSV/XLSX dataset, detect columns, and report row/column counts.",
  effect: "read",
  permissions: ["read:dataset"],
  inputSchema: emptyInput,
  outputSchema: z.object({ rowCount: z.number(), columnCount: z.number(), detectedRoles: z.array(z.string()) }),
  requires: ["dataset"],
  run: (state) => {
    const ds = state.dataset!;
    if (!ds.rows.length) throw new AppError("The dataset has no rows.", "EMPTY_DATASET");
    const roles = Object.keys(ds.columnMap);
    const notes: string[] = [];
    if (!ds.columnMap.email) notes.push("No email column detected - outreach tools will be limited.");
    if (!ds.columnMap.name && !ds.columnMap.firstName) notes.push("No name column detected - duplicate detection will rely on email/phone.");
    const q = assessQuality(ds);
    const profile = profileDataset(ds);
    notes.push(...profile.warnings);
    return {
      patch: { profile, validation: { ok: true, rowCount: ds.rows.length, columnCount: ds.columns.length, notes } },
      summary: `Read ${ds.rows.length} rows x ${ds.columns.length} columns and recognized it as "${profile.label}". Detected columns: ${roles.join(", ") || "none"}. Quality ${q.score}/100.`,
      output: { rowCount: ds.rows.length, columnCount: ds.columns.length, detectedRoles: roles },
    };
  },
});

const detectDuplicatesTool = defineTool({
  name: "detect_duplicates",
  label: "Detect duplicates",
  description: "Find duplicate records by exact email, exact phone, and fuzzy name matching. Reports groups and a recommended record to keep; never deletes data.",
  effect: "read",
  permissions: ["read:dataset"],
  inputSchema: z.object({
    email: z.boolean().optional(),
    phone: z.boolean().optional(),
    fuzzyName: z.boolean().optional(),
    threshold: z.number().min(0.5).max(1).optional(),
  }).strict(),
  outputSchema: z.object({ groups: z.number(), duplicateRows: z.number() }),
  requires: ["dataset"],
  run: (state, input) => {
    const ds = state.dataset!;
    const res = detectDuplicates(ds.rows, ds.columnMap, input);
    return {
      patch: { duplicates: res },
      summary: `Found ${res.groups.length} duplicate group(s) with ${res.duplicateRowCount} redundant record(s). No records were deleted.`,
      output: { groups: res.groups.length, duplicateRows: res.duplicateRowCount },
    };
  },
});

const cleanDataTool = defineTool({
  name: "clean_data",
  label: "Clean data",
  description: "Create a cleaned copy of the dataset (whitespace, capitalization, emails, phones, countries, company names) with a full change log. The original is preserved.",
  effect: "transform",
  permissions: ["read:dataset", "write:derived-copy"],
  inputSchema: emptyInput,
  outputSchema: z.object({ changes: z.number(), invalidEmails: z.number() }),
  requires: ["dataset"],
  preview: (state) => {
    const res = cleanDataset(state.dataset!);
    const byRule = new Map<string, number>();
    res.changes.forEach((c) => byRule.set(c.rule, (byRule.get(c.rule) ?? 0) + 1));
    return {
      summary: `${res.changes.length} cell(s) would change in a cleaned copy. The original dataset stays untouched.`,
      details: [
        ...[...byRule.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([r, n]) => `${r}: ${n}`),
        ...res.changes.slice(0, 5).map((c) => `Row ${c.row + 2}, ${c.column}: "${c.before}" -> "${c.after}"`),
      ],
    };
  },
  run: (state) => {
    const res = cleanDataset(state.dataset!);
    return {
      patch: { cleaned: res },
      summary: `Created a cleaned copy with ${res.changes.length} change(s); ${res.invalidEmails.length} invalid email(s) flagged. Original preserved.`,
      output: { changes: res.changes.length, invalidEmails: res.invalidEmails.length },
    };
  },
});

const analyzeTool = defineTool({
  name: "analyze_metrics",
  label: "Analyze metrics",
  description: "Compute business metrics from the data: totals and averages of the amount column, breakdowns by region/product/category/customer, monthly trend, refunds/cancellations kept separate, and unusually large values. Falls back to record counts when there is no amount column.",
  effect: "read",
  permissions: ["read:dataset"],
  inputSchema: z.object({ measureColumn: z.string().max(80).optional(), topN: z.number().int().min(3).max(20).optional() }).strict(),
  outputSchema: z.object({ measure: z.string().nullable(), records: z.number(), breakdowns: z.number(), insights: z.number() }),
  requires: ["dataset"],
  run: (state, input) => {
    const ds = state.dataset!;
    const rows = state.cleaned?.rows ?? ds.rows;
    const analysis = analyzeMetrics(rows, ds.columnMap, input);
    const m = analysis.measure ? `net ${analysis.measure}: ${analysis.currency}${Math.round(analysis.total).toLocaleString("en-US")} across ${analysis.count} records` : `${analysis.count} records (no amount column found, so counts only)`;
    return {
      patch: { analysis },
      summary: `Analyzed ${m}; ${analysis.breakdowns.length} breakdown(s), ${analysis.trend.length} month(s) of trend, ${analysis.insights.length} insight(s).`,
      output: { measure: analysis.measure, records: analysis.count, breakdowns: analysis.breakdowns.length, insights: analysis.insights.length },
    };
  },
});

const inactiveTool = defineTool({
  name: "find_inactive",
  label: "Find inactive customers",
  description: "Find customers/records with no activity for N days (default 90) using a last-activity date column, or the latest transaction date per customer. Ranked by value, then by time inactive.",
  effect: "read",
  permissions: ["read:dataset"],
  inputSchema: z.object({ days: z.number().int().min(7).max(1095).optional() }).strict(),
  outputSchema: z.object({ inactive: z.number(), tracked: z.number() }),
  requires: ["dataset"],
  run: (state, input) => {
    const ds = state.dataset!;
    const rows = state.cleaned?.rows ?? ds.rows;
    const res = findInactive(rows, ds.columnMap, { days: input.days });
    if (!res.dateColumn) throw new AppError("No date or last-activity column was found. Map one in the Data workspace to find inactive customers.", "MISSING_COLUMN");
    return {
      patch: { inactive: res },
      summary: `${res.inactive.length} of ${res.tracked} customer(s) have had no activity for ${res.thresholdDays}+ days (as of ${res.asOf}, using "${res.dateColumn}")${res.undated ? `; ${res.undated} row(s) had no readable date` : ""}.`,
      output: { inactive: res.inactive.length, tracked: res.tracked },
    };
  },
});

const scoreLeadsTool = defineTool({
  name: "score_leads",
  label: "Score leads",
  description: "Score and rank every lead with deterministic, explainable rules (size, industry, email, website, engagement, source, relevance). Weights and target industries are configurable.",
  effect: "read",
  permissions: ["read:dataset"],
  inputSchema: z.object({
    weights: z.object({
      companySize: z.number().min(0).max(100), industry: z.number().min(0).max(100), email: z.number().min(0).max(100),
      website: z.number().min(0).max(100), engagement: z.number().min(0).max(100), source: z.number().min(0).max(100),
      relevance: z.number().min(0).max(100),
    }).partial().optional(),
    targetIndustries: z.array(z.string().max(60)).max(40).optional(),
  }).strict(),
  outputSchema: z.object({ scored: z.number(), hot: z.number() }),
  requires: ["dataset"],
  run: (state, input) => {
    const ds = state.dataset!;
    const rows = state.cleaned?.rows ?? ds.rows;
    const cfg = {
      ...DEFAULT_SCORING,
      weights: { ...DEFAULT_SCORING.weights, ...(input.weights ?? {}) },
      targetIndustries: input.targetIndustries?.length ? input.targetIndustries.map((s: string) => s.toLowerCase()) : DEFAULT_SCORING.targetIndustries,
    };
    const scores = scoreLeads(rows, ds.columnMap, cfg);
    const hot = scores.filter((s) => s.category === "Hot").length;
    return {
      patch: { scores },
      summary: `Scored ${scores.length} lead(s) using ${state.cleaned ? "the cleaned copy" : "the original data"}: ${hot} Hot, top score ${scores[0]?.score ?? 0}.`,
      output: { scored: scores.length, hot },
    };
  },
});

const draftTool = defineTool({
  name: "draft_followups",
  label: "Draft follow-up emails",
  description: "Generate personalized follow-up email drafts for the top-ranked leads (needs score_leads) or for inactive customers as re-engagement drafts (needs find_inactive). Uses the sender's business profile. Drafts are never sent.",
  effect: "read",
  permissions: ["read:dataset", "generate:drafts"],
  inputSchema: z.object({
    top: z.number().int().min(1).max(50).optional(),
    profile: z.object({
      senderName: z.string().max(80), senderTitle: z.string().max(80), company: z.string().max(120),
      offer: z.string().max(300), callToAction: z.string().max(300), signature: z.string().max(500),
    }).partial().optional(),
  }).strict(),
  outputSchema: z.object({ drafts: z.number() }),
  requires: ["dataset"],
  run: (state, input) => {
    const ds = state.dataset!;
    const rows = state.cleaned?.rows ?? ds.rows;
    const exclude = new Set<number>();
    state.duplicates?.groups.forEach((g) => g.rowIndexes.forEach((i) => i !== g.keep && exclude.add(i)));
    if (!state.scores && !state.inactive) throw new AppError("Email drafts need lead scoring or an inactive-customer search to run first.", "TOOL_FAILED");
    const drafts = state.scores
      ? draftFollowups(state.scores, rows, ds.columnMap, { top: input.top ?? 10, excludeRows: exclude, profile: input.profile })
      : draftReengagement(state.inactive!.inactive.filter((r) => !exclude.has(r.rowIndex)), rows, ds.columnMap, { top: input.top ?? 10, profile: input.profile });
    return {
      patch: { drafts },
      summary: `Prepared ${drafts.length} draft(s) for review${exclude.size ? `, skipping ${exclude.size} duplicate record(s)` : ""}. Nothing was sent.`,
      output: { drafts: drafts.length },
    };
  },
});

const reportTool = defineTool({
  name: "generate_report",
  label: "Generate report",
  description: "Build a structured business report (summary, metrics, observations, data quality, actions, limitations) from the results of earlier steps.",
  effect: "read",
  permissions: ["read:dataset"],
  inputSchema: z.object({ title: z.string().max(120).optional() }).strict(),
  outputSchema: z.object({ metrics: z.number() }),
  requires: ["dataset"],
  run: (state, input) => {
    const report = buildReport(state, input.title);
    return {
      patch: { report },
      summary: `Report generated with ${report.metrics.length} metric(s) and ${report.insights.length} insight(s).`,
      output: { metrics: report.metrics.length },
    };
  },
});

const exportTool = defineTool({
  name: "export_results",
  label: "Export results",
  description: "Prepare downloadable exports (cleaned CSV, lead scores CSV, duplicate report, business report, email drafts) from completed steps.",
  effect: "external",
  permissions: ["read:results", "export:files"],
  inputSchema: z.object({ kinds: z.array(z.enum(["cleaned_csv", "lead_scores_csv", "duplicates_csv", "report_md", "email_drafts_md", "email_drafts_csv", "analysis_csv", "inactive_csv"])).optional() }).strict(),
  outputSchema: z.object({ available: z.array(z.string()) }),
  requires: ["dataset"],
  run: (state) => {
    const available: ExportKind[] = [];
    if (state.cleaned) available.push("cleaned_csv");
    if (state.scores) available.push("lead_scores_csv");
    if (state.duplicates) available.push("duplicates_csv");
    if (state.report) available.push("report_md");
    if (state.drafts) available.push("email_drafts_md", "email_drafts_csv");
    if (state.analysis) available.push("analysis_csv");
    if (state.inactive) available.push("inactive_csv");
    return { patch: {}, summary: `${available.length} export(s) ready to download from the results panel.`, output: { available } };
  },
});

const TOOLS: ToolDefinition[] = [readDataset, detectDuplicatesTool, cleanDataTool, analyzeTool, inactiveTool, scoreLeadsTool, draftTool, reportTool, exportTool];

export const registry: ReadonlyMap<string, ToolDefinition> = new Map(TOOLS.map((t) => [t.name, t]));
export const toolNames = TOOLS.map((t) => t.name) as [string, ...string[]];

export function getTool(name: string): ToolDefinition {
  const t = registry.get(name);
  if (!t) throw new AppError(`Unknown tool "${name}". Only registered tools can be used.`, "INVALID_PLAN");
  return t;
}

/** Approval policy lives here, never in AI output: transform and external tools always need explicit approval. */
export function toolRequiresApproval(name: string): boolean {
  return getTool(name).effect !== "read";
}

export function describeToolsForPrompt(): string {
  return TOOLS.map((t) => `- ${t.name} [${t.effect}]: ${t.description}`).join("\n");
}
