"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, CornerDownLeft, Database, GitBranch, KeyRound, LayoutDashboard, Search, Settings, Sparkles, Wand2 } from "lucide-react";

interface Cmd { id: string; label: string; hint: string; icon: typeof Search; run: () => void }

const EXAMPLES = [
  "Analyze these leads, identify duplicates, clean the data, score each lead, and prepare personalized follow-up email drafts for the top 10 prospects.",
  "Find duplicate records in my uploaded customer dataset.",
  "Clean this spreadsheet and standardize the phone numbers.",
  "Summarize the most important business insights from this dataset.",
];

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("oco:palette", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("oco:palette", onOpen); };
  }, []);

  useEffect(() => { if (open) { setQ(""); setIdx(0); setTimeout(() => inputRef.current?.focus(), 20); } }, [open]);

  const cmds = useMemo<Cmd[]>(() => {
    const go = (href: string) => () => router.push(href);
    return [
      { id: "dash", label: "Go to Dashboard", hint: "Page", icon: LayoutDashboard, run: go("/dashboard") },
      { id: "ws", label: "New task", hint: "Page", icon: Sparkles, run: go("/workspace") },
      { id: "demo", label: "Load sample leads and demo task", hint: "Action", icon: Wand2, run: go("/workspace?demo=1") },
      { id: "ds", label: "Open Data workspace", hint: "Page", icon: Database, run: go("/datasets") },
      { id: "wf", label: "Workflow history", hint: "Page", icon: GitBranch, run: go("/workflows") },
      { id: "guide", label: "Guide: what it does and how it helps", hint: "Page", icon: BookOpen, run: go("/guide") },
      { id: "sales", label: "Load sample sales orders", hint: "Action", icon: Wand2, run: go("/workspace?demo=sales") },
      { id: "set", label: "Settings", hint: "Page", icon: Settings, run: go("/settings") },
      { id: "setup", label: "Setup guide (API keys)", hint: "Page", icon: KeyRound, run: go("/setup") },
      ...EXAMPLES.map((e, i) => ({ id: `ex${i}`, label: e.length > 70 ? `${e.slice(0, 68)}...` : e, hint: "Example task", icon: Sparkles, run: go(`/workspace?request=${encodeURIComponent(e)}`) })),
    ];
  }, [router]);

  const list = cmds.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()));
  if (!open) return null;

  const exec = (c?: Cmd) => { if (c) { setOpen(false); c.run(); } };

  return (
    <div className="fixed inset-0 z-50 grid place-items-start justify-items-center bg-black/40 px-4 pt-[15vh] backdrop-blur-sm animate-fadein" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)} role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="card w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Search className="h-4 w-4 text-ink-mute" aria-hidden />
          <input
            ref={inputRef}
            className="w-full bg-transparent py-3 text-sm outline-none placeholder:text-ink-mute"
            placeholder="Jump to a page or start an example task..."
            value={q}
            onChange={(e) => { setQ(e.target.value); setIdx(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(list.length - 1, i + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
              if (e.key === "Enter") exec(list[idx]);
            }}
            aria-label="Search commands"
          />
          <kbd className="rounded border border-line px-1.5 text-[10px] text-ink-mute">Esc</kbd>
        </div>
        <ul className="max-h-80 overflow-y-auto p-1.5" role="listbox">
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-mute">No matches</li>}
          {list.map((c, i) => (
            <li key={c.id} role="option" aria-selected={i === idx}>
              <button onMouseEnter={() => setIdx(i)} onClick={() => exec(c)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${i === idx ? "bg-brand-tint text-brand-dark" : ""}`}>
                <c.icon className="h-4 w-4 shrink-0" aria-hidden />
                <span className="flex-1 truncate">{c.label}</span>
                <span className="text-[10px] text-ink-mute">{c.hint}</span>
                {i === idx && <CornerDownLeft className="h-3 w-3" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
