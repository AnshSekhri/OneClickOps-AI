import { validatePlan, type Plan } from "./plan";

const UNSUPPORTED: { re: RegExp; what: string; alternative: string }[] = [
  { re: /\b(send|email out|mass[- ]?mail|blast)\b.*\b(emails?|messages?|newsletter)\b|\bsend (them|it|these)\b/i, what: "Sending emails", alternative: "I can prepare personalized email drafts for your review and export them - sending stays a manual step in this MVP." },
  { re: /\b(scrape|crawl|browse|visit (the )?(url|site|website)|fetch (a )?url|download from)\b/i, what: "Browsing or scraping external websites", alternative: "Upload the data as a CSV/XLSX file and I can clean, deduplicate, score and report on it." },
  { re: /\b(shell|terminal|bash|powershell|execute (code|script)|run (code|a script))\b/i, what: "Running code or shell commands", alternative: "I can run the registered data tools: dataset reading, duplicate detection, cleaning, lead scoring, reporting and email drafting." },
  { re: /\b(delete|erase|purge|drop)\b.*\b(records?|data|database|rows?)\b/i, what: "Permanently deleting data", alternative: "I can identify duplicates and invalid records and export a cleaned copy - your original data is never deleted." },
  { re: /\b(crm|salesforce|hubspot|slack|zapier|calendar|sync)\b/i, what: "Third-party integrations", alternative: "Export the results as CSV/Markdown and import them into your tool of choice." },
];

function parseDays(text: string): number | undefined {
  const m = text.match(/(\d{1,4})\s*(day|week|month)s?/i);
  if (!m) return undefined;
  const n = Number(m[1]) * (m[2].toLowerCase() === "week" ? 7 : m[2].toLowerCase() === "month" ? 30 : 1);
  return Math.min(1095, Math.max(7, n));
}

function parseTop(text: string): number | undefined {
  const m = text.match(/\btop\s+(\d{1,2})\b/i) ?? text.match(/\b(\d{1,2})\s+(?:best|top|highest)\b/i);
  return m ? Math.min(50, Math.max(1, Number(m[1]))) : undefined;
}

/** Deterministic keyword planner used in Demo Mode or when the AI provider is unavailable or returns an invalid plan. */
export function planDeterministic(request: string, hasDataset: boolean): Plan {
  const text = request.trim();
  for (const u of UNSUPPORTED) {
    if (u.re.test(text) && !/\bdraft\b/i.test(text.replace(u.re, ""))) {
      // allow "draft emails" requests that merely mention emails
      if (u.what === "Sending emails" && /\bdraft\b/i.test(text) && !/\bsend (them|it|these)\b/i.test(text)) continue;
      return validatePlan(
        { supported: false, message: `${u.what} is not supported.`, alternative: u.alternative, objective: "Unsupported request", steps: [] },
        "deterministic",
      );
    }
  }

  const wants = {
    dupes: /duplicat|dedup|de-dup|same (person|record)/i.test(text),
    clean: /clean|standardi[sz]|normali[sz]|tidy|format|phone number|fix (the )?(data|spreadsheet)/i.test(text),
    analyze: /sales|revenue|performance|metric|kpi|trend|by (region|product|month|category|customer)|top (customers?|products?|regions?)|breakdown|expenses?|spend|margin|orders?\b/i.test(text),
    inactive: /inactive|dormant|lapsed|stale|win[- ]?back|re-?engage|churn|haven'?t (bought|purchased|ordered|replied|contacted)|not (purchased|ordered|contacted)|no activity/i.test(text),
    score: /lead|prospect|priorit|scor|rank|highest[- ]value|best/i.test(text),
    email: /e-?mail|follow-?up|draft|outreach|message/i.test(text),
    report: /report|summar|insight|analy[sz]|overview|performance|missing/i.test(text),
  };
  if (/missing (information|info|data|fields?)/i.test(text)) wants.score = wants.score || /lead/i.test(text);
  if (wants.email && !wants.inactive) wants.score = true;
  if (wants.inactive && wants.email) wants.email = true;
  const any = Object.values(wants).some(Boolean);

  if (!any) {
    return validatePlan(
      {
        supported: false,
        message: "I couldn't map that request to the available operations.",
        alternative: "Try: \"Analyze these leads, remove duplicates, score them and draft emails for the top 10\", or \"Clean this spreadsheet and standardize phone numbers\".",
        objective: "Unsupported request",
        steps: [],
      },
      "deterministic",
    );
  }

  const steps: { tool: string; description: string; rationale?: string; input?: Record<string, unknown> }[] = [
    { tool: "read_dataset", description: "Read and validate the uploaded dataset", rationale: "Every workflow starts by checking the data is usable." },
  ];
  if (wants.dupes) steps.push({ tool: "detect_duplicates", description: "Identify duplicate records (email, phone, similar names)", rationale: "Duplicates distort counts and cause repeat outreach." });
  if (wants.clean) steps.push({ tool: "clean_data", description: "Create a cleaned copy and change log", rationale: "Standardized values make matching and scoring more reliable." });
  if (wants.analyze) steps.push({ tool: "analyze_metrics", description: "Calculate business metrics, breakdowns and trends", rationale: "Shows where results come from and how they are moving." });
  if (wants.inactive) steps.push({ tool: "find_inactive", description: `Find customers with no activity for ${parseDays(text) ?? 90}+ days`, rationale: "Quiet customers are the most likely to churn; early outreach is cheap.", input: { days: parseDays(text) ?? 90 } });
  if (wants.score) steps.push({ tool: "score_leads", description: "Score and rank leads with explainable rules", rationale: "Prioritizes the leads most likely to convert." });
  if (wants.email) steps.push({ tool: "draft_followups", description: "Draft personalized follow-up emails (not sent)", rationale: "Saves writing time while keeping a human in control.", input: { top: parseTop(text) ?? 10 } });
  if (wants.report || steps.length > 2 || wants.analyze) steps.push({ tool: "generate_report", description: "Generate a summary report from the results", rationale: "Summarizes evidence from the executed steps." });

  const objective = text.length > 180 ? `${text.slice(0, 177)}...` : text;
  return validatePlan(
    {
      supported: true,
      objective,
      inputRequirements: hasDataset ? ["Uploaded CSV/XLSX dataset (attached)"] : ["Uploaded CSV/XLSX dataset (not attached yet)"],
      expectedOutputs: steps.slice(1).map((s) => s.description),
      clarifyingQuestions: hasDataset ? [] : ["Attach a CSV or XLSX file (or load the demo dataset) to run this plan."],
      steps: steps.map((s) => ({ ...s, input: s.input ?? {} })),
    },
    "deterministic",
  );
}
