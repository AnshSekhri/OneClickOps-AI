import Papa from "papaparse";
import * as XLSX from "xlsx";
import type { Dataset, Row } from "@/lib/types";
import { AppError } from "@/lib/utils/errors";
import { detectColumns } from "./columns";
import { uid } from "@/lib/utils/id";

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_ROWS = 10_000;
export const MAX_COLUMNS = 80;
const CELL_LIMIT = 500;

export const ACCEPTED_EXTENSIONS = [".csv", ".tsv", ".txt", ".json", ".xlsx", ".xls", ".ods"] as const;
export const ACCEPT_ATTR = ACCEPTED_EXTENSIONS.join(",");
export const FORMAT_HINT = "CSV, TSV, TXT, JSON, XLSX, XLS or ODS";

type Kind = Dataset["fileType"];

function fileKind(name: string): Kind {
  const ext = name.toLowerCase().split(".").pop();
  switch (ext) {
    case "csv": case "txt": return "csv";
    case "tsv": return "tsv";
    case "json": return "json";
    case "xlsx": return "xlsx";
    case "xls": return "xls";
    case "ods": return "ods";
    default:
      throw new AppError(`Unsupported file type. Please upload ${FORMAT_HINT}.`, "UNSUPPORTED_FORMAT");
  }
}

function sanitizeCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s: string;
  if (v instanceof Date) s = v.toISOString().slice(0, 10);
  else if (typeof v === "object") s = JSON.stringify(v);
  else s = String(v);
  s = s.trim();
  return s.length > CELL_LIMIT ? s.slice(0, CELL_LIMIT) : s;
}

/**
 * Real exports often have title/notes rows above the header. Pick the first row that looks like a header:
 * at least 2 filled cells and at least 60% of the widest row among the first 15 rows.
 */
export function pickHeaderIndex(aoa: unknown[][]): number {
  const filled = (r: unknown[]) => r.filter((c) => String(c ?? "").trim() !== "").length;
  const head = aoa.slice(0, 15);
  const maxW = Math.max(0, ...head.map(filled));
  if (maxW < 2) return 0;
  const idx = head.findIndex((r) => filled(r) >= Math.max(2, Math.ceil(maxW * 0.6)));
  return idx === -1 ? 0 : idx;
}

function finalize(name: string, fileType: Kind, aoa: unknown[][]): Dataset {
  const hi = pickHeaderIndex(aoa);
  const headers = aoa[hi] ?? [];
  const raw = aoa.slice(hi + 1);
  const columns = headers.map((h, i) => String(h ?? "").trim() || `Column ${i + 1}`);
  const seen = new Map<string, number>();
  const uniq = columns.map((c) => {
    const n = (seen.get(c) ?? 0) + 1;
    seen.set(c, n);
    return n === 1 ? c : `${c} (${n})`;
  });
  if (uniq.length === 0) throw new AppError("The file has no columns.", "INVALID_FILE");
  if (uniq.length > MAX_COLUMNS) throw new AppError(`Too many columns (max ${MAX_COLUMNS}).`, "INVALID_FILE");
  const rows: Row[] = [];
  for (const r of raw) {
    const row: Row = {};
    let any = false;
    uniq.forEach((c, i) => {
      const v = sanitizeCell(r[i]);
      if (v) any = true;
      row[c] = v;
    });
    if (any) rows.push(row);
  }
  if (rows.length === 0) throw new AppError("The dataset is empty - no data rows were found under the header.", "EMPTY_DATASET");
  if (rows.length > MAX_ROWS) throw new AppError(`Too many rows (max ${MAX_ROWS.toLocaleString()}).`, "INVALID_FILE");
  return {
    id: uid("ds"),
    name,
    fileType,
    columns: uniq,
    rows,
    columnMap: detectColumns(uniq),
    createdAt: new Date().toISOString(),
  };
}

