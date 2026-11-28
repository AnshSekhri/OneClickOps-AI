"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";

/** Shows the real provider state from /api/status. */
export function AiBadge() {
  const [s, setS] = useState<{ configured: boolean; model: string } | null>(null);
  useEffect(() => {
    fetch("/api/status").then((r) => r.json()).then((j) => setS(j.ai)).catch(() => setS(null));
  }, []);
  const live = s?.configured;
  return (
    <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink-soft">
      <span className="relative flex h-2 w-2">
        {live && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-60" />}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${live ? "bg-green-500" : "bg-stone-400"}`} />
      </span>
      <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden />
      {live ? `AI planning live · ${s?.model}` : "Deterministic engine · add a Gemini key for AI planning"}
    </p>
  );
}
