import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseCsvText, parseFile, parseJsonText, parsePastedText, pickHeaderIndex } from "@/lib/data/parse";
import { detectColumns } from "@/lib/data/columns";
import { profileDataset } from "@/lib/data/profile";
import { analyzeMetrics, findInactive, parseDate, parseNumber } from "@/lib/tools/analytics";
import { detectDuplicates } from "@/lib/tools/dedupe";
import { draftEmail, missingProfileFields } from "@/lib/tools/email";
import { assessQuality } from "@/lib/tools/quality";
import { planDeterministic } from "@/lib/workflows/planner-fallback";
import { createWorkflow, executeWorkflow } from "@/lib/workflows/executor";
import { exportAnalysisCsv, exportEmailDraftsCsv, exportInactiveCsv } from "@/lib/tools/export";
import { demoDataset } from "./helpers";

const salesDemo = () => parseCsvText(readFileSync(path.resolve(__dirname, "../public/demo/sample-sales.csv"), "utf8"), "sample-sales.csv");

const MESSY = `Acme Retail Co - Q3 export
Generated 2026-10-02,,,,,,,
Order ID,Order Date,Customer,Email,Region,Product,Qty,Total
A-1001,2026-07-03,Brightside Dental,hello@brightside.example,West,Starter Plan,2,"$1,200.00"
A-1002,07/05/2026,Northwind Cafe,orders@northwind.example,west ,Pro Plan,1,"$2,400.00"
A-1003,2026-07-09,Lumen Studio,team@lumen.example,East,Pro Plan,3,"$7,200.00"
A-1003,2026-07-09,Lumen Studio,team@lumen.example,East,Pro Plan,3,"$7,200.00"
A-1004,2026-08-01,Harbor Logistics,ops@harbor.example,South,Enterprise,1,"$18,000.00"
A-1005,2026-08-14,Brightside Dental,hello@brightside.example,West,Starter Plan,1,($600.00)
A-1006,08/20/2026,Orchid Health,,East,Pro Plan,2,"$4,800.00"`;

describe("real-world messy exports", () => {
  it("skips title rows above the header", () => {
    const ds = parseCsvText(MESSY);
    expect(ds.columns).toEqual(["Order ID", "Order Date", "Customer", "Email", "Region", "Product", "Qty", "Total"]);
    expect(ds.rows).toHaveLength(7);
    expect(pickHeaderIndex([["Title"], ["a", "b", "c"], ["1", "2", "3"]])).toBe(1);
  });
  it("recognizes sales columns", () => {
    const m = parseCsvText(MESSY).columnMap;
    expect(m).toMatchObject({ id: "Order ID", date: "Order Date", amount: "Total", region: "Region", product: "Product", email: "Email", quantity: "Qty", name: "Customer" });
  });
  it("detects identical duplicate order lines but not repeated IDs with different content", () => {
    const ds = parseCsvText(MESSY);
    const d = detectDuplicates(ds.rows, ds.columnMap);
    expect(d.groups).toHaveLength(1);
    expect(d.groups[0].reasons.join()).toMatch(/Identical row/);
  });
  it("does not report 100% quality for unrecognized data", () => {
    const ds = parseCsvText("foo,bar\n1,2\n3,4");
    expect(assessQuality(ds).score).toBeLessThanOrEqual(40);
    expect(assessQuality(ds).issues.join()).toMatch(/not recognized|None of the columns/i);
    expect(profileDataset(ds).kind).toBe("generic");
  });
});

describe("more input formats", () => {
  it("parses JSON arrays, wrapped records and NDJSON", () => {
    expect(parseJsonText('[{"Email":"a@b.example","Amount":5},{"Email":"c@d.example","Amount":7,"Extra":"x"}]').columns).toEqual(["Email", "Amount", "Extra"]);
    expect(parseJsonText('{"data":[{"a":1},{"a":2}]}').rows).toHaveLength(2);
    expect(parseJsonText('{"a":1}\n{"a":2}').rows).toHaveLength(2);
    expect(() => parseJsonText("{not json")).toThrow(/not valid JSON/);
    expect(() => parseJsonText('{"a":1}')).toThrow(/list of records/);
  });
  it("parses TSV and pasted spreadsheet text", async () => {
    const f = { name: "x.tsv", size: 30, text: async () => "Name\tEmail\nAnn\tann@x.example", arrayBuffer: async () => new ArrayBuffer(0) };
    const ds = await parseFile(f);
    expect(ds.columns).toEqual(["Name", "Email"]);
    expect(ds.fileType).toBe("tsv");
    expect(parsePastedText("Name;Email\nAnn;ann@x.example").columns).toEqual(["Name", "Email"]);
    expect(parsePastedText('[{"Name":"Ann"}]').fileType).toBe("paste");
  });
  it("accepts XLS/ODS/TXT extensions and rejects others", async () => {
    await expect(parseFile({ name: "x.pdf", size: 5, text: async () => "", arrayBuffer: async () => new ArrayBuffer(1) })).rejects.toMatchObject({ code: "UNSUPPORTED_FORMAT" });
    const txt = await parseFile({ name: "x.txt", size: 20, text: async () => "A,B\n1,2", arrayBuffer: async () => new ArrayBuffer(0) });
    expect(txt.rows).toHaveLength(1);
  });
});

