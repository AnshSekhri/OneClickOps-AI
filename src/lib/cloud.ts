import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dataset } from "@/lib/types";
import type { Workflow } from "@/lib/workflows/types";

/**
 * Cloud persistence helpers. Each dataset/workflow is a JSON document owned by the signed-in user.
 * The user id is NEVER taken from the client: it comes from the verified session (auth.uid()) via RLS.
 * Pure mapping functions are exported separately so they can be unit tested.
 */

export interface DatasetRow {
  client_id: string;
  user_id: string;
  name: string;
  file_type: string;
  row_count: number;
  columns: string[];
  rows: Dataset["rows"];
  column_map: Dataset["columnMap"];
  is_demo: boolean;
}

export function datasetToRow(d: Dataset, userId: string): DatasetRow {
  return {
    client_id: d.id,
    user_id: userId,
    name: d.name.slice(0, 200),
    file_type: d.fileType,
    row_count: d.rows.length,
    columns: d.columns,
    rows: d.rows,
    column_map: d.columnMap,
    is_demo: Boolean(d.isDemo),
  };
}

export function rowToDataset(r: Record<string, unknown>): Dataset | null {
  if (typeof r.client_id !== "string" || !Array.isArray(r.rows) || !Array.isArray(r.columns)) return null;
  return {
    id: r.client_id,
    name: String(r.name ?? "dataset"),
    fileType: (r.file_type as Dataset["fileType"]) ?? "csv",
    columns: r.columns as string[],
    rows: r.rows as Dataset["rows"],
    columnMap: (r.column_map as Dataset["columnMap"]) ?? {},
    createdAt: String(r.created_at ?? new Date().toISOString()),
    isDemo: Boolean(r.is_demo),
  };
}

const STATUS_FALLBACK = "DRAFT";

export function workflowToRow(w: Workflow, userId: string) {
  return {
    client_id: w.id,
    user_id: userId,
    title: w.title.slice(0, 300),
    objective: (w.plan?.objective ?? w.title).slice(0, 1000),
    status: w.status ?? STATUS_FALLBACK,
    result_summary: w.resultSummary ?? null,
    is_demo: w.isDemo,
    completed_at: w.completedAt ?? null,
    // The dataset rows are stored once in `datasets`; strip them from the workflow document.
    doc: { ...w, state: { ...w.state, dataset: undefined } },
  };
}

export function rowToWorkflow(r: Record<string, unknown>): Workflow | null {
  const doc = r.doc as Workflow | null;
  if (!doc || typeof doc !== "object" || typeof doc.id !== "string" || !Array.isArray(doc.steps)) return null;
  return doc;
}

export interface CloudSnapshot {
  datasets: Dataset[];
  workflows: Workflow[];
  settings: Record<string, unknown> | null;
}

export async function pullAll(sb: SupabaseClient): Promise<CloudSnapshot> {
  const [d, w, s] = await Promise.all([
    sb.from("datasets").select("client_id,name,file_type,columns,rows,column_map,is_demo,created_at").not("client_id", "is", null).order("created_at", { ascending: false }).limit(20),
    sb.from("workflows").select("client_id,doc").not("client_id", "is", null).order("created_at", { ascending: false }).limit(100),
    sb.from("user_settings").select("settings").maybeSingle(),
  ]);
  if (d.error) throw d.error;
  if (w.error) throw w.error;
  if (s.error) throw s.error;
  return {
    datasets: (d.data ?? []).map((r) => rowToDataset(r as Record<string, unknown>)).filter((x): x is Dataset => !!x),
    workflows: (w.data ?? []).map((r) => rowToWorkflow(r as Record<string, unknown>)).filter((x): x is Workflow => !!x),
    settings: (s.data?.settings as Record<string, unknown> | undefined) ?? null,
  };
}

export async function pushDataset(sb: SupabaseClient, d: Dataset, userId: string) {
  const { error } = await sb.from("datasets").upsert(datasetToRow(d, userId), { onConflict: "user_id,client_id" });
  if (error) throw error;
}

export async function deleteDataset(sb: SupabaseClient, clientId: string) {
  const { error } = await sb.from("datasets").delete().eq("client_id", clientId);
  if (error) throw error;
}

export async function pushWorkflows(sb: SupabaseClient, ws: Workflow[], userId: string) {
  if (!ws.length) return;
  const { error } = await sb.from("workflows").upsert(ws.map((w) => workflowToRow(w, userId)), { onConflict: "user_id,client_id" });
  if (error) throw error;
}

export async function deleteWorkflow(sb: SupabaseClient, clientId: string) {
  const { error } = await sb.from("workflows").delete().eq("client_id", clientId);
  if (error) throw error;
}

export async function pushSettings(sb: SupabaseClient, settings: unknown, userId: string) {
  const { error } = await sb.from("user_settings").upsert({ user_id: userId, settings, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
}

export async function deleteEverything(sb: SupabaseClient, userId: string) {
  await Promise.all([
    sb.from("workflows").delete().eq("user_id", userId),
    sb.from("datasets").delete().eq("user_id", userId),
    sb.from("user_settings").delete().eq("user_id", userId),
  ]);
}
