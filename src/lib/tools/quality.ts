import type { ColumnMap, Dataset, DuplicateResult, Row } from "@/lib/types";
import { EMAIL_RE, normalizeEmail } from "./clean";
import { getCell } from "@/lib/data/columns";

export interface ColumnInfo { name: string; missing: number; missingPct: number; unique: number; sample: string[] }
export interface QualityReport {
  score: number;
  rowCount: number;
  columnCount: number;
  columns: ColumnInfo[];
  invalidEmails: number;
  duplicateRows: number;
  issues: string[];
}

export function columnInfo(ds: Pick<Dataset, "columns" | "rows">): ColumnInfo[] {
  return ds.columns.map((name) => {
    const vals = ds.rows.map((r) => (r[name] ?? "").trim());
    const filled = vals.filter(Boolean);
    return {
      name,
      missing: vals.length - filled.length,
      missingPct: vals.length ? ((vals.length - filled.length) / vals.length) * 100 : 0,
      unique: new Set(filled.map((v) => v.toLowerCase())).size,
      sample: [...new Set(filled)].slice(0, 3),
    };
  });
}

export function countInvalidEmails(rows: Row[], map: ColumnMap): number {
  if (!map.email) return 0;
  return rows.filter((r) => { const e = normalizeEmail(getCell(r, map.email)); return e && !EMAIL_RE.test(e); }).length;
}

/** Transparent 0-100 quality score: completeness (60) + email validity (20) + uniqueness (20). */
export function assessQuality(ds: Pick<Dataset, "columns" | "rows" | "columnMap">, dup?: DuplicateResult): QualityReport {
  const cols = columnInfo(ds);
  const n = ds.rows.length || 1;
  const cells = cols.length * n || 1;
  const missingCells = cols.reduce((s, c) => s + c.missing, 0);
  const completeness = 1 - missingCells / cells;
  const invalid = countInvalidEmails(ds.rows, ds.columnMap);
  const withEmail = ds.columnMap.email ? ds.rows.filter((r) => getCell(r, ds.columnMap.email)).length : 0;
  const emailValidity = withEmail ? 1 - invalid / withEmail : 1;
  const dupRows = dup?.duplicateRowCount ?? 0;
  const uniqueness = 1 - dupRows / n;
  const unmapped = Object.keys(ds.columnMap).length === 0;
  const score = unmapped ? Math.min(40, Math.round(completeness * 40)) : Math.max(0, Math.round(completeness * 60 + emailValidity * 20 + uniqueness * 20));

  const issues: string[] = [];
  for (const c of cols.filter((c) => c.missingPct >= 10).sort((a, b) => b.missingPct - a.missingPct).slice(0, 4)) {
    issues.push(`"${c.name}" is missing in ${c.missing} of ${n} rows (${c.missingPct.toFixed(0)}%).`);
  }
  if (invalid) issues.push(`${invalid} email address${invalid === 1 ? " is" : "es are"} invalid.`);
  if (dupRows) issues.push(`${dupRows} record${dupRows === 1 ? " is a probable" : "s are probable"} duplicate${dupRows === 1 ? "" : "s"}.`);
  if (Object.keys(ds.columnMap).length === 0) issues.push("None of the columns were recognized (no email, name, amount, date, etc.). Check that the header row was read correctly and map columns in the Data workspace.");
  else if (!ds.columnMap.email) issues.push("No email column was detected, so outreach and email checks are limited.");

  return { score, rowCount: ds.rows.length, columnCount: ds.columns.length, columns: cols, invalidEmails: invalid, duplicateRows: dupRows, issues };
}
