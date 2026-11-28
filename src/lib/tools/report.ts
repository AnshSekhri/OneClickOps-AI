import type { Report, ReportInsight, WorkflowState } from "@/lib/types";
import { assessQuality } from "./quality";
import { detectDuplicates } from "./dedupe";
import { getCell } from "@/lib/data/columns";

function tally(values: string[]): [string, number][] {
  const m = new Map<string, number>();
  for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/** Builds a report strictly from computed state. Every number comes from tool outputs. */
export function buildReport(state: WorkflowState, title = "Business Operations Report"): Report {
  const ds = state.dataset;
  if (!ds) throw new Error("No dataset available for the report.");
  const rows = state.cleaned?.rows ?? ds.rows;
  // Quality must reflect duplicates even when the duplicate tool was not part of this workflow.
  const dupForQuality = state.duplicates ?? detectDuplicates(ds.rows, ds.columnMap);
  const q = assessQuality({ columns: ds.columns, rows: ds.rows, columnMap: ds.columnMap }, dupForQuality);
  const map = ds.columnMap;
  const scores = state.scores;

  const metrics: Report["metrics"] = [
    { label: "Records analyzed", value: String(ds.rows.length) },
    { label: "Data-quality score", value: `${q.score}/100` },
  ];
  const observations: string[] = [];
  const insights: ReportInsight[] = [];
  const actions: string[] = [];

  if (state.duplicates) {
    const d = state.duplicates;
    metrics.push({ label: "Duplicate groups", value: String(d.groups.length) }, { label: "Redundant records", value: String(d.duplicateRowCount) });
    if (d.groups.length) {
      insights.push({
        found: `${d.groups.length} duplicate group(s) covering ${d.duplicateRowCount} redundant record(s).`,
        why: "Duplicates inflate pipeline counts and can cause the same prospect to be contacted twice.",
        action: "Review each group and merge or archive the lower-quality records. Nothing was deleted automatically.",
      });
      actions.push("Review duplicate groups and merge or archive redundant records.");
    } else observations.push("No duplicates were detected with the configured matching rules.");
  }

  if (state.analysis) {
    const a = state.analysis;
    const money = (n: number) => `${n < 0 ? "-" : ""}${a.currency}${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
    if (a.measure) {
      metrics.push(
        { label: `Net ${a.measure.toLowerCase()}`, value: money(a.total) },
        { label: "Average per record", value: money(a.average) },
        { label: "Median", value: money(a.median) },
      );
      if (a.excluded) metrics.push({ label: "Refunded / cancelled", value: `${a.excluded.count} (${money(a.excluded.value)})` });
    }
    for (const b of a.breakdowns.filter((x) => !/Status/.test(x.dimension)).slice(0, 3)) {
      const top = b.rows.slice(0, 3).map((r) => `${r.key} (${Math.round(r.share * 100)}%)`).join(", ");
      observations.push(`Top by ${b.dimension.toLowerCase()}: ${top}.`);
    }
    if (a.trend.length) observations.push(`Trend covers ${a.trend.length} month(s), ${a.trend[0].period} to ${a.trend[a.trend.length - 1].period}.`);
    insights.push(...a.insights);
    if (a.insights.some((i) => /excluded|outlier|unusually|could not be read/i.test(i.found))) actions.push("Verify flagged transactions and refunds before sharing these numbers.");
    actions.push("Use the segment breakdown to decide where to focus effort next.");
  }

  if (state.inactive) {
    const r = state.inactive;
    metrics.push({ label: `Inactive ${r.thresholdDays}+ days`, value: `${r.inactive.length} of ${r.tracked}` });
    if (r.inactive.length) {
      const atRisk = r.inactive.reduce((s, x) => s + (x.value ?? 0), 0);
      insights.push({
        found: `${r.inactive.length} of ${r.tracked} customer(s) have had no activity for ${r.thresholdDays}+ days as of ${r.asOf}${atRisk > 0 ? `, with ${Math.round(atRisk).toLocaleString("en-US")} in past value` : ""}.`,
        why: "Customers who go quiet are the most likely to churn, and winning back an existing customer costs less than finding a new one.",
        action: "Contact the highest-value inactive customers first with a personal check-in (drafts are prepared if you asked for them).",
      });
      actions.push("Reach out to the highest-value inactive customers.");
    } else observations.push(`No customers have been inactive for ${r.thresholdDays}+ days.`);
  }

  if (state.cleaned) {
    const c = state.cleaned;
    metrics.push({ label: "Cleaning changes", value: String(c.changes.length) }, { label: "Invalid emails", value: String(c.invalidEmails.length) });
    observations.push(`${c.changes.length} cell value(s) were standardized in the cleaned copy; the original data is unchanged.`);
    if (c.invalidEmails.length) {
      insights.push({
        found: `${c.invalidEmails.length} email address(es) have an invalid format.`,
        why: "Invalid addresses bounce and reduce the reach of outreach campaigns.",
        action: "Correct or source valid emails for these leads before contacting them.",
      });
      actions.push("Fix or replace invalid email addresses.");
    }
  }

  if (scores?.length) {
    const cats = tally(scores.map((s) => s.category));
    const hot = scores.filter((s) => s.category === "Hot").length;
    const avg = scores.reduce((s, x) => s + x.score, 0) / scores.length;
    metrics.push({ label: "Hot leads", value: String(hot) }, { label: "Average lead score", value: avg.toFixed(1) });
    observations.push(`Lead categories: ${cats.map(([k, v]) => `${k} ${v}`).join(", ")}.`);
    const topSources = tally(scores.slice(0, Math.min(20, scores.length)).map((s) => getCell(rows[s.rowIndex], map.source)));
    if (topSources.length) observations.push(`Among the top ${Math.min(20, scores.length)} leads, the most common source is ${topSources[0][0]} (${topSources[0][1]}).`);
    const top = scores[0];
    insights.push({
      found: `Highest-priority lead: ${top.name || "(unnamed)"}${top.company ? ` at ${top.company}` : ""} with a score of ${top.score}/100.`,
      why: "Fast follow-up on the best-fit, most-engaged leads has the highest expected return on effort.",
      action: top.nextAction,
    });
    const missingMost = tally(scores.flatMap((s) => s.missing));
    if (missingMost.length) {
      insights.push({
        found: `The most common missing lead attribute is ${missingMost[0][0]} (${missingMost[0][1]} leads).`,
        why: "Missing attributes lower scores and make personalization less reliable.",
        action: `Enrich ${missingMost[0][0]} data where possible and re-run scoring.`,
      });
    }
    actions.push(`Contact the ${hot} Hot lead(s) first${state.drafts?.length ? ` using the ${state.drafts.length} prepared draft(s)` : ""}.`);
  }

  if (state.drafts?.length) metrics.push({ label: "Email drafts", value: String(state.drafts.length) });

  if (map.industry && rows.length) {
    const ind = tally(rows.map((r) => getCell(r, map.industry)));
    if (ind.length) observations.push(`Most common industry: ${ind[0][0]} (${ind[0][1]} of ${rows.length} records).`);
  }
  if (!actions.length) actions.push("Run additional tools (cleaning, duplicate detection, scoring) for deeper insight.");

  const parts = [
    `Analyzed ${ds.rows.length} records from "${ds.name}".`,
    `Data-quality score is ${q.score}/100.`,
    state.duplicates ? `${state.duplicates.groups.length} duplicate group(s) found.` : "",
    scores?.length ? `${scores.filter((s) => s.category === "Hot").length} lead(s) rated Hot.` : "",
    state.drafts?.length ? `${state.drafts.length} follow-up draft(s) prepared for review (none were sent).` : "",
    state.analysis?.measure ? `Net ${state.analysis.measure.toLowerCase()} is ${state.analysis.currency}${Math.round(state.analysis.total).toLocaleString("en-US")}.` : "",
    state.inactive ? `${state.inactive.inactive.length} customer(s) inactive for ${state.inactive.thresholdDays}+ days.` : "",
  ].filter(Boolean);

  return {
    title,
    generatedAt: new Date().toISOString(),
    executiveSummary: parts.join(" "),
    metrics,
    observations,
    dataQuality: { score: q.score, issues: q.issues },
    insights,
    recommendedActions: actions,
    limitations: [
      "Scores use configurable rules and only the columns present in the uploaded file.",
      "Duplicate detection is heuristic; always review groups before merging.",
      "No external data enrichment or email sending is performed in this MVP.",
      "Time-saved figures, where shown, are estimates based on configurable assumptions.",
    ],
  };
}

/** Compact, aggregate-only facts for the optional AI narrative. Raw rows are never sent. */
export function reportFacts(r: Report): string {
  return JSON.stringify({ metrics: r.metrics, observations: r.observations, dataQualityIssues: r.dataQuality.issues, insights: r.insights });
}
