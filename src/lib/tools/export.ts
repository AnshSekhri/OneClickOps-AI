import Papa from "papaparse";
import type { Analysis, CleanResult, DuplicateResult, EmailDraft, InactiveResult, LeadScore, Report, Row } from "@/lib/types";

export type ExportKind = "cleaned_csv" | "lead_scores_csv" | "duplicates_csv" | "report_md" | "email_drafts_md" | "email_drafts_csv" | "analysis_csv" | "inactive_csv";

export interface ExportFile { filename: string; mime: string; content: string }

const stamp = () => new Date().toISOString().slice(0, 10);
const slug = (s: string) => s.replace(/\.[a-z0-9]+$/i, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "dataset";

/** Neutralize spreadsheet formula injection in exported CSVs. */
function safeCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d[\d\s().-]*$/.test(s) ? `'${s}` : s;
}
const toCsv = (rows: Record<string, unknown>[], fields?: string[]) =>
  Papa.unparse({ fields: fields ?? Object.keys(rows[0] ?? {}), data: rows.map((r) => (fields ?? Object.keys(r)).map((f) => safeCell(r[f]))) });

export function exportCleanedCsv(c: CleanResult, base: string): ExportFile {
  return { filename: `${slug(base)}-cleaned-${stamp()}.csv`, mime: "text/csv", content: toCsv(c.rows, c.columns) };
}

export function exportLeadScoresCsv(scores: LeadScore[], base: string): ExportFile {
  const rows = scores.map((s, i) => ({
    rank: i + 1, name: s.name, company: s.company, email: s.email, score: s.score, category: s.category,
    explanation: s.explanation, missing_information: s.missing.join("; "), recommended_next_action: s.nextAction,
  }));
  return { filename: `${slug(base)}-lead-scores-${stamp()}.csv`, mime: "text/csv", content: toCsv(rows, ["rank", "name", "company", "email", "score", "category", "explanation", "missing_information", "recommended_next_action"]) };
}

export function exportDuplicateReport(d: DuplicateResult, rows: Row[], base: string): ExportFile {
  const out: Record<string, unknown>[] = [];
  for (const g of d.groups) {
    for (const i of g.rowIndexes) {
      out.push({
        group: g.id, source_row: i + 2, recommended: i === g.keep ? "KEEP" : "REVIEW",
        reasons: g.reasons.join(" | "), record: Object.values(rows[i] ?? {}).filter(Boolean).join(" · "),
      });
    }
  }
  return { filename: `${slug(base)}-duplicate-report-${stamp()}.csv`, mime: "text/csv", content: toCsv(out, ["group", "source_row", "recommended", "reasons", "record"]) };
}

export function exportReportMd(r: Report, base: string): ExportFile {
  const L: string[] = [];
  L.push(`# ${r.title}`, "", `_Generated ${r.generatedAt}_`, "", "## Executive summary", "", r.executiveSummary, "");
  if (r.aiSummary) L.push(`> AI-generated narrative (${r.aiSummary.model}): ${r.aiSummary.text}`, "");
  L.push("## Key metrics", "", ...r.metrics.map((m) => `- **${m.label}:** ${m.value}`), "");
  L.push("## Observations", "", ...(r.observations.length ? r.observations.map((o) => `- ${o}`) : ["- None"]), "");
  L.push(`## Data quality (${r.dataQuality.score}/100)`, "", ...(r.dataQuality.issues.length ? r.dataQuality.issues.map((o) => `- ${o}`) : ["- No major issues found"]), "");
  L.push("## Insights", "");
  for (const i of r.insights) L.push(`- **What we found:** ${i.found}`, `  - **Why it matters:** ${i.why}`, `  - **Recommended next action:** ${i.action}`);
  L.push("", "## Recommended actions", "", ...r.recommendedActions.map((a) => `- ${a}`), "", "## Limitations", "", ...r.limitations.map((a) => `- ${a}`), "");
  return { filename: `${slug(base)}-business-report-${stamp()}.md`, mime: "text/markdown", content: L.join("\n") };
}

export function exportEmailDraftsMd(drafts: EmailDraft[], base: string): ExportFile {
  const L = ["# Email drafts (not sent)", ""];
  drafts.forEach((d, i) => L.push(`## ${i + 1}. ${d.name || d.to}${d.company ? ` - ${d.company}` : ""}`, `**To:** ${d.to}`, `**Subject:** ${d.subject}`, "", d.body, "", "---", ""));
  return { filename: `${slug(base)}-email-drafts-${stamp()}.md`, mime: "text/markdown", content: L.join("\n") };
}

/** Browser-only helper. */
export function downloadFile(f: ExportFile): void {
  const blob = new Blob([f.content], { type: `${f.mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = f.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Mail-merge friendly: import into Gmail/Outlook/HubSpot mail merge tools. */
export function exportEmailDraftsCsv(drafts: EmailDraft[], base: string): ExportFile {
  const rows = drafts.map((d) => ({ to: d.to, name: d.name, company: d.company, subject: d.subject, body: d.body }));
  return { filename: `${slug(base)}-email-drafts-${stamp()}.csv`, mime: "text/csv", content: toCsv(rows, ["to", "name", "company", "subject", "body"]) };
}

export function exportAnalysisCsv(a: Analysis, base: string): ExportFile {
  const rows: Record<string, unknown>[] = [];
  for (const b of a.breakdowns) for (const r of b.rows) rows.push({ section: b.dimension, label: r.key, value: Math.round(r.value * 100) / 100, records: r.count, share_pct: Math.round(r.share * 1000) / 10 });
  for (const t of a.trend) rows.push({ section: "Monthly trend", label: t.period, value: Math.round(t.value * 100) / 100, records: t.count, share_pct: "" });
  return { filename: `${slug(base)}-metrics-${stamp()}.csv`, mime: "text/csv", content: toCsv(rows, ["section", "label", "value", "records", "share_pct"]) };
}

export function exportInactiveCsv(r: InactiveResult, base: string): ExportFile {
  const rows = r.inactive.map((x) => ({ name: x.name, company: x.company, email: x.email, last_activity: x.lastActivity, days_inactive: x.daysInactive, total_value: x.value ?? "" }));
  return { filename: `${slug(base)}-inactive-customers-${stamp()}.csv`, mime: "text/csv", content: toCsv(rows, ["name", "company", "email", "last_activity", "days_inactive", "total_value"]) };
}
