"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import type { ColumnMap, Dataset } from "@/lib/types";
import type { Workflow } from "@/lib/workflows/types";
import { kvGet, kvSet, kvClear } from "@/lib/storage";
import { parseCsvText } from "@/lib/data/parse";
import { DEFAULT_MINUTES } from "@/lib/metrics";
import { DEFAULT_SCORING, type ScoringConfig } from "@/lib/tools/scoring";
import type { SenderProfile } from "@/lib/tools/email";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { deleteDataset, deleteEverything, deleteWorkflow, pullAll, pushDataset, pushSettings, pushWorkflows } from "@/lib/cloud";

export interface Settings {
  minutes: Record<string, number>;
  scoring: { weights: ScoringConfig["weights"]; targetIndustries: string[] };
  profile: SenderProfile & { businessName?: string };
}
export const DEFAULT_SETTINGS: Settings = {
  minutes: DEFAULT_MINUTES,
  scoring: { weights: DEFAULT_SCORING.weights, targetIndustries: DEFAULT_SCORING.targetIndustries },
  profile: {},
};

export type DemoKind = "leads" | "sales";
export const DEMO_FILES: Record<DemoKind, { file: string; label: string }> = {
  leads: { file: "sample-leads.csv", label: "Sample leads (150 contacts)" },
  sales: { file: "sample-sales.csv", label: "Sample sales orders (400+ orders)" },
};

export type CloudStatus = "off" | "idle" | "syncing" | "synced" | "error";

interface Ctx {
  ready: boolean;
  datasets: Dataset[];
  workflows: Workflow[];
  settings: Settings;
  // auth + cloud
  cloudAvailable: boolean;
  authReady: boolean;
  user: { id: string; email: string } | null;
  cloudStatus: CloudStatus;
  cloudError?: string;
  signOut: () => Promise<void>;
  addDataset: (d: Dataset) => void;
  removeDataset: (id: string) => void;
  updateColumnMap: (id: string, map: ColumnMap) => void;
  loadDemoDataset: (kind?: DemoKind) => Promise<Dataset>;
  upsertWorkflow: (w: Workflow, opts?: { flush?: boolean }) => void;
  removeWorkflow: (id: string) => void;
  updateSettings: (s: Settings) => void;
  exportBackup: () => string;
  importBackup: (json: string) => Promise<{ datasets: number; workflows: number }>;
  clearAll: () => Promise<void>;
}

const StoreCtx = createContext<Ctx | null>(null);
export const DEMO_NAME = DEMO_FILES.leads.file;

function stripForStorage(w: Workflow): Workflow {
  return { ...w, state: { ...w.state, dataset: undefined } };
}

/** A workflow that was mid-flight when the page closed cannot be resumed safely; mark it so the user can re-run. */
function recover(w: Workflow): Workflow {
  if (["EXECUTING", "WAITING_FOR_APPROVAL", "PLANNING"].includes(w.status)) {
    return { ...w, status: "FAILED", error: "Interrupted: the page was closed or reloaded during execution.", completedAt: w.completedAt ?? new Date().toISOString() };
  }
  return w;
}

