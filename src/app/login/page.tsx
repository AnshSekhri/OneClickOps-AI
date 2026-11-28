"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Cloud, Loader2, Lock, Mail, ShieldCheck, Zap } from "lucide-react";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { Notice } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

type Mode = "signin" | "signup" | "magic";

function friendly(msg: string): string {
  if (/invalid login/i.test(msg)) return "That email and password do not match. If you just signed up, confirm your email first.";
  if (/already registered|already exists/i.test(msg)) return "An account with this email already exists. Try signing in.";
  if (/email not confirmed/i.test(msg)) return "Please confirm your email first. Check your inbox for the confirmation link.";
  if (/rate limit|too many/i.test(msg)) return "Too many attempts. Please wait a minute and try again.";
  if (/password/i.test(msg) && /(short|least|weak)/i.test(msg)) return "Choose a stronger password (at least 8 characters).";
  if (/network|fetch/i.test(msg)) return "Network error. Check your connection and try again.";
  return "Something went wrong. Please try again.";
}

function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [info, setInfo] = useState<string>();

  useEffect(() => {
    const sb = getSupabase();
    sb?.auth.getSession().then(({ data }) => { if (data.session) router.replace("/dashboard"); });
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const sb = getSupabase();
    if (!sb) return;
    setBusy(true);
    setError(undefined);
    setInfo(undefined);
    try {
      const addr = email.trim().toLowerCase();
      if (mode === "signin") {
        const { error } = await sb.auth.signInWithPassword({ email: addr, password });
        if (error) throw error;
        router.replace("/dashboard");
      } else if (mode === "signup") {
        if (password.length < 8) throw new Error("password too short (at least 8)");
        const { data, error } = await sb.auth.signUp({ email: addr, password, options: { emailRedirectTo: `${location.origin}/dashboard` } });
        if (error) throw error;
        if (data.session) router.replace("/dashboard");
        else setInfo("Account created. Check your email for a confirmation link, then sign in.");
      } else {
        const { error } = await sb.auth.signInWithOtp({ email: addr, options: { emailRedirectTo: `${location.origin}/dashboard` } });
        if (error) throw error;
        setInfo("Check your email for a sign-in link.");
      }
    } catch (err) {
      setError(friendly(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  const tabs: { id: Mode; label: string }[] = [{ id: "signin", label: "Sign in" }, { id: "signup", label: "Create account" }, { id: "magic", label: "Email link" }];

  return (
    <div className="grid min-h-screen bg-bg md:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-950 via-indigo-900 to-violet-900 p-10 text-white md:flex md:flex-col md:justify-between">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/photo-work.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />
        <Link href="/" className="relative flex items-center gap-2 font-semibold"><span className="grid h-7 w-7 place-items-center rounded-lg bg-white/15"><Zap className="h-4 w-4" aria-hidden /></span>OneClickOps AI</Link>
        <div className="relative max-w-sm">
          <h2 className="text-3xl font-semibold tracking-tight">Your operations, saved and private.</h2>
          <ul className="mt-6 space-y-3 text-sm text-white/85">
            {[[Cloud, "Datasets and workflows sync across your devices"], [Lock, "Each account can only ever see its own data"], [ShieldCheck, "Emails are drafted for you, never sent automatically"]].map(([I, t]) => {
              const Icon = I as typeof Cloud;
              return <li key={t as string} className="flex gap-3"><Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{t as string}</li>;
            })}
          </ul>
        </div>
        <p className="relative text-xs text-white/60">You can also use the app without an account; data then stays in this browser.</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-6 flex items-center gap-2 font-semibold md:hidden"><span className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-white"><Zap className="h-4 w-4" aria-hidden /></span>OneClickOps AI</Link>
          <h1 className="text-xl font-semibold tracking-tight">{mode === "signup" ? "Create your account" : mode === "magic" ? "Sign in with an email link" : "Welcome back"}</h1>
          <p className="mt-1 text-sm text-ink-soft">{mode === "magic" ? "We will email you a one-time link. No password needed." : "Sync your datasets, workflows and settings securely."}</p>

          {!supabaseConfigured ? (
            <div className="mt-6"><Notice tone="warn">Accounts are not configured on this deployment. Set the Supabase environment variables (see the Setup guide) or continue without an account.</Notice></div>
          ) : (
            <>
              <div role="tablist" className="mt-6 grid grid-cols-3 gap-1 rounded-lg bg-stone-100 p-1 text-sm">
                {tabs.map((t) => (
                  <button key={t.id} role="tab" aria-selected={mode === t.id} onClick={() => { setMode(t.id); setError(undefined); setInfo(undefined); }} className={cn("rounded-md px-2 py-1.5 transition", mode === t.id ? "bg-surface font-medium shadow-sm" : "text-ink-soft hover:text-ink")}>{t.label}</button>
                ))}
              </div>
              <form onSubmit={submit} className="mt-5 space-y-3">
                <label className="block text-sm"><span className="mb-1 block font-medium">Email</span>
                  <div className="relative"><Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-mute" aria-hidden /><input className="input pl-9" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" /></div>
                </label>
                {mode !== "magic" && (
                  <label className="block text-sm"><span className="mb-1 block font-medium">Password</span>
                    <div className="relative"><Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-mute" aria-hidden /><input className="input pl-9" type="password" required minLength={mode === "signup" ? 8 : undefined} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "signup" ? "At least 8 characters" : "Your password"} /></div>
                  </label>
                )}
                {error && <Notice tone="error">{error}</Notice>}
                {info && <div className="flex gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-900" role="status"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{info}</div>}
                <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send link"}</button>
              </form>
            </>
          )}
          <p className="mt-6 text-center text-sm text-ink-soft"><Link href="/dashboard" className="underline">Continue without an account</Link></p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
