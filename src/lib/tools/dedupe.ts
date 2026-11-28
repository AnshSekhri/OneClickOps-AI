import type { DedupeConfig, DuplicateGroup, DuplicateResult, ColumnMap, Row } from "@/lib/types";
import { fullName, getCell } from "@/lib/data/columns";
import { normalizeEmail } from "./clean";

export const DEFAULT_DEDUPE: DedupeConfig = { id: true, email: true, phone: true, fuzzyName: true, threshold: 0.88 };

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export function similarity(a: string, b: string): number {
  const x = a.toLowerCase().trim();
  const y = b.toLowerCase().trim();
  if (!x || !y) return 0;
  return 1 - levenshtein(x, y) / Math.max(x.length, y.length);
}

const phoneKey = (s: string) => {
  const d = s.replace(/\D/g, "");
  return d.length >= 7 ? d.slice(-10) : "";
};
const companyKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(inc|llc|ltd|corp|co|gmbh|plc)$/, "");
const domainOf = (email: string) => (email.includes("@") ? email.split("@")[1] : "");

class UnionFind {
  parent: number[];
  constructor(n: number) { this.parent = Array.from({ length: n }, (_, i) => i); }
  find(x: number): number {
    while (this.parent[x] !== x) { this.parent[x] = this.parent[this.parent[x]]; x = this.parent[x]; }
    return x;
  }
  union(a: number, b: number) { this.parent[this.find(a)] = this.find(b); }
}

function completeness(row: Row): number {
  return Object.values(row).filter((v) => v && v.trim()).length;
}

/**
 * Identify duplicate groups. Never deletes anything - it only reports groups, reasons,
 * and a recommended record to keep (most complete; earliest on ties).
 */
export function detectDuplicates(
  rows: Row[],
  map: ColumnMap,
  config: Partial<DedupeConfig> = {},
): DuplicateResult {
  // In transaction data (amount + order id/date) the same customer legitimately appears many times,
  // so only identical rows count as duplicates unless the caller explicitly asks for contact matching.
  const transactional = Boolean(map.amount && (map.id || map.date));
  const cfg: DedupeConfig = { ...DEFAULT_DEDUPE, ...(transactional ? { email: false, phone: false, fuzzyName: false } : {}), ...config };
  const uf = new UnionFind(rows.length);
  const reasonsByRoot = new Map<number, Set<string>>();
  const pairReasons: { a: number; b: number; reason: string }[] = [];

  const link = (a: number, b: number, reason: string) => { uf.union(a, b); pairReasons.push({ a, b, reason }); };

  const bucket = (keyFn: (r: Row) => string, reason: (k: string) => string) => {
    const seen = new Map<string, number>();
    rows.forEach((r, i) => {
      const k = keyFn(r);
      if (!k) return;
      const first = seen.get(k);
      if (first === undefined) seen.set(k, i);
      else link(first, i, reason(k));
    });
  };

  if (cfg.id) {
    // Identical rows (same ID, or simply every field the same) are exact duplicates. Same ID with different content is NOT merged:
    // order IDs legitimately repeat across line items.
    const sig = (r: Row) => Object.values(r).map((v) => (v ?? "").trim().toLowerCase().replace(/\s+/g, " ")).join("");
    const filled = (r: Row) => Object.values(r).filter((v) => (v ?? "").trim()).length;
    bucket((r) => (filled(r) >= 3 ? sig(r) : ""), () => (map.id ? "Identical row (same record ID and every other field)" : "Identical row (every field matches)"));
  }
  if (cfg.email && map.email) bucket((r) => normalizeEmail(getCell(r, map.email)), (k) => `Same email (${k})`);
  if (cfg.phone && map.phone) bucket((r) => phoneKey(getCell(r, map.phone)), () => "Same phone number");

  if (cfg.fuzzyName && (map.name || map.firstName)) {
    const names = rows.map((r) => fullName(r, map).toLowerCase().replace(/[^a-z\s]/g, "").replace(/\s+/g, " ").trim());
    const comps = rows.map((r) => companyKey(getCell(r, map.company)));
    const doms = rows.map((r) => domainOf(normalizeEmail(getCell(r, map.email))));
    // Block by first letter of name to keep this ~O(n^2/26); safe for MVP row limits.
    const blocks = new Map<string, number[]>();
    names.forEach((n, i) => { if (n.length >= 3) { const k = n[0]; (blocks.get(k) ?? blocks.set(k, []).get(k)!).push(i); } });
    for (const idxs of blocks.values()) {
      for (let x = 0; x < idxs.length; x++) {
        for (let y = x + 1; y < idxs.length; y++) {
          const a = idxs[x], b = idxs[y];
          if (uf.find(a) === uf.find(b)) continue;
          // Require corroboration (same company or same email domain) to avoid false positives.
          const sameCompany = comps[a] && comps[a] === comps[b];
          const sameDomain = doms[a] && doms[a] === doms[b] && !/^(gmail|yahoo|outlook|hotmail|icloud)\./.test(doms[a]);
          if (!sameCompany && !sameDomain) continue;
          const sim = similarity(names[a], names[b]);
          if (sim >= cfg.threshold) {
            link(a, b, `Similar name "${names[a]}" ~ "${names[b]}" (${Math.round(sim * 100)}%) at ${sameCompany ? "same company" : "same email domain"}`);
          }
        }
      }
    }
  }

  for (const p of pairReasons) {
    const root = uf.find(p.a);
    (reasonsByRoot.get(root) ?? reasonsByRoot.set(root, new Set()).get(root)!).add(p.reason);
  }

  const members = new Map<number, number[]>();
  rows.forEach((_, i) => {
    const r = uf.find(i);
    (members.get(r) ?? members.set(r, []).get(r)!).push(i);
  });

  const groups: DuplicateGroup[] = [];
  let n = 1;
  for (const [root, idxs] of members) {
    if (idxs.length < 2) continue;
    const ranked = [...idxs].sort((a, b) => completeness(rows[b]) - completeness(rows[a]) || a - b);
    const keep = ranked[0];
    const cmp = completeness(rows[keep]);
    groups.push({
      id: `dup_${n++}`,
      rowIndexes: idxs,
      reasons: [...(reasonsByRoot.get(root) ?? [])],
      keep,
      keepReason: `Row ${keep + 1} is the most complete record (${cmp} populated fields)${idxs.some((i) => i !== keep && completeness(rows[i]) === cmp) ? "; earliest row wins ties" : ""}.`,
    });
  }
  groups.sort((a, b) => a.rowIndexes[0] - b.rowIndexes[0]);
  return {
    groups,
    duplicateRowCount: groups.reduce((s, g) => s + g.rowIndexes.length - 1, 0),
    config: cfg,
  };
}
