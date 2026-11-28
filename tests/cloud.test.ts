import { describe, expect, it } from "vitest";
import { datasetToRow, rowToDataset, rowToWorkflow, workflowToRow } from "@/lib/cloud";
import { createWorkflow } from "@/lib/workflows/executor";
import { planDeterministic } from "@/lib/workflows/planner-fallback";
import { demoDataset } from "./helpers";

describe("cloud mapping", () => {
  it("round-trips a dataset and always scopes it to the supplied user", () => {
    const ds = demoDataset();
    const row = datasetToRow(ds, "user-1");
    expect(row.user_id).toBe("user-1");
    expect(row.client_id).toBe(ds.id);
    expect(row.row_count).toBe(ds.rows.length);
    const back = rowToDataset({ ...row, created_at: "2026-01-01T00:00:00Z" });
    expect(back?.rows).toEqual(ds.rows);
    expect(back?.columnMap).toEqual(ds.columnMap);
  });
  it("strips dataset rows from the stored workflow document and round-trips it", () => {
    const wf = createWorkflow({ request: "Find duplicate records", plan: planDeterministic("Find duplicate records", true), isDemo: true });
    wf.state.dataset = demoDataset();
    const row = workflowToRow(wf, "user-1");
    expect(JSON.stringify(row.doc)).not.toContain("Contact Name");
    expect(row.user_id).toBe("user-1");
    expect(row.status).toBe("PLAN_READY");
    expect(rowToWorkflow({ doc: row.doc })?.id).toBe(wf.id);
  });
  it("rejects malformed rows from the cloud instead of trusting them", () => {
    expect(rowToDataset({ client_id: 5, rows: "x" })).toBeNull();
    expect(rowToWorkflow({ doc: { id: 1 } })).toBeNull();
    expect(rowToWorkflow({ doc: null })).toBeNull();
  });
});
