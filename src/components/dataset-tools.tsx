"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, ClipboardPaste, Lightbulb, Link2, TriangleAlert, X } from "lucide-react";
import type { ColumnMap, ColumnRole, Dataset } from "@/lib/types";
import { profileDataset } from "@/lib/data/profile";
import { detectColumns, ROLE_LABELS } from "@/lib/data/columns";
import { parsePastedText, FORMAT_HINT } from "@/lib/data/parse";
import { safeMessage } from "@/lib/utils/errors";
import { Badge, Notice } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

const KIND_TONE = { high: "ok", medium: "warn", low: "bad" } as const;

/** Plain-English explanation of what the data is and what the app can do with it. */
export function DatasetInsight({ dataset, onPickTask }: { dataset: Dataset; onPickTask?: (request: string) => void }) {
  const p = useMemo(() => profileDataset(dataset), [dataset]);
  return (
    <section className="card animate-fadein p-4" aria-label="What we found in your data">
      <div className="flex flex-wrap items-center gap-2">
        <Lightbulb className="h-4 w-4 text-brand" aria-hidden />
        <h2 className="text-sm font-semibold">What we found</h2>
        <Badge tone="brand">{p.label}</Badge>
        <Badge tone={KIND_TONE[p.confidence]}>{p.confidence} confidence</Badge>
      </div>
      <p className="mt-2 text-sm text-ink-soft">{p.summary}</p>

      <div className="mt-3 text-xs font-medium text-ink-mute">How this can help your business</div>
      <ul className="mt-1.5 space-y-1.5 text-sm text-ink-soft">
        {p.helps.map((h) => (
          <li key={h} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />{h}</li>
        ))}
      </ul>

      {p.warnings.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {p.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
        </div>
      )}

      {onPickTask && (
        <div className="mt-3">
          <div className="text-xs font-medium text-ink-mute">Suggested tasks</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {p.suggestedTasks.map((t) => (
              <button key={t.title} className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink-soft transition hover:border-brand hover:text-brand-dark" onClick={() => onPickTask(t.request)}>
                {t.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

const MAPPABLE: ColumnRole[] = ["name", "email", "phone", "company", "id", "date", "lastActivity", "amount", "quantity", "product", "region", "category", "status", "industry", "size", "source", "engagement", "title", "country", "website"];

/** Lets the user correct which column means what. Essential for real-world files with unusual headers. */
export function ColumnMapper({ dataset, onChange }: { dataset: Dataset; onChange: (m: ColumnMap) => void }) {
  const map = dataset.columnMap;
  const set = (role: ColumnRole, col: string) => {
    const next: ColumnMap = { ...map };
    if (!col) delete next[role];
    else {
      // a column can only have one role
      for (const r of Object.keys(next) as ColumnRole[]) if (next[r] === col) delete next[r];
      next[role] = col;
    }
    onChange(next);
  };
  return (
    <details className="card p-4" open={Object.keys(map).length < 2}>
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><Link2 className="h-4 w-4 text-brand" aria-hidden /> Column mapping <span className="text-xs font-normal text-ink-mute">- tell the tools what each column means</span></summary>
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {MAPPABLE.map((role) => (
          <label key={role} className="text-xs">
            <span className="mb-1 block font-medium text-ink-soft">{ROLE_LABELS[role]}</span>
            <select className="input py-1.5" value={map[role] ?? ""} onChange={(e) => set(role, e.target.value)} aria-label={`Column for ${ROLE_LABELS[role]}`}>
              <option value="">Not mapped</option>
              {dataset.columns.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        ))}
      </div>
      <button className="btn-ghost mt-3" onClick={() => onChange(detectColumns(dataset.columns))}>Re-detect automatically</button>
    </details>
  );
}

/** Paste data straight from a spreadsheet, email or JSON. */
export function PasteDialog({ onClose, onParsed }: { onClose: () => void; onParsed: (d: Dataset) => void }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState<string>();
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm animate-fadein" role="dialog" aria-modal="true" aria-label="Paste data" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card w-full max-w-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 text-base font-semibold"><ClipboardPaste className="h-4 w-4" aria-hidden /> Paste data</h2><button className="btn-ghost p-1.5" onClick={onClose} aria-label="Close"><X className="h-4 w-4" aria-hidden /></button></div>
        <p className="mt-1 text-sm text-ink-soft">Copy rows from Excel, Google Sheets or a web page and paste them here (with the header row). Tab, comma, semicolon and JSON are detected automatically.</p>
        <textarea className="input mt-3 min-h-52 font-mono text-xs" placeholder={"Name\tEmail\tCompany\nAnn Lee\tann@acme.example\tAcme"} value={text} onChange={(e) => setText(e.target.value)} aria-label="Pasted data" />
        {err && <div className="mt-2"><Notice tone="error">{err}</Notice></div>}
        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs text-ink-mute">Also supported by upload: {FORMAT_HINT}</span>
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={onClose}>Cancel</button>
            <button className={cn("btn-primary")} disabled={text.trim().length < 3} onClick={() => { try { onParsed(parsePastedText(text)); onClose(); } catch (e) { setErr(safeMessage(e, "Could not read that data.")); } }}>Use this data</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MappingWarning({ dataset }: { dataset: Dataset }) {
  if (Object.keys(dataset.columnMap).length > 0) return null;
  return (
    <Notice tone="warn">
      <span className="flex items-start gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />We could not recognize any columns in this file. Use the column mapping below so the tools know which column is the email, amount, date and so on.</span>
    </Notice>
  );
}
