import { describe, expect, it } from "vitest";
import { parseCsvText } from "@/lib/data/parse";
import { detectDuplicates, similarity } from "@/lib/tools/dedupe";
import { scoreLead, scoreLeads, parseCompanySize, categoryFor } from "@/lib/tools/scoring";
import { cleanDataset, normalizePhone, normalizeEmail, standardizeCase, standardizeCountry, standardizeCompany } from "@/lib/tools/clean";
import { draftFollowups } from "@/lib/tools/email";
import { exportLeadScoresCsv, exportCleanedCsv } from "@/lib/tools/export";
import { assessQuality } from "@/lib/tools/quality";
import { demoDataset } from "./helpers";

const csv = `Contact Name,Email,Phone,Company,Industry,Company Size,Lead Source,Engagement Level,Website,Job Title
Ann Lee,ann@acme.example,(555) 111-2222,Acme Inc,Software,201-500,Referral,High,https://acme.example,CEO
ANN LEE,ANN@ACME.EXAMPLE,,acme inc,Software,201-500,Referral,High,,
Bob Stone,bob@other.example,555.111.2222,Other LLC,Retail,1-10,Cold Outreach,Low,,Analyst
Jon Smith,jon@beta.example,,Beta Co,Fintech,51-200,Webinar,Medium,https://beta.example,Director of Sales
John Smith,john.smith@beta.example,,Beta Co,Fintech,51-200,Webinar,Medium,,
Zed Zed,,,,,,,,,`;

describe("duplicate detection", () => {
  const ds = parseCsvText(csv);
  const res = detectDuplicates(ds.rows, ds.columnMap);
  it("groups exact email duplicates (case-insensitive)", () => {
    const g = res.groups.find((x) => x.rowIndexes.includes(0));
    expect(g?.rowIndexes).toContain(1);
    expect(g?.reasons.join()).toMatch(/Same email/);
  });
  it("recommends keeping the most complete record and never deletes", () => {
    const g = res.groups.find((x) => x.rowIndexes.includes(0))!;
    expect(g.keep).toBe(0);
    expect(ds.rows).toHaveLength(6);
  });
  it("matches by phone digits across formats", () => {
    const g = res.groups.find((x) => x.rowIndexes.includes(2));
    expect(g?.rowIndexes).toEqual(expect.arrayContaining([0, 2]));
  });
  it("uses fuzzy names only with corroboration", () => {
    const withFuzzy = res.groups.find((g) => g.rowIndexes.includes(3) && g.rowIndexes.includes(4));
    expect(withFuzzy).toBeTruthy();
    const off = detectDuplicates(ds.rows, ds.columnMap, { fuzzyName: false });
    expect(off.groups.find((g) => g.rowIndexes.includes(3) && g.rowIndexes.includes(4))).toBeUndefined();
  });
  it("similarity is sane", () => {
    expect(similarity("john smith", "jon smith")).toBeGreaterThan(0.88);
    expect(similarity("john smith", "mary jones")).toBeLessThan(0.5);
  });
  it("finds duplicates in the demo dataset", () => {
    const d = demoDataset();
    expect(detectDuplicates(d.rows, d.columnMap).groups.length).toBeGreaterThanOrEqual(8);
  });
});

describe("lead scoring", () => {
  const ds = parseCsvText(csv);
  it("is deterministic and explainable", () => {
    const a = scoreLead(ds.rows[0], 0, ds.columnMap);
    const b = scoreLead(ds.rows[0], 0, ds.columnMap);
    expect(a).toEqual(b);
    expect(a.score).toBeGreaterThan(80);
    expect(a.category).toBe("Hot");
    expect(a.factors.length).toBe(7);
    expect(a.explanation).toMatch(/Score \d+\/100/);
  });
  it("reports missing info and next action", () => {
    const z = scoreLead(ds.rows[5], 5, ds.columnMap);
    expect(z.category).toBe("Cold");
    expect(z.missing).toContain("email");
    expect(z.nextAction).toMatch(/email/i);
  });
  it("ranks descending", () => {
    const r = scoreLeads(ds.rows, ds.columnMap);
    for (let i = 1; i < r.length; i++) expect(r[i - 1].score).toBeGreaterThanOrEqual(r[i].score);
  });
  it("parses sizes and categories", () => {
    expect(parseCompanySize("51-200")).toBe(126);
    expect(parseCompanySize("1000+")).toBe(1000);
    expect(parseCompanySize("Enterprise")).toBe(1000);
    expect(parseCompanySize("")).toBeNull();
    expect(categoryFor(75)).toBe("Hot");
    expect(categoryFor(10)).toBe("Cold");
  });
});

