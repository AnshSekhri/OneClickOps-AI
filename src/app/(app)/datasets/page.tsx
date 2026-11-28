"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardPaste, FileUp, Trash2 } from "lucide-react";
import { useApp } from "@/lib/store";
import { ACCEPT_ATTR, FORMAT_HINT, parseFile } from "@/lib/data/parse";
import { ColumnMapper, DatasetInsight, MappingWarning, PasteDialog } from "@/components/dataset-tools";
import { detectDuplicates } from "@/lib/tools/dedupe";
import { assessQuality } from "@/lib/tools/quality";
import { cleanDataset } from "@/lib/tools/clean";
import { downloadFile, exportCleanedCsv, exportDuplicateReport } from "@/lib/tools/export";
import { Badge, DemoBadge, EmptyState, Notice, PageHeader, QualityGauge, Stat, Table } from "@/components/ui";
import { safeMessage } from "@/lib/utils/errors";
import { cn } from "@/lib/utils/cn";

export default function Datasets() {
  const { datasets, addDataset, removeDataset, updateColumnMap, loadDemoDataset, ready } = useApp();
  const [pasteOpen, setPasteOpen] = useState(false);
  const [sel, setSel] = useState<string>();
  const [error, setError] = useState<string>();
  const ds = datasets.find((d) => d.id === (sel ?? datasets[0]?.id));

  async function upload(file?: File) {
    if (!file) return;
    setError(undefined);
    try {
      const d = await parseFile(file);
      addDataset(d);
      setSel(d.id);
    } catch (e) {
      setError(safeMessage(e, "That file could not be read."));
    }
  }

  const analysis = useMemo(() => {
    if (!ds) return null;
    const dup = detectDuplicates(ds.rows, ds.columnMap);
    return { dup, quality: assessQuality(ds, dup) };
  }, [ds]);

  return (
    <div>
      <PageHeader
        title="Data workspace"
        description="Inspect uploaded datasets: preview, columns, missing values, duplicates and a transparent data-quality score."
        actions={
          <>
            <button className="btn-secondary" onClick={() => setPasteOpen(true)}><ClipboardPaste className="h-4 w-4" aria-hidden /> Paste data</button>
            <label className="btn-primary cursor-pointer" title={FORMAT_HINT}>
              <FileUp className="h-4 w-4" aria-hidden /> Upload file
              <input type="file" accept={ACCEPT_ATTR} className="sr-only" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </>
        }
      />
      {error && <div className="mb-4"><Notice tone="error">{error}</Notice></div>}
      {pasteOpen && <PasteDialog onClose={() => setPasteOpen(false)} onParsed={(d) => { addDataset(d); setSel(d.id); }} />}

      {ready && !datasets.length ? (
        <EmptyState
          title="No datasets yet"
          body={`Upload ${FORMAT_HINT}, paste rows from a spreadsheet, or load a fictional sample (leads or sales orders with realistic duplicates and messy values).`}
          action={<div className="flex flex-wrap justify-center gap-2">
            <button className="btn-secondary" onClick={async () => { try { const d = await loadDemoDataset("leads"); setSel(d.id); } catch (e) { setError(safeMessage(e)); } }}>Load sample leads</button>
            <button className="btn-secondary" onClick={async () => { try { const d = await loadDemoDataset("sales"); setSel(d.id); } catch (e) { setError(safeMessage(e)); } }}>Load sample sales orders</button>
          </div>}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-5">
          <aside className="space-y-2 lg:col-span-1" aria-label="Datasets">
            {datasets.map((d) => (
              <div key={d.id} className={cn("card flex items-start justify-between gap-2 p-3", d.id === ds?.id && "border-brand ring-1 ring-brand/30")}>
                <button className="min-w-0 text-left" onClick={() => setSel(d.id)} aria-current={d.id === ds?.id}>
                  <div className="truncate text-sm font-medium">{d.name}</div>
                  <div className="text-xs text-ink-mute">{d.rows.length} rows · {d.fileType.toUpperCase()}</div>
                  {d.isDemo && <DemoBadge />}
                </button>
                <button className="btn-ghost p-1" aria-label={`Remove ${d.name}`} onClick={() => confirm("Remove this dataset from the browser?") && removeDataset(d.id)}><Trash2 className="h-4 w-4" aria-hidden /></button>
              </div>
            ))}
          </aside>

          {ds && analysis && (
            <div className="space-y-6 lg:col-span-4">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Rows" value={ds.rows.length.toLocaleString()} />
                <Stat label="Columns" value={ds.columns.length} />
                <QualityGauge score={analysis.quality.score} />
                <Stat label="Duplicate groups" value={analysis.dup.groups.length} hint={`${analysis.dup.duplicateRowCount} redundant records`} />
              </div>

              <MappingWarning dataset={ds} />
              <DatasetInsight dataset={ds} />
              <ColumnMapper dataset={ds} onChange={(m) => updateColumnMap(ds.id, m)} />

              {analysis.quality.issues.length > 0 && (
                <div className="card p-4">
                  <h2 className="mb-2 text-sm font-semibold">Data-quality issues</h2>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-ink-soft">{analysis.quality.issues.map((i) => <li key={i}>{i}</li>)}</ul>
                </div>
              )}

              <div className="card p-4">
                <h2 className="mb-3 text-sm font-semibold">Columns &amp; missing values</h2>
                <Table>
                  <thead><tr><th className="th">Column</th><th className="th">Detected as</th><th className="th">Missing</th><th className="th">Unique</th><th className="th">Sample</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {analysis.quality.columns.map((c) => {
                      const role = Object.entries(ds.columnMap).find(([, v]) => v === c.name)?.[0];
                      return (
                        <tr key={c.name}>
                          <td className="td font-medium">{c.name}</td>
                          <td className="td">{role ? <Badge tone="brand">{role}</Badge> : <span className="text-ink-mute">-</span>}</td>
                          <td className="td">
                            <div className="flex items-center gap-2"><div className="h-1.5 w-16 overflow-hidden rounded-full bg-stone-100"><div className={cn("h-full", c.missingPct > 20 ? "bg-bad" : "bg-brand")} style={{ width: `${c.missingPct}%` }} /></div><span className="text-xs tabular-nums text-ink-soft">{c.missing} ({c.missingPct.toFixed(0)}%)</span></div>
                          </td>
                          <td className="td tabular-nums">{c.unique}</td>
                          <td className="td max-w-xs truncate text-xs text-ink-mute">{c.sample.join(" · ")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>

              <div className="card p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">Preview (first 20 rows)</h2>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn-secondary" onClick={() => downloadFile(exportCleanedCsv(cleanDataset(ds), ds.name))}>Export cleaned CSV</button>
                    <button className="btn-secondary" disabled={!analysis.dup.groups.length} onClick={() => downloadFile(exportDuplicateReport(analysis.dup, ds.rows, ds.name))}>Export duplicate report</button>
                    <Link className="btn-primary" href={`/workspace?dataset=${ds.id}`}>Run a task on this dataset</Link>
                  </div>
                </div>
                <Table>
                  <thead><tr><th className="th">#</th>{ds.columns.map((c) => <th key={c} className="th whitespace-nowrap">{c}</th>)}</tr></thead>
                  <tbody className="divide-y divide-line">
                    {ds.rows.slice(0, 20).map((r, i) => (
                      <tr key={i}><td className="td text-ink-mute">{i + 2}</td>{ds.columns.map((c) => <td key={c} className="td max-w-[14rem] truncate whitespace-nowrap">{r[c] || <span className="text-ink-mute">-</span>}</td>)}</tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