describe("parsing numbers and dates", () => {
  it("handles currency, parentheses and negatives", () => {
    expect(parseNumber("$1,234.50")).toBe(1234.5);
    expect(parseNumber("($600.00)")).toBe(-600);
    expect(parseNumber("-5")).toBe(-5);
    expect(parseNumber("12%")).toBe(12);
    expect(parseNumber("n/a")).toBeNull();
    expect(parseNumber("")).toBeNull();
  });
  it("handles ISO, US and day-first dates", () => {
    expect(parseDate("2026-07-03")?.toISOString().slice(0, 10)).toBe("2026-07-03");
    expect(parseDate("07/05/2026")?.toISOString().slice(0, 10)).toBe("2026-07-05");
    expect(parseDate("25/12/2026")?.toISOString().slice(0, 10)).toBe("2026-12-25");
    expect(parseDate("garbage")).toBeNull();
    expect(parseDate("2026-13-45")).toBeNull();
  });
});

describe("sales analytics", () => {
  const ds = parseCsvText(MESSY);
  const a = analyzeMetrics(ds.rows, ds.columnMap);
  it("computes net totals with refunds/negatives handled and values normalized", () => {
    expect(a.measure).toBe("Total");
    expect(a.currency).toBe("$");
    expect(a.count).toBe(7);
    expect(a.total).toBe(1200 + 2400 + 7200 + 7200 + 18000 - 600 + 4800);
  });
  it("merges region spelling variants and ranks segments", () => {
    const region = a.breakdowns.find((b) => b.dimension === "Region")!;
    expect(region.rows.map((r) => r.key.toLowerCase())).toContain("west");
    expect(region.rows.filter((r) => r.key.toLowerCase() === "west")).toHaveLength(1);
    expect(a.insights.some((i) => /leads by region/i.test(i.found))).toBe(true);
  });
  it("builds a monthly trend", () => {
    expect(a.trend.map((t) => t.period)).toEqual(["2026-07", "2026-08"]);
  });
  it("separates refunded/cancelled and flags outliers on the demo sales data", () => {
    const s = salesDemo();
    const r = analyzeMetrics(s.rows, s.columnMap);
    expect(r.excluded?.count).toBeGreaterThan(5);
    expect(r.outliers[0]?.value).toBe(95000);
    expect(r.breakdowns.map((b) => b.dimension)).toEqual(expect.arrayContaining(["Region", "Product"]));
    expect(r.trend.length).toBeGreaterThanOrEqual(9);
    expect(exportAnalysisCsv(r, "s").content).toContain("Monthly trend");
  });
  it("falls back to counts without an amount column", () => {
    const d = parseCsvText("Name,Region\nA,East\nB,East\nC,West");
    const r = analyzeMetrics(d.rows, d.columnMap);
    expect(r.measure).toBeNull();
    expect(r.count).toBe(3);
  });
});

describe("inactive customers", () => {
  it("uses a last-activity column relative to a given date", () => {
    const ds = parseCsvText("Name,Email,Last Contacted\nAnn,a@x.example,2026-01-01\nBob,b@x.example,2026-10-20\nCy,c@x.example,");
    const r = findInactive(ds.rows, ds.columnMap, { days: 90, asOf: new Date("2026-11-01") });
    expect(r.inactive.map((x) => x.name)).toEqual(["Ann"]);
    expect(r.undated).toBe(1);
    expect(exportInactiveCsv(r, "x").content).toContain("days_inactive");
  });
  it("derives last purchase per customer from transactions", () => {
    const ds = salesDemo();
    const r = findInactive(ds.rows, ds.columnMap, { days: 120, asOf: new Date("2026-11-01") });
    expect(r.dateColumn).toBe("Order Date");
    expect(r.inactive.length).toBeGreaterThan(0);
    expect(r.inactive[0].value).not.toBeNull();
  });
});

describe("dataset profiling explains the data", () => {
  it("identifies leads, sales and customers", () => {
    expect(profileDataset(demoDataset()).kind).toBe("leads");
    const s = profileDataset(salesDemo());
    expect(s.kind).toBe("sales");
    expect(s.helps.length).toBeGreaterThan(2);
    expect(s.suggestedTasks[0].request).toMatch(/sales performance/i);
    expect(profileDataset(parseCsvText("Name,Email,Last Purchase\nA,a@x.example,2026-01-01")).kind).toBe("customers");
  });
  it("column detection is case/format tolerant", () => {
    expect(detectColumns(["E-mail Address", "Order Total", "Sales Region", "Last Order Date"])).toMatchObject({ email: "E-mail Address", lastActivity: "Last Order Date" });
  });
});

