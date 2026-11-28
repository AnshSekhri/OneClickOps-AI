import type { Analysis, BreakdownRow, ColumnMap, InactiveResult, ReportInsight, Row } from "@/lib/types";
import { fullName, getCell } from "@/lib/data/columns";
import { normalizeEmail } from "./clean";

/** Parse messy money/number strings: "$1,234.50", "(600.00)", "12%", "-5". Returns null when not numeric. */
export function parseNumber(raw: string): number | null {
  let s = (raw ?? "").trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[$€£¥₹\s]/g, "").replace(/%$/, "");
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
  s = s.replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return neg ? -n : n;
}

/** Parse common date formats. Ambiguous a/b/yyyy is read as month/day unless the first part is > 12. */
export function parseDate(raw: string): Date | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    let a = +m[1], b = +m[2];
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    if (a > 12) [a, b] = [b, a]; // d/m/y
    return validDate(y, a, b);
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t);
}

function validDate(y: number, mo: number, d: number): Date | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1970 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 ? dt : null;
}

const EXCLUDE_STATUS = /refund|cancel|void|fail|declin|chargeback|returned/i;

const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const fmt = (n: number, cur: string) =>
  `${n < 0 ? "-" : ""}${cur}${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2 })}`;

function titleKey(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function prettyLabel(s: string): string {
  return s === s.toLowerCase() ? s.replace(/\b([a-z])/g, (_m, c: string) => c.toUpperCase()) : s;
}

function group(rows: Row[], idxs: number[], col: string, val: (i: number) => number): BreakdownRow[] {
  const m = new Map<string, { variants: Map<string, number>; value: number; count: number }>();
  for (const i of idxs) {
    const raw = titleKey(rows[i][col] ?? "");
    const key = raw ? raw.toLowerCase() : "(blank)";
    const e = m.get(key) ?? { variants: new Map<string, number>(), value: 0, count: 0 };
    e.variants.set(raw || "(blank)", (e.variants.get(raw || "(blank)") ?? 0) + 1);
    e.value += val(i);
    e.count += 1;
    m.set(key, e);
  }
  // spelling variants ("West", "west ") merge; show the most common spelling, title-cased if it is all lowercase
  const labelOf = (e: { variants: Map<string, number> }) => prettyLabel([...e.variants.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  const total = [...m.values()].reduce((s, e) => s + Math.max(0, e.value), 0) || 1;
  return [...m.values()]
    .sort((a, b) => b.value - a.value)
    .map((e) => ({ key: labelOf(e), value: e.value, count: e.count, share: Math.max(0, e.value) / total }));
}

const DIMENSIONS: { role: keyof ColumnMap; label: string }[] = [
  { role: "region", label: "Region" }, { role: "product", label: "Product" }, { role: "category", label: "Category" },
  { role: "company", label: "Company" }, { role: "name", label: "Customer" }, { role: "source", label: "Source" },
  { role: "industry", label: "Industry" }, { role: "country", label: "Country" }, { role: "status", label: "Status" },
];

/**
 * Generic business analytics. With an amount column it reports totals and breakdowns of value;
 * without one it falls back to record counts. Refunded/cancelled rows are separated out, never silently mixed in.
 */
export function analyzeMetrics(rows: Row[], map: ColumnMap, opts: { measureColumn?: string; topN?: number } = {}): Analysis {
  const measureCol = opts.measureColumn && rows[0] && opts.measureColumn in rows[0] ? opts.measureColumn : map.amount ?? map.quantity;
  const topN = opts.topN ?? 8;
  const rawSample = measureCol ? rows.slice(0, 50).map((r) => r[measureCol] ?? "").join(" ") : "";
  const currency = /\$/.test(rawSample) ? "$" : /€/.test(rawSample) ? "€" : /£/.test(rawSample) ? "£" : /₹/.test(rawSample) ? "₹" : "";

  const values: (number | null)[] = rows.map((r) => (measureCol ? parseNumber(r[measureCol] ?? "") : 1));
  const statusCol = map.status;
  const isExcluded = (i: number) => (statusCol ? EXCLUDE_STATUS.test(rows[i][statusCol] ?? "") : false);

  const all = rows.map((_, i) => i);
  const unparsed = measureCol ? all.filter((i) => values[i] === null && (rows[i][measureCol] ?? "").trim() !== "").length : 0;
  const usable = all.filter((i) => values[i] !== null);
  const excludedIdx = usable.filter(isExcluded);
  const net = usable.filter((i) => !isExcluded(i));
  const v = (i: number) => values[i] as number;
  const netVals = net.map(v);
  const total = netVals.reduce((s, x) => s + x, 0);

  const excluded = excludedIdx.length
    ? { label: "Refunded / cancelled / failed", count: excludedIdx.length, value: excludedIdx.reduce((s, i) => s + v(i), 0) }
    : null;

  const breakdowns: Analysis["breakdowns"] = [];
  const usedCols = new Set<string>();
  for (const d of DIMENSIONS) {
    const col = map[d.role];
    if (!col || usedCols.has(col) || col === measureCol) continue;
    usedCols.add(col);
    const base = d.role === "status" ? usable : net;
    const g = group(rows, base, col, d.role === "status" ? () => 1 : v);
    // skip high-cardinality dimensions (ids/emails) that are not useful to chart
    if (g.length < 2 || g.length > Math.max(40, rows.length * 0.6)) continue;
    const head = g.slice(0, topN);
    const rest = g.slice(topN);
    if (rest.length) head.push({ key: `Other (${rest.length})`, value: rest.reduce((s, e) => s + e.value, 0), count: rest.reduce((s, e) => s + e.count, 0), share: rest.reduce((s, e) => s + e.share, 0) });
    breakdowns.push({ dimension: d.label + (d.role === "status" ? " (record count)" : ""), rows: head });
  }

  // monthly trend
  const trendMap = new Map<string, { value: number; count: number }>();
  if (map.date) {
    for (const i of net) {
      const dt = parseDate(rows[i][map.date] ?? "");
      if (!dt) continue;
      const k = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
      const e = trendMap.get(k) ?? { value: 0, count: 0 };
      e.value += v(i);
      e.count += 1;
      trendMap.set(k, e);
    }
  }
  const trend = [...trendMap.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([period, e]) => ({ period, ...e }));

  // outliers (IQR) on the measure
  const sorted = [...netVals].sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))] ?? 0;
  const iqr = q(0.75) - q(0.25);
  const hi = q(0.75) + 3 * iqr;
  const outliers = measureCol && netVals.length >= 8 && iqr > 0
    ? net.filter((i) => v(i) > hi).sort((a, b) => v(b) - v(a)).slice(0, 5).map((i) => ({ row: i, value: v(i) }))
    : [];

  // ---------- insights (every claim is computed from the data) ----------
  const insights: ReportInsight[] = [];
  const label = measureCol ? (map.amount === measureCol ? "revenue" : measureCol.toLowerCase()) : "records";
  const money = (n: number) => (measureCol ? fmt(n, currency) : String(n));

  const geo = breakdowns.find((b) => /Region|Country/.test(b.dimension));
  const prod = breakdowns.find((b) => /Product|Category/.test(b.dimension));
  for (const b of [geo, prod]) {
    if (!b) continue;
    const top = b.rows[0];
    const bottom = [...b.rows].reverse().find((r) => !r.key.startsWith("Other") && r.key !== "(blank)");
    if (top && top.share > 0) {
      insights.push({
        found: `${top.key} leads by ${b.dimension.toLowerCase()} with ${money(top.value)} (${Math.round(top.share * 100)}% of ${label})${bottom && bottom.key !== top.key ? `; ${bottom.key} is lowest at ${money(bottom.value)}` : ""}.`,
        why: top.share >= 0.5 ? "A single segment carries most of the result, which is a dependency risk." : "Knowing which segments carry the result shows where effort pays off.",
        action: bottom && bottom.key !== top.key ? `Review what drives ${top.key} and decide whether ${bottom.key} needs investment or a different approach.` : `Protect and replicate what works in ${top.key}.`,
      });
    }
  }

  const accounts = breakdowns.find((b) => /Company|Customer/.test(b.dimension));
  if (accounts && accounts.rows.length >= 4) {
    const top3 = accounts.rows.slice(0, 3).reduce((s, r) => s + r.share, 0);
    if (top3 >= 0.5) {
      insights.push({
        found: `Your top 3 ${accounts.dimension.toLowerCase()}s account for ${Math.round(top3 * 100)}% of ${label}.`,
        why: "High concentration means losing one account would noticeably hurt results.",
        action: "Check on these accounts proactively and work on diversifying the base.",
      });
    }
  }

  if (trend.length >= 2) {
    const last = trend[trend.length - 1], prev = trend[trend.length - 2];
    if (prev.value > 0) {
      const ch = (last.value - prev.value) / prev.value;
      insights.push({
        found: `${last.period} ${label} was ${money(last.value)}, ${ch >= 0 ? "up" : "down"} ${Math.abs(Math.round(ch * 100))}% from ${prev.period} (${money(prev.value)}).`,
        why: "Month-over-month movement is the quickest signal of momentum. The latest month may be incomplete if the export was taken mid-month.",
        action: ch < -0.1 ? "Look into what changed in the latest period (volume, pricing, a lost account)." : "Keep the pattern going and confirm it is not a one-off large deal.",
      });
    }
  }

  if (excluded && usable.length) {
    const rate = excluded.count / usable.length;
    insights.push({
      found: `${excluded.count} record(s) (${Math.round(rate * 100)}%) are refunded, cancelled or failed, worth ${money(excluded.value)}. They are excluded from the totals above.`,
      why: "Counting them as revenue would overstate performance.",
      action: rate > 0.08 ? "Investigate the cause of these reversals; this rate is high." : "Monitor the rate; it is currently low.",
    });
  }

  if (outliers.length) {
    insights.push({
      found: `${outliers.length} unusually large value(s) detected, the biggest being ${money(outliers[0].value)} (row ${outliers[0].row + 2}).`,
      why: "A single outlier can distort averages and totals, and may be a data-entry error or a one-off deal.",
      action: "Verify these rows before relying on the averages.",
    });
  }

  if (unparsed) {
    insights.push({
      found: `${unparsed} value(s) in "${measureCol}" could not be read as numbers and were left out.`,
      why: "Those records are not reflected in totals.",
      action: "Fix or standardize those cells and re-run.",
    });
  }

  return {
    measure: measureCol ?? null,
    currency,
    total,
    count: net.length,
    average: net.length ? total / net.length : 0,
    median: median(netVals),
    min: sorted[0] ?? 0,
    max: sorted[sorted.length - 1] ?? 0,
    excluded,
    breakdowns,
    trend,
    outliers,
    insights,
    unparsed,
  };
}

