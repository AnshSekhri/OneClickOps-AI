import type { ColumnMap, Dataset, DatasetProfile } from "@/lib/types";
import { ROLE_LABELS } from "./columns";

const has = (m: ColumnMap, ...roles: (keyof ColumnMap)[]) => roles.every((r) => Boolean(m[r]));
const count = (m: ColumnMap, ...roles: (keyof ColumnMap)[]) => roles.filter((r) => Boolean(m[r])).length;

/**
 * Work out what kind of business data this is and explain, in plain English, what the app can do with it.
 * Purely rule-based on detected column roles - no AI, no guessing beyond what the columns show.
 */
export function profileDataset(ds: Pick<Dataset, "columns" | "rows" | "columnMap" | "name">): DatasetProfile {
  const m = ds.columnMap;
  const roles = Object.keys(m) as (keyof ColumnMap)[];
  const warnings: string[] = [];

  const hasPerson = has(m, "email") || has(m, "name") || has(m, "firstName");
  const leadSignals = count(m, "company", "industry", "size", "source", "engagement", "title");
  const isSales = has(m, "amount") && count(m, "date", "product", "region", "id", "status") >= 1;
  const isLeads = hasPerson && leadSignals >= 2 && !(isSales && leadSignals < 3);
  const isCustomers = hasPerson && (has(m, "lastActivity") || has(m, "amount"));

  if (roles.length === 0) {
    return {
      kind: "generic", label: "Unrecognized table", confidence: "low",
      summary: `We found ${ds.rows.length} rows and ${ds.columns.length} columns in "${ds.name}", but could not recognize what the columns mean from their headers.`,
      helps: ["Fix the column mapping below so the tools know which column is the email, amount, date, etc.", "Data cleaning and duplicate checks only need a mapped email, phone, name or ID column."],
      warnings: ["No column headers were recognized. If the file has title rows or unusual headers, use the column mapping editor in the Data workspace."],
      suggestedTasks: [{ title: "Summarize this dataset", request: "Summarize the most important business insights from this dataset." }],
    };
  }

  if (isSales) {
    if (!has(m, "date")) warnings.push("No date column detected, so monthly trends are unavailable.");
    if (!has(m, "region") && !has(m, "product") && !has(m, "category")) warnings.push("No region, product or category column detected, so breakdowns will be limited.");
    return {
      kind: "sales", label: "Sales / transactions", confidence: has(m, "date") ? "high" : "medium",
      summary: `Looks like transaction data: ${ds.rows.length} records with an amount column ("${m.amount}")${m.date ? `, dates ("${m.date}")` : ""}${m.region ? `, regions` : ""}${m.product ? `, products` : ""}.`,
      helps: [
        "Shows total and average revenue, with refunds and cancellations kept out of the totals.",
        "Breaks results down by region, product or category so you can see what drives revenue.",
        "Tracks month-over-month movement and flags unusually large or suspicious transactions.",
        "Finds duplicate orders (same order ID) that would double-count revenue.",
        has(m, "email") || has(m, "name") ? "Finds customers who stopped buying so you can win them back." : "Add a customer or email column to unlock win-back analysis.",
      ],
      warnings,
      suggestedTasks: [
        { title: "Sales performance report", request: "Create a report showing sales performance by region and product, with the monthly trend." },
        { title: "Check for duplicate orders", request: "Find duplicate records in this dataset and clean the data." },
        ...(hasPerson ? [{ title: "Win back lapsed customers", request: "Find customers who have not purchased in the last 90 days and draft re-engagement emails." }] : []),
      ],
    };
  }

  if (isLeads) {
    if (!has(m, "email")) warnings.push("No email column detected, so email drafts will be skipped.");
    if (!has(m, "engagement")) warnings.push("No engagement column detected; scoring will rely on other signals.");
    return {
      kind: "leads", label: "Sales leads / prospects", confidence: has(m, "email") && leadSignals >= 3 ? "high" : "medium",
      summary: `Looks like a lead list: ${ds.rows.length} contacts${m.company ? " with companies" : ""}${m.industry ? ", industries" : ""}${m.source ? ", lead sources" : ""}${m.engagement ? " and engagement levels" : ""}.`,
      helps: [
        "Ranks leads by likelihood to convert using transparent rules, so your team calls the best ones first.",
        "Finds duplicate contacts so nobody gets emailed twice and pipeline counts are honest.",
        "Cleans emails, phone numbers, names and countries into one consistent format.",
        "Drafts personalized follow-up emails for the top prospects (for you to review and send).",
      ],
      warnings,
      suggestedTasks: [
        { title: "Full lead workflow", request: "Analyze these leads, identify duplicates, clean the data, score each lead, and prepare personalized follow-up email drafts for the top 10 prospects." },
        { title: "Find duplicates only", request: "Find duplicate records in my uploaded customer dataset." },
        { title: "Prioritize best prospects", request: "Analyze this month's leads and identify the highest-value prospects." },
      ],
    };
  }

  if (isCustomers) {
    if (!has(m, "email")) warnings.push("No email column detected, so email drafts will be skipped.");
    return {
      kind: "customers", label: "Customers / contacts", confidence: "medium",
      summary: `Looks like a customer or contact list: ${ds.rows.length} records${m.lastActivity ? ` with a last-activity date ("${m.lastActivity}")` : ""}${m.amount ? ` and amounts ("${m.amount}")` : ""}.`,
      helps: [
        m.lastActivity ? "Finds customers with no recent activity so you can re-engage them before they churn." : "Add a last-activity date column to find inactive customers.",
        "Finds duplicate customer records and recommends which one to keep.",
        "Cleans contact details into a consistent format and flags invalid emails.",
        m.amount ? "Summarizes value by customer, region or segment." : "Add an amount column to summarize value by customer.",
      ],
      warnings,
      suggestedTasks: [
        ...(m.lastActivity ? [{ title: "Win back inactive customers", request: "Find customers who have been inactive for 90 days and draft personalized follow-up email drafts." }] : []),
        { title: "Clean and de-duplicate", request: "Find duplicate records and clean the data, standardizing phone numbers." },
        { title: "Summary report", request: "Summarize the most important business insights from this dataset." },
      ],
    };
  }

  return {
    kind: "generic", label: "General business table", confidence: "low",
    summary: `A table with ${ds.rows.length} rows and ${ds.columns.length} columns. Recognized: ${roles.map((r) => ROLE_LABELS[r]).join(", ")}.`,
    helps: [
      "Checks data quality: missing values, invalid emails and duplicate records.",
      "Cleans formatting (whitespace, capitalization, phones, countries).",
      has(m, "amount") ? "Summarizes the amount column." : "Map an amount, date or category column to unlock metrics and trends.",
    ],
    warnings,
    suggestedTasks: [
      { title: "Data quality check", request: "Find duplicate records and summarize the most important business insights from this dataset." },
      { title: "Clean this spreadsheet", request: "Clean this spreadsheet and standardize the phone numbers." },
    ],
  };
}