export function parseDelimitedText(text: string, name = "upload.csv", kind: Kind = "csv", delimiter?: string): Dataset {
  if (!text || !text.trim()) throw new AppError("The file is empty.", "EMPTY_DATASET");
  const clean = text.replace(/^﻿/, "");
  const res = Papa.parse<string[]>(clean, { skipEmptyLines: "greedy", delimiter: delimiter ?? "" });
  const fatal = res.errors.filter((e) => e.type === "Quotes");
  if (fatal.length > 0 && res.data.length < 2) {
    throw new AppError("The file is malformed and could not be read.", "INVALID_FILE");
  }
  if (!res.data.length) throw new AppError("The file has no readable rows.", "INVALID_FILE");
  return finalize(name, kind, res.data);
}

export const parseCsvText = (text: string, name = "upload.csv") => parseDelimitedText(text, name, "csv");

export function parseJsonText(text: string, name = "upload.json"): Dataset {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    // tolerate newline-delimited JSON
    try {
      data = text.trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    } catch {
      throw new AppError("The JSON file is not valid JSON.", "INVALID_FILE");
    }
  }
  let arr: unknown = data;
  if (!Array.isArray(arr) && arr && typeof arr === "object") {
    const found = Object.values(arr as Record<string, unknown>).find((v) => Array.isArray(v));
    arr = found;
  }
  if (!Array.isArray(arr) || arr.length === 0) {
    throw new AppError("The JSON must contain a list of records (an array of objects).", "INVALID_FILE");
  }
  if (arr.every((r) => Array.isArray(r))) return finalize(name, "json", arr as unknown[][]);
  const objs = arr.filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r));
  if (!objs.length) throw new AppError("The JSON must contain a list of records (an array of objects).", "INVALID_FILE");
  const cols: string[] = [];
  for (const o of objs.slice(0, 2000)) for (const k of Object.keys(o)) if (!cols.includes(k)) cols.push(k);
  return finalize(name, "json", [cols, ...objs.map((o) => cols.map((c) => o[c]))]);
}

export function parseWorkbook(buf: ArrayBuffer, name: string, kind: Kind): Dataset {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "array", cellDates: true });
  } catch {
    throw new AppError("The spreadsheet is corrupt or unreadable.", "INVALID_FILE");
  }
  // use the first sheet that actually contains data
  for (const sn of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sn], { header: 1, raw: false, defval: "" });
    if (aoa.filter((r) => r.some((c) => String(c).trim())).length >= 2) return finalize(name, kind, aoa);
  }
  throw new AppError("The spreadsheet has no sheet with data.", "EMPTY_DATASET");
}

export const parseXlsxBuffer = (buf: ArrayBuffer, name = "upload.xlsx") => parseWorkbook(buf, name, "xlsx");

/** Parse pasted text (from a spreadsheet, email or notes). Detects tab/comma/semicolon automatically. */
export function parsePastedText(text: string): Dataset {
  const t = text.trim();
  if (t.startsWith("[") || t.startsWith("{")) {
    try { return { ...parseJsonText(t, "pasted-data.json"), fileType: "paste" }; } catch { /* fall through to delimited */ }
  }
  return { ...parseDelimitedText(t, "pasted-data.csv", "paste"), fileType: "paste" };
}

interface FileLike {
  name: string;
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
}

/** Validate and parse a browser/Node File. Never throws raw parser errors. */
export async function parseFile(file: FileLike): Promise<Dataset> {
  const kind = fileKind(file.name);
  if (file.size === 0) throw new AppError("The file is empty.", "EMPTY_DATASET");
  if (file.size > MAX_FILE_BYTES) {
    throw new AppError(`File is too large. The limit is ${(MAX_FILE_BYTES / 1024 / 1024).toFixed(0)} MB.`, "INVALID_FILE");
  }
  try {
    if (kind === "csv") return parseDelimitedText(await file.text(), file.name, "csv");
    if (kind === "tsv") return parseDelimitedText(await file.text(), file.name, "tsv", "\t");
    if (kind === "json") return parseJsonText(await file.text(), file.name);
    return parseWorkbook(await file.arrayBuffer(), file.name, kind);
  } catch (e) {
    if (e instanceof AppError) return Promise.reject(e);
    throw new AppError("The file could not be read safely.", "INVALID_FILE");
  }
}