describe("business-ready email drafts", () => {
  const ds = parseCsvText("Name,Email,Company,Industry\nAnn Lee,ann@acme.example,Acme,Dental");
  const lead = { rowIndex: 0, name: "Ann Lee", company: "Acme", email: "ann@acme.example" };
  it("uses the business profile and never invents a pitch without one", () => {
    const plain = draftEmail(lead, ds.rows[0], ds.columnMap);
    expect(plain.body).toContain("[Your name]");
    expect(plain.body).not.toMatch(/streamlin/i);
    expect(missingProfileFields()).toEqual(["your name", "your company", "what you offer"]);
    const withP = draftEmail(lead, ds.rows[0], ds.columnMap, { senderName: "Sam Rivera", company: "BrightBooks", offer: "help dental clinics fill empty appointment slots", callToAction: "Free for a quick call on Thursday?" });
    expect(withP.body).toContain("Sam Rivera");
    expect(withP.body).toContain("BrightBooks");
    expect(withP.body).toContain("help dental clinics fill empty appointment slots");
    expect(withP.body).toContain("Free for a quick call on Thursday?");
    expect(withP.body).not.toContain("[Your name]");
  });
  it("re-engagement drafts cite real inactivity and export for mail merge", () => {
    const d = draftEmail(lead, ds.rows[0], ds.columnMap, undefined, { daysInactive: 200 });
    expect(d.body).toMatch(/about 7 months/);
    expect(exportEmailDraftsCsv([d], "x").content.split(/\r?\n/)[0]).toBe("to,name,company,subject,body");
  });
});

describe("new workflows end to end", () => {
  const run = async (req: string, ds = salesDemo()) => {
    const plan = planDeterministic(req, true);
    return { plan, out: await executeWorkflow(createWorkflow({ request: req, plan, isDemo: true }), ds, { onUpdate: () => {}, requestApproval: async () => true }) };
  };
  it("sales performance by region (previously unsupported)", async () => {
    const { plan, out } = await run("Create a report showing sales performance by region and product, with the monthly trend.");
    expect(plan.supported).toBe(true);
    expect(plan.steps.map((s) => s.tool)).toEqual(["read_dataset", "analyze_metrics", "generate_report"]);
    expect(out.status).toBe("COMPLETED");
    expect(out.state.profile?.kind).toBe("sales");
    expect(out.state.report?.metrics.some((m) => /Net total/i.test(m.label))).toBe(true);
    expect(out.state.report?.insights.length).toBeGreaterThan(1);
  });
  it("win back inactive customers with re-engagement drafts", async () => {
    const { plan, out } = await run("Find customers who have not purchased in the last 90 days and draft re-engagement emails.");
    expect(plan.steps.map((s) => s.tool)).toEqual(["read_dataset", "find_inactive", "draft_followups", "generate_report"]);
    expect(out.status).toBe("COMPLETED");
    expect(out.state.inactive!.inactive.length).toBeGreaterThan(0);
    expect(out.state.drafts!.length).toBeGreaterThan(0);
    expect(out.state.drafts![0].body).toMatch(/since we last connected/);
  });
  it("fails clearly when there is no date column", async () => {
    const ds = parseCsvText("Name,Email\nAnn,ann@x.example");
    const { out } = await run("Find inactive customers for 90 days", ds);
    expect(out.steps.find((s) => s.tool === "find_inactive")?.status).toBe("failed");
    expect(out.steps.find((s) => s.tool === "find_inactive")?.error).toMatch(/date|last-activity/i);
  });
});

describe("fixes found during manual business review", () => {
  it("shows a clean, merged region label (not the first lowercase variant)", () => {
    const ds = parseCsvText("Order ID,Total,Region\n1,10,south \n2,20,South\n3,30,South\n4,5,East");
    const region = analyzeMetrics(ds.rows, ds.columnMap).breakdowns.find((b) => b.dimension === "Region")!;
    expect(region.rows.map((r) => r.key)).toContain("South");
    expect(region.rows.map((r) => r.key)).not.toContain("south");
  });
  it("greets a company as a team, not by its first word", () => {
    const ds = parseCsvText("Customer,Email\nAtlas Logistics,ops@atlas.example");
    const d = draftEmail({ rowIndex: 0, name: "Atlas Logistics", company: "", email: "ops@atlas.example" }, ds.rows[0], ds.columnMap);
    expect(d.body.startsWith("Hello Atlas Logistics team,")).toBe(true);
    expect(d.subject).toContain("Atlas Logistics");
  });
  it("quality score reflects duplicates even if the duplicate tool did not run", async () => {
    const ds = salesDemo();
    const plan = planDeterministic("Create a report showing sales performance by region", true);
    const out = await executeWorkflow(createWorkflow({ request: "x", plan, isDemo: true }), ds, { onUpdate: () => {}, requestApproval: async () => true });
    expect(out.state.duplicates).toBeUndefined();
    expect(out.state.report!.dataQuality.issues.join()).toMatch(/duplicate/i);
  });
});
