import type { ChangeLogEntry, CleanResult, ColumnMap, Dataset, Row } from "@/lib/types";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const COUNTRY_MAP: Record<string, string> = {
  us: "United States", usa: "United States", "u.s.": "United States", "u.s.a.": "United States",
  "united states of america": "United States", america: "United States", "united states": "United States",
  uk: "United Kingdom", "u.k.": "United Kingdom", "great britain": "United Kingdom", england: "United Kingdom",
  "united kingdom": "United Kingdom", gb: "United Kingdom",
  ca: "Canada", canada: "Canada", de: "Germany", deutschland: "Germany", germany: "Germany",
  fr: "France", france: "France", in: "India", india: "India", au: "Australia", australia: "Australia",
  nl: "Netherlands", holland: "Netherlands", netherlands: "Netherlands", sg: "Singapore", singapore: "Singapore",
  ae: "United Arab Emirates", uae: "United Arab Emirates", "united arab emirates": "United Arab Emirates",
  es: "Spain", spain: "Spain", br: "Brazil", brazil: "Brazil", brasil: "Brazil",
};

const SUFFIX_MAP: Record<string, string> = {
  inc: "Inc.", incorporated: "Inc.", llc: "LLC", ltd: "Ltd.", limited: "Ltd.", corp: "Corp.",
  corporation: "Corp.", co: "Co.", gmbh: "GmbH", plc: "PLC", llp: "LLP", pty: "Pty",
};

const LOWER_WORDS = new Set(["of", "and", "the", "de", "van", "von", "da", "di", "la", "le", "for"]);

export function normalizeWhitespace(s: string): string {
  return s.replace(/[ ​]/g, " ").replace(/\s+/g, " ").trim();
}

/** Title-case only when the value is entirely upper- or lower-case; mixed case is preserved. */
export function standardizeCase(s: string): string {
  if (!s) return s;
  if (s !== s.toUpperCase() && s !== s.toLowerCase()) return s;
  return s
    .toLowerCase()
    .split(" ")
    .map((w, i) => {
      if (i > 0 && LOWER_WORDS.has(w)) return w;
      return w.replace(/(^|[-'])([a-z])/g, (_m, p, c: string) => p + c.toUpperCase());
    })
    .join(" ");
}

export function normalizeEmail(s: string): string {
  return normalizeWhitespace(s).toLowerCase().replace(/^mailto:/, "");
}

/** Standardize phone numbers. 10-digit and 11-digit (leading 1) numbers become US format; others keep +digits. */
export function normalizePhone(s: string): string {
  const raw = normalizeWhitespace(s);
  if (!raw) return raw;
  const ext = raw.match(/(?:ext\.?|x)\s*(\d{1,6})\s*$/i);
  const base = ext ? raw.slice(0, ext.index) : raw;
  const hasPlus = base.trim().startsWith("+");
  const digits = base.replace(/\D/g, "");
  if (digits.length < 7) return raw; // not confidently a phone number
  const suffix = ext ? ` x${ext[1]}` : "";
  if (digits.length === 10) return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}${suffix}`;
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}${suffix}`;
  }
  if (digits.length <= 15) return `${hasPlus || digits.length > 11 ? "+" : ""}${digits}${suffix}`;
  return raw;
}

export function standardizeCountry(s: string): string {
  const key = normalizeWhitespace(s).toLowerCase();
  return COUNTRY_MAP[key] ?? s;
}

export function standardizeCompany(s: string): string {
  s = normalizeWhitespace(s);
  if (!s) return s;
  const cased = standardizeCase(s);
  return cased
    .split(" ")
    .map((w) => {
      const key = w.toLowerCase().replace(/[.,]/g, "");
      const hasTrailingComma = w.endsWith(",");
      return SUFFIX_MAP[key] ? SUFFIX_MAP[key] + (hasTrailingComma ? "," : "") : w;
    })
    .join(" ")
    .replace(/,$/, "");
}

function roleOf(col: string, map: ColumnMap): keyof ColumnMap | undefined {
  return (Object.keys(map) as (keyof ColumnMap)[]).find((k) => map[k] === col);
}

const NAME_ROLES = new Set(["name", "firstName", "lastName"]);

/** Pure function: never mutates the input dataset. Returns a cleaned copy plus a change log. */
export function cleanDataset(ds: Pick<Dataset, "columns" | "rows" | "columnMap">): CleanResult {
  const changes: ChangeLogEntry[] = [];
  const invalidEmails: { row: number; value: string }[] = [];
  const missingByColumn: Record<string, number> = Object.fromEntries(ds.columns.map((c) => [c, 0]));

  const rows: Row[] = ds.rows.map((orig, i) => {
    const out: Row = {};
    for (const col of ds.columns) {
      const before = orig[col] ?? "";
      let v = normalizeWhitespace(before);
      let rule = v !== before ? "Normalize whitespace" : "";
      const role = roleOf(col, ds.columnMap);
      const apply = (next: string, r: string) => {
        if (next !== v) { v = next; rule = rule && rule !== r ? `${rule}; ${r}` : r; }
      };
      if (v) {
        if (role === "email") apply(normalizeEmail(v), "Normalize email");
        else if (role === "phone") apply(normalizePhone(v), "Standardize phone");
        else if (role === "country") apply(standardizeCountry(v), "Standardize country");
        else if (role === "company") apply(standardizeCompany(v), "Standardize company name");
        else if (role && NAME_ROLES.has(role)) apply(standardizeCase(v), "Standardize capitalization");
        else if (role === "website") apply(v.toLowerCase().replace(/\/+$/, ""), "Normalize website");
      }
      if (v !== before) changes.push({ row: i, column: col, before, after: v, rule: rule || "Normalize" });
      if (!v) missingByColumn[col]++;
      if (role === "email" && v && !EMAIL_RE.test(v)) invalidEmails.push({ row: i, value: v });
      out[col] = v;
    }
    return out;
  });

  return { columns: [...ds.columns], rows, changes, invalidEmails, missingByColumn };
}