/**
 * Find records with no activity for N days (relative to asOf, default today).
 * Uses the "last activity" column when present, otherwise the latest transaction date per customer.
 */
export function findInactive(
  rows: Row[],
  map: ColumnMap,
  opts: { days?: number; asOf?: Date } = {},
): InactiveResult {
  const days = opts.days ?? 90;
  const asOf = opts.asOf ?? new Date();
  const dateCol = map.lastActivity ?? map.date;
  if (!dateCol) {
    return { asOf: asOf.toISOString().slice(0, 10), thresholdDays: days, dateColumn: "", tracked: 0, undated: rows.length, inactive: [] };
  }
  const perRecord = Boolean(map.lastActivity);
  type Agg = { rowIndex: number; last: Date; lastRaw: string; value: number };
  const byKey = new Map<string, Agg>();
  let undated = 0;
  rows.forEach((r, i) => {
    const dt = parseDate(r[dateCol] ?? "");
    if (!dt) { undated++; return; }
    const key = perRecord
      ? `row:${i}`
      : normalizeEmail(getCell(r, map.email)) || getCell(r, map.company).toLowerCase() || fullName(r, map).toLowerCase() || `row:${i}`;
    const val = map.amount ? parseNumber(r[map.amount] ?? "") ?? 0 : 0;
    const cur = byKey.get(key);
    if (!cur) byKey.set(key, { rowIndex: i, last: dt, lastRaw: (r[dateCol] ?? "").trim(), value: val });
    else {
      cur.value += val;
      if (dt > cur.last) { cur.last = dt; cur.lastRaw = (r[dateCol] ?? "").trim(); cur.rowIndex = i; }
    }
  });
  const inactive = [...byKey.values()]
    .map((a) => ({ a, d: Math.floor((asOf.getTime() - a.last.getTime()) / 86_400_000) }))
    .filter((x) => x.d >= days)
    .map(({ a, d }) => ({
      rowIndex: a.rowIndex,
      name: fullName(rows[a.rowIndex], map),
      company: getCell(rows[a.rowIndex], map.company),
      email: normalizeEmail(getCell(rows[a.rowIndex], map.email)),
      lastActivity: a.last.toISOString().slice(0, 10),
      daysInactive: d,
      value: map.amount ? a.value : null,
    }))
    .sort((x, y) => (y.value ?? 0) - (x.value ?? 0) || y.daysInactive - x.daysInactive)
    .slice(0, 1000);
  return { asOf: asOf.toISOString().slice(0, 10), thresholdDays: days, dateColumn: dateCol, tracked: byKey.size, undated, inactive };
}