function mergeSettings(s?: Partial<Settings>): Settings {
  return {
    minutes: { ...DEFAULT_MINUTES, ...s?.minutes },
    scoring: { ...DEFAULT_SETTINGS.scoring, ...s?.scoring, weights: { ...DEFAULT_SCORING.weights, ...s?.scoring?.weights } },
    profile: { ...s?.profile },
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!supabaseConfigured);
  const [cloudStatus, setCloudStatus] = useState<CloudStatus>(supabaseConfigured ? "idle" : "off");
  const [cloudError, setCloudError] = useState<string>();

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef<Set<string>>(new Set());
  const wfRef = useRef<Workflow[]>([]);
  const dsRef = useRef<Dataset[]>([]);
  const setRef = useRef<Settings>(DEFAULT_SETTINGS);
  const userRef = useRef<string | null>(null);
  const localLoaded = useRef(false);
  wfRef.current = workflows;
  dsRef.current = datasets;
  setRef.current = settings;
  const user = session?.user ? { id: session.user.id, email: session.user.email ?? "" } : null;
  userRef.current = user?.id ?? null;

  /** Run a cloud operation, reflecting status in the UI. Failures never lose local data. */
  const cloud = useCallback(async (op: (sb: NonNullable<ReturnType<typeof getSupabase>>, uid: string) => Promise<void>) => {
    const sb = getSupabase();
    const uid = userRef.current;
    if (!sb || !uid) return;
    setCloudStatus("syncing");
    try {
      await op(sb, uid);
      setCloudStatus("synced");
      setCloudError(undefined);
    } catch (e) {
      console.error("[cloud]", e instanceof Error ? e.message : e);
      setCloudStatus("error");
      const msg = (e as { message?: string })?.message ?? "";
      setCloudError(/relation|column|does not exist|schema cache/i.test(msg)
        ? "Cloud tables are missing or outdated. Run the SQL files in supabase/migrations (0001 then 0002)."
        : "Could not sync with the cloud. Your data is safe in this browser; changes will retry.");
    }
  }, []);

  // ---- local load
  useEffect(() => {
    (async () => {
      const [d, w, s] = await Promise.all([kvGet<Dataset[]>("datasets"), kvGet<Workflow[]>("workflows"), kvGet<Settings>("settings")]);
      setDatasets(d ?? []);
      setWorkflows((w ?? []).map(recover));
      if (s) setSettings(mergeSettings(s));
      localLoaded.current = true;
      setReady(true);
    })();
  }, []);

  // ---- auth session
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // ---- on sign-in: pull cloud data, merge, and upload anything that only exists locally
  const syncedFor = useRef<string | null>(null);
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid || !ready || syncedFor.current === uid) return;
    syncedFor.current = uid;
    void cloud(async (sb, id) => {
      const snap = await pullAll(sb);
      const remoteDs = new Set(snap.datasets.map((d) => d.id));
      const remoteWf = new Set(snap.workflows.map((w) => w.id));
      const localOnlyDs = dsRef.current.filter((d) => !remoteDs.has(d.id) && !d.isDemo);
      const localOnlyWf = wfRef.current.filter((w) => !remoteWf.has(w.id));
      const mergedDs = [...snap.datasets, ...dsRef.current.filter((d) => !remoteDs.has(d.id))].slice(0, 20);
      const mergedWf = [...snap.workflows, ...localOnlyWf].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100).map(recover);
      setDatasets(mergedDs);
      setWorkflows(mergedWf);
      wfRef.current = mergedWf;
      void kvSet("datasets", mergedDs);
      void kvSet("workflows", mergedWf.map(stripForStorage));
      if (snap.settings) {
        const s = mergeSettings(snap.settings as Partial<Settings>);
        setSettings(s);
        void kvSet("settings", s);
      } else await pushSettings(sb, setRef.current, id);
      for (const d of localOnlyDs) await pushDataset(sb, d, id);
      await pushWorkflows(sb, localOnlyWf, id);
    });
  }, [session, ready, cloud]);

  const signOut = useCallback(async () => {
    const sb = getSupabase();
    if (sb) await sb.auth.signOut();
    syncedFor.current = null;
    setSession(null);
    setCloudStatus(supabaseConfigured ? "idle" : "off");
    // Clear the shared-computer risk: remove this account's data from the local cache on sign-out.
    await kvClear();
    setDatasets([]);
    setWorkflows([]);
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const flushWorkflows = useCallback(() => {
    void kvSet("workflows", wfRef.current.map(stripForStorage));
    const ids = [...dirty.current];
    dirty.current.clear();
    if (ids.length && userRef.current) {
      const ws = wfRef.current.filter((w) => ids.includes(w.id));
      void cloud((sb, uid) => pushWorkflows(sb, ws, uid));
    }
  }, [cloud]);

  const addDataset = useCallback((d: Dataset) => {
    setDatasets((prev) => {
      const next = [d, ...prev.filter((x) => x.id !== d.id)].slice(0, 20);
      void kvSet("datasets", next);
      return next;
    });
    if (!d.isDemo) void cloud((sb, uid) => pushDataset(sb, d, uid));
  }, [cloud]);

  const removeDataset = useCallback((id: string) => {
    setDatasets((prev) => {
      const next = prev.filter((x) => x.id !== id);
      void kvSet("datasets", next);
      return next;
    });
    void cloud((sb) => deleteDataset(sb, id));
  }, [cloud]);

  const updateColumnMap = useCallback((id: string, map: ColumnMap) => {
    setDatasets((prev) => {
      const next = prev.map((d) => (d.id === id ? { ...d, columnMap: map } : d));
      void kvSet("datasets", next);
      const changed = next.find((d) => d.id === id);
      if (changed && !changed.isDemo) void cloud((sb, uid) => pushDataset(sb, changed, uid));
      return next;
    });
  }, [cloud]);

  const loadDemoDataset = useCallback(async (kind: DemoKind = "leads") => {
    const { file } = DEMO_FILES[kind];
    const existing = dsRef.current.find((d) => d.isDemo && d.name === file);
    if (existing) return existing;
    const res = await fetch(`/demo/${file}`);
    if (!res.ok) throw new Error("Could not load the sample dataset.");
    const ds = { ...parseCsvText(await res.text(), file), isDemo: true };
    addDataset(ds);
    return ds;
  }, [addDataset]);

  const upsertWorkflow = useCallback((w: Workflow, opts?: { flush?: boolean }) => {
    setWorkflows((prev) => {
      const i = prev.findIndex((x) => x.id === w.id);
      const next = i === -1 ? [w, ...prev] : prev.map((x) => (x.id === w.id ? w : x));
      wfRef.current = next;
      return next.slice(0, 100);
    });
    // cloud writes only on flush or after the debounce, never on every progress tick
    dirty.current.add(w.id);
    if (timer.current) clearTimeout(timer.current);
    if (opts?.flush) flushWorkflows();
    else timer.current = setTimeout(flushWorkflows, 1200);
  }, [flushWorkflows]);

  const removeWorkflow = useCallback((id: string) => {
    setWorkflows((prev) => {
      const next = prev.filter((x) => x.id !== id);
      wfRef.current = next;
      return next;
    });
    dirty.current.delete(id);
    setTimeout(() => void kvSet("workflows", wfRef.current.map(stripForStorage)), 0);
    void cloud((sb) => deleteWorkflow(sb, id));
  }, [cloud]);

  const updateSettings = useCallback((s: Settings) => {
    setSettings(s);
    void kvSet("settings", s);
    if (settingsTimer.current) clearTimeout(settingsTimer.current);
    settingsTimer.current = setTimeout(() => void cloud((sb, uid) => pushSettings(sb, s, uid)), 800);
  }, [cloud]);

  const exportBackup = useCallback(() => {
    return JSON.stringify(
      { app: "oneclickops-ai", version: 1, exportedAt: new Date().toISOString(), settings: setRef.current, datasets: dsRef.current, workflows: wfRef.current.map(stripForStorage) },
      null,
      2,
    );
  }, []);

  const importBackup = useCallback(async (json: string) => {
    let data: { app?: string; datasets?: Dataset[]; workflows?: Workflow[]; settings?: Settings };
    try {
      data = JSON.parse(json);
    } catch {
      throw new Error("That file is not a valid backup.");
    }
    if (data.app !== "oneclickops-ai" || !Array.isArray(data.datasets) || !Array.isArray(data.workflows)) {
      throw new Error("That file is not an OneClickOps AI backup.");
    }
    const ds = data.datasets.filter((d) => d && Array.isArray(d.rows) && Array.isArray(d.columns) && typeof d.id === "string").slice(0, 20);
    const wf = data.workflows.filter((w) => w && typeof w.id === "string" && Array.isArray(w.steps)).slice(0, 100).map(recover);
    setDatasets(ds);
    setWorkflows(wf);
    wfRef.current = wf;
    await kvSet("datasets", ds);
    await kvSet("workflows", wf);
    let s = setRef.current;
    if (data.settings) {
      s = mergeSettings(data.settings);
      setSettings(s);
      await kvSet("settings", s);
    }
    void cloud(async (sb, uid) => {
      for (const d of ds.filter((x) => !x.isDemo)) await pushDataset(sb, d, uid);
      await pushWorkflows(sb, wf, uid);
      await pushSettings(sb, s, uid);
    });
    return { datasets: ds.length, workflows: wf.length };
  }, [cloud]);

  const clearAll = useCallback(async () => {
    await kvClear();
    setDatasets([]);
    setWorkflows([]);
    setSettings(DEFAULT_SETTINGS);
    await cloud((sb, uid) => deleteEverything(sb, uid));
  }, [cloud]);

  const value = useMemo(
    () => ({
      ready, datasets, workflows, settings,
      cloudAvailable: supabaseConfigured, authReady, user, cloudStatus, cloudError, signOut,
      addDataset, removeDataset, updateColumnMap, loadDemoDataset, upsertWorkflow, removeWorkflow, updateSettings, exportBackup, importBackup, clearAll,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, datasets, workflows, settings, authReady, session, cloudStatus, cloudError, signOut, addDataset, removeDataset, updateColumnMap, loadDemoDataset, upsertWorkflow, removeWorkflow, updateSettings, exportBackup, importBackup, clearAll],
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useApp(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useApp must be used within AppProvider");
  return c;
}