describe("data cleaning", () => {
  it("normalizes primitives", () => {
    expect(normalizePhone("555.111.2222")).toBe("(555) 111-2222");
    expect(normalizePhone("1-555-111-2222")).toBe("+1 (555) 111-2222");
    expect(normalizePhone("+44 20 7946 0958")).toBe("+442079460958");
    expect(normalizePhone("abc")).toBe("abc");
    expect(normalizeEmail("  ANN@X.Example ")).toBe("ann@x.example");
    expect(standardizeCase("ANN LEE")).toBe("Ann Lee");
    expect(standardizeCase("Ann McLean")).toBe("Ann McLean");
    expect(standardizeCountry("USA")).toBe("United States");
    expect(standardizeCompany("  acme   incorporated")).toBe("Acme Inc.");
  });
  it("preserves the original and logs every change", () => {
    const ds = parseCsvText(csv);
    const snapshot = JSON.stringify(ds.rows);
    const res = cleanDataset(ds);
    expect(JSON.stringify(ds.rows)).toBe(snapshot);
    expect(res.rows[1]["Contact Name"]).toBe("Ann Lee");
    expect(res.rows[1].Email).toBe("ann@acme.example");
    expect(res.changes.some((c) => c.row === 1 && c.column === "Email" && c.after === "ann@acme.example")).toBe(true);
    expect(res.missingByColumn["Email"]).toBe(1);
  });
  it("flags invalid emails without altering them", () => {
    const ds = parseCsvText("Name,Email\nA,not-an-email\nB,b@x.example");
    const res = cleanDataset(ds);
    expect(res.invalidEmails).toEqual([{ row: 0, value: "not-an-email" }]);
    expect(res.rows[0].Email).toBe("not-an-email");
  });
});

describe("email drafts and exports", () => {
  const ds = parseCsvText(csv);
  const scores = scoreLeads(ds.rows, ds.columnMap);
  it("drafts only from available data and never invents facts", () => {
    const drafts = draftFollowups(scores, ds.rows, ds.columnMap, { top: 3 });
    expect(drafts.length).toBeLessThanOrEqual(3);
    for (const d of drafts) {
      expect(d.subject.length).toBeGreaterThan(5);
      expect(d.body).toMatch(/call/i);
      expect(d.to).toMatch(/@/);
    }
  });
  it("skips leads without email and honors exclusions", () => {
    const all = draftFollowups(scores, ds.rows, ds.columnMap, { top: 50 });
    expect(all.every((d) => d.to)).toBe(true);
    const ex = draftFollowups(scores, ds.rows, ds.columnMap, { top: 50, excludeRows: new Set([0]) });
    expect(ex.some((d) => d.rowIndex === 0)).toBe(false);
  });
  it("exports CSVs with meaningful names and neutralizes formulas", () => {
    const f = exportLeadScoresCsv(scores, "my leads.csv");
    expect(f.filename).toMatch(/^my-leads-lead-scores-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(f.content.split("\n")[0]).toContain("recommended_next_action");
    const bad = parseCsvText("Name,Email\n=cmd|' /C calc'!A0,a@b.example");
    const out = exportCleanedCsv(cleanDataset(bad), "x");
    expect(out.content).toContain("'=cmd");
  });
  it("computes a transparent quality score", () => {
    const q = assessQuality(ds);
    expect(q.score).toBeGreaterThan(0);
    expect(q.score).toBeLessThanOrEqual(100);
    expect(q.columns).toHaveLength(ds.columns.length);
  });
});
