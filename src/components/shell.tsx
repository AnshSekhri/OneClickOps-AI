"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cloud, CloudOff, LogIn, LogOut, BookOpen, Search, KeyRound, Database, GitBranch, LayoutDashboard, Settings, Sparkles, Zap } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { AppProvider, useApp } from "@/lib/store";
import { ThemeToggle } from "@/components/theme-toggle";
import { CommandPalette } from "@/components/command-palette";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/workspace", label: "Task workspace", icon: Sparkles },
  { href: "/datasets", label: "Data workspace", icon: Database },
  { href: "/workflows", label: "Workflow history", icon: GitBranch },
  { href: "/guide", label: "Guide", icon: BookOpen },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/setup", label: "Setup guide", icon: KeyRound },
];

function AccountBlock() {
  const { cloudAvailable, authReady, user, cloudStatus, cloudError, signOut } = useApp();
  if (!cloudAvailable || !authReady) return null;
  if (!user) {
    return (
      <div className="mx-3 mb-3 hidden rounded-lg border border-line p-3 text-xs md:block">
        <div className="flex items-center gap-1.5 font-medium"><CloudOff className="h-3.5 w-3.5 text-ink-mute" aria-hidden /> Saved in this browser only</div>
        <Link href="/login" className="btn-primary mt-2 w-full py-1.5 text-xs"><LogIn className="h-3.5 w-3.5" aria-hidden /> Sign in to sync</Link>
      </div>
    );
  }
  const label = cloudStatus === "syncing" ? "Syncing..." : cloudStatus === "error" ? "Sync problem" : "Synced to your account";
  return (
    <div className="mx-3 mb-3 hidden rounded-lg border border-line p-3 text-xs md:block">
      <div className="truncate font-medium" title={user.email}>{user.email}</div>
      <div className={`mt-1 flex items-center gap-1.5 ${cloudStatus === "error" ? "text-bad" : "text-ink-mute"}`}><Cloud className="h-3.5 w-3.5" aria-hidden /> {label}</div>
      {cloudError && <p className="mt-1 text-[11px] leading-snug text-bad">{cloudError}</p>}
      <button
        className="btn-ghost mt-2 w-full justify-start px-2 py-1 text-xs"
        onClick={async () => {
          if (cloudStatus === "error" && !confirm("Some changes may not have synced yet. Signing out removes the local copy from this browser. Sign out anyway?")) return;
          await signOut();
          location.href = "/login";
        }}
      >
        <LogOut className="h-3.5 w-3.5" aria-hidden /> Sign out
      </button>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <AppProvider>
      <div className="min-h-screen md:flex">
        <aside className="border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
          <div className="flex items-center justify-between px-4 py-3 md:py-5">
            <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-white"><Zap className="h-4 w-4" aria-hidden /></span>
              OneClickOps AI
            </Link>
            <ThemeToggle />
          </div>
          <div className="hidden px-3 pb-3 md:block">
            <button className="flex w-full items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-ink-mute transition hover:border-brand/50" onClick={() => window.dispatchEvent(new Event("oco:palette"))}>
              <Search className="h-4 w-4" aria-hidden /> Search <kbd className="ml-auto rounded border border-line px-1.5 text-[10px]">Ctrl K</kbd>
            </button>
          </div>
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-2 pb-2 md:block md:space-y-0.5 md:px-3">
            {NAV.map((n) => {
              const active = path === n.href || path.startsWith(n.href + "/");
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm",
                    active ? "bg-brand-tint font-medium text-brand-dark" : "text-ink-soft hover:bg-stone-100",
                  )}
                >
                  <n.icon className="h-4 w-4" aria-hidden />
                  {n.label}
                </Link>
              );
            })}
          </nav>
          <div className="pt-4"><AccountBlock /></div>
          <p className="hidden px-5 pt-2 text-xs leading-relaxed text-ink-mute md:block">
            Emails are never sent; every sensitive step needs your approval.
          </p>
        </aside>
        <CommandPalette />
        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </AppProvider>
  );
}
