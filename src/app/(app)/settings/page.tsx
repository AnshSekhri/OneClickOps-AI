"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, Download, Loader2, Upload, XCircle, Zap } from "lucide-react";
import { DEFAULT_SETTINGS, useApp } from "@/lib/store";
import { DEFAULT_MINUTES } from "@/lib/metrics";
import { getTool, registry } from "@/lib/tools/registry";
import { draftEmail, missingProfileFields } from "@/lib/tools/email";
import { downloadFile } from "@/lib/tools/export";
import { Badge, Notice, PageHeader } from "@/components/ui";

interface Status {
  ai: { provider: string; model: string; configured: boolean };
  database: { configured: boolean };
  auth: { configured: boolean };
  test?: { ok: boolean; latencyMs?: number; error?: string };
}

function Section({ title, desc, children, id }: { title: string; desc?: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="card p-5" aria-label={title}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {desc && <p className="mt-1 text-xs text-ink-mute">{desc}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-mute">{hint}</span>}
    </label>
  );
}

export default function SettingsPage() {
  const { settings, updateSettings, clearAll, datasets, workflows, exportBackup, importBackup } = useApp();
  const [status, setStatus] = useState<Status | null>(null);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/status").then((r) => r.json()).then(setStatus).catch(() => setStatus(null));
  }, []);

  async function testAi() {
    setTesting(true);
    try {
      const j: Status = await (await fetch("/api/status?test=1")).json();
      setStatus(j);
    } catch {
      setStatus((s) => (s ? { ...s, test: { ok: false, error: "Could not reach the server." } } : s));
    } finally {
      setTesting(false);
    }
  }

  const p = settings.profile;
  const setProfile = (patch: Partial<typeof p>) => updateSettings({ ...settings, profile: { ...p, ...patch } });
  const missing = missingProfileFields(p);

  const preview = useMemo(() => {
    const { businessName: _b, ...profile } = p;
    void _b;
    return draftEmail(
      { rowIndex: 0, name: "Jordan Avery", company: "Northwind Labs", email: "jordan@northwind.example" },
      { Industry: "Software", "Lead Source": "Webinar", "Job Title": "Head of Operations" },
      { industry: "Industry", source: "Lead Source", title: "Job Title" },
      profile,
    );
  }, [p]);

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" description="Configure your business profile, AI connection, scoring rules and data. Secret values are never displayed." />

      <div className="space-y-6">
        <Section id="profile" title="Business profile" desc="Used to write email drafts that are ready to send. Nothing here is sent anywhere except as text in drafts you copy yourself.">
          {missing.length > 0 && <div className="mb-3"><Notice tone="warn">Drafts still contain placeholders. Add {missing.join(", ")} to make them send-ready.</Notice></div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Your name"><input className="input" value={p.senderName ?? ""} maxLength={80} onChange={(e) => setProfile({ senderName: e.target.value })} placeholder="Sam Rivera" /></Field>
            <Field label="Your title"><input className="input" value={p.senderTitle ?? ""} maxLength={80} onChange={(e) => setProfile({ senderTitle: e.target.value })} placeholder="Founder" /></Field>
            <Field label="Company"><input className="input" value={p.company ?? ""} maxLength={120} onChange={(e) => setProfile({ company: e.target.value })} placeholder="BrightBooks" /></Field>
            <Field label="Business / workspace name"><input className="input" value={p.businessName ?? ""} maxLength={120} onChange={(e) => setProfile({ businessName: e.target.value })} placeholder="BrightBooks Sales" /></Field>
          </div>
          <div className="mt-3 space-y-3">
            <Field label="What you offer" hint='Completes the sentence "We ..." in drafts. Only claims you write here are used.'><input className="input" value={p.offer ?? ""} maxLength={300} onChange={(e) => setProfile({ offer: e.target.value })} placeholder="help dental clinics fill empty appointment slots" /></Field>
            <Field label="Call to action" hint="Leave blank to use a standard 15-minute-call ask."><input className="input" value={p.callToAction ?? ""} maxLength={300} onChange={(e) => setProfile({ callToAction: e.target.value })} placeholder="Free for a quick call on Thursday? Book here: https://..." /></Field>
          </div>
          <div className="mt-4 rounded-lg border border-line bg-stone-50 p-3">
            <div className="mb-1 flex items-center justify-between"><span className="text-xs font-medium text-ink-mute">Live preview (sample lead)</span><Badge>Not sent</Badge></div>
            <div className="text-xs font-medium">Subject: {preview.subject}</div>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-sm leading-relaxed text-ink-soft">{preview.body}</pre>
          </div>
        </Section>

        <Section title="AI provider" desc="Planning and the AI narrative use Google Gemini, called only from the server. Without a key everything still runs with the deterministic engine.">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm">
              {status?.ai.configured ? <CheckCircle2 className="h-4 w-4 text-ok" aria-hidden /> : <XCircle className="h-4 w-4 text-ink-mute" aria-hidden />}
              <span>{status?.ai.provider ?? "Google Gemini"}{status?.ai.model ? ` · ${status.ai.model}` : ""}</span>
              <Badge tone={status?.ai.configured ? "ok" : "neutral"}>{status?.ai.configured ? "Key configured" : "No key"}</Badge>
            </div>
            <button className="btn-secondary" onClick={testAi} disabled={testing || !status?.ai.configured}>
              {testing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Zap className="h-4 w-4" aria-hidden />} Test connection
            </button>
          </div>
          {status?.test && (
            <div className="mt-3"><Notice tone={status.test.ok ? "info" : "error"}>{status.test.ok ? `Connected. Round trip ${status.test.latencyMs} ms.` : status.test.error}</Notice></div>
          )}
          <p className="mt-3 text-xs text-ink-mute">Set <code className="font-mono">GEMINI_API_KEY</code> and optionally <code className="font-mono">GEMINI_MODEL</code> in your environment. See the Setup guide.</p>
        </Section>

        <Section title="Lead scoring rules" desc="Points available per factor (normalized to a 0-100 score). Applied the next time you run a workflow.">
          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(settings.scoring.weights) as (keyof typeof settings.scoring.weights)[]).map((k) => (
              <label key={k} className="flex items-center justify-between gap-3 text-sm">
                <span className="capitalize">{k.replace(/([A-Z])/g, " $1").toLowerCase()}</span>
                <input type="number" min={0} max={100} className="input w-24" aria-label={`Weight for ${k}`} value={settings.scoring.weights[k]}
                  onChange={(e) => updateSettings({ ...settings, scoring: { ...settings.scoring, weights: { ...settings.scoring.weights, [k]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) } } })} />
              </label>
            ))}
          </div>
          <div className="mt-4">
            <Field label="Target industries (comma separated)">
              <input className="input" value={settings.scoring.targetIndustries.join(", ")}
                onChange={(e) => updateSettings({ ...settings, scoring: { ...settings.scoring, targetIndustries: e.target.value.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 40) } })} />
            </Field>
          </div>
          <button className="btn-ghost mt-3" onClick={() => updateSettings({ ...settings, scoring: DEFAULT_SETTINGS.scoring })}>Reset scoring</button>
        </Section>

        <Section title="Time-saved assumptions" desc="Minutes of manual work replaced by each completed step. The dashboard shows an estimate computed from these, never a measured value.">
          <div className="grid gap-3 sm:grid-cols-2">
            {[...registry.keys()].map((name) => (
              <label key={name} className="flex items-center justify-between gap-3 text-sm">
                <span>{getTool(name).label}</span>
                <input type="number" min={0} max={600} className="input w-24" aria-label={`Minutes for ${getTool(name).label}`} value={settings.minutes[name] ?? 0}
                  onChange={(e) => updateSettings({ ...settings, minutes: { ...settings.minutes, [name]: Math.max(0, Math.min(600, Number(e.target.value) || 0)) } })} />
              </label>
            ))}
          </div>
          <button className="btn-ghost mt-3" onClick={() => updateSettings({ ...settings, minutes: DEFAULT_MINUTES })}>Reset to defaults</button>
        </Section>

        <Section title="Backup & restore" desc="Your data lives in this browser. Download a backup to move it to another device or keep a safe copy.">
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-secondary" onClick={() => downloadFile({ filename: `oneclickops-backup-${new Date().toISOString().slice(0, 10)}.json`, mime: "application/json", content: exportBackup() })}>
              <Download className="h-4 w-4" aria-hidden /> Download backup
            </button>
            <button className="btn-secondary" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" aria-hidden /> Restore from backup</button>
            <input ref={fileRef} type="file" accept=".json,application/json" className="sr-only" aria-label="Backup file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                if (f.size > 25 * 1024 * 1024) return setMsg({ tone: "error", text: "Backup file is too large." });
                if (!confirm("Restoring replaces the datasets, workflows and settings currently in this browser. Continue?")) return;
                try {
                  const r = await importBackup(await f.text());
                  setMsg({ tone: "info", text: `Restored ${r.datasets} dataset(s) and ${r.workflows} workflow(s).` });
                } catch (err) {
                  setMsg({ tone: "error", text: err instanceof Error ? err.message : "Restore failed." });
                }
              }} />
          </div>
          {msg && <div className="mt-3"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
          <p className="mt-3 text-xs text-ink-mute">Currently stored: {datasets.length} dataset(s), {workflows.length} workflow(s).</p>
        </Section>

        <Section title="Privacy & data retention">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-ink-soft">
            <li>Datasets, workflows and settings are stored only in this browser (IndexedDB) and are never uploaded for storage.</li>
            <li>The AI planner receives your task text and dataset <em>column names</em>. Row data is never sent. The AI narrative and &quot;Ask about this report&quot; receive aggregate figures only.</li>
            <li>Emails are never sent by the app. Exports are plain files you control.</li>
            <li>There are no accounts yet. Anyone using this browser profile can see this data. Use a private window or delete data on shared computers.</li>
          </ul>
        </Section>

        <Section title="Danger zone">
          <button className="btn-danger" onClick={async () => { if (confirm("Permanently delete all local datasets, workflows and settings from this browser? This cannot be undone. Consider downloading a backup first.")) await clearAll(); }}>
            Delete all local data
          </button>
        </Section>
      </div>
    </div>
  );
}
