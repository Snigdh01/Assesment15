"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/components/ui";

const demoAccounts = [
  { role: "Admin", email: "admin@supplysphere.test", password: "Admin@12345", blurb: "Everything, including users" },
  { role: "Procurement", email: "procurement@supplysphere.test", password: "Procurement@12345", blurb: "Suppliers & purchase orders" },
  { role: "Supplier", email: "supplier@supplysphere.test", password: "Supplier@12345", blurb: "Scoped supplier portal" },
  { role: "Warehouse", email: "warehouse@supplysphere.test", password: "Warehouse@12345", blurb: "Receipts, stock & dispatch" },
  { role: "Planner", email: "planner@supplysphere.test", password: "Planner@12345", blurb: "BOMs, work orders & MRP" },
  { role: "Quality", email: "quality@supplysphere.test", password: "Quality@12345", blurb: "Inspections & releases" },
  { role: "Finance", email: "finance@supplysphere.test", password: "Finance@12345", blurb: "High-value approvals" }
];

export default function LoginPage() {
  const router = useRouter();
  const { signIn, user, loading: authLoading } = useAuth();
  const { push } = useToast();
  const [email, setEmail] = useState("planner@supplysphere.test");
  const [password, setPassword] = useState("Planner@12345");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && user) router.replace("/dashboard");
  }, [authLoading, user, router]);

  async function submit(nextEmail = email, nextPassword = password) {
    setSubmitting(true);
    setError(null);
    try {
      const signedIn = await signIn(nextEmail, nextPassword);
      push("success", `Welcome back, ${signedIn.fullName.split(" ")[0]}.`);
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-[#070709] p-10 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-60" />
        <div className="pointer-events-none absolute -right-32 -top-24 h-[480px] w-[480px] rounded-full bg-[radial-gradient(circle,rgba(10,132,255,0.28),transparent_66%)] blur-2xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-24 h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle,rgba(125,92,255,0.2),transparent_66%)] blur-2xl" />

        <div className="relative flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 text-[12px] text-white/55 transition hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to site
          </Link>
          <Logo dark />
        </div>

        <div className="relative my-auto max-w-md">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[10px] text-white/50">
              <Sparkles className="h-3 w-3 text-azure" /> Seeded demo · fully interactive
            </span>
            <h1 className="mt-6 text-[44px] font-semibold leading-[1.02] tracking-[-0.05em]">
              The whole factory,
              <span className="block text-gradient animate-shimmer">one quiet console.</span>
            </h1>
            <p className="mt-5 text-sm leading-relaxed text-white/45">
              Sign in to plan production, receive materials, release batches and dispatch
              finished goods — all on the same ledger.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="mt-10 rounded-2xl border border-white/[0.08] bg-white/[0.035] p-5 backdrop-blur"
          >
            <div className="flex items-center justify-between">
              <p className="text-[10px] uppercase tracking-[0.16em] text-white/30">Live inventory</p>
              <span className="flex items-center gap-1.5 text-[10px] text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Synced
              </span>
            </div>
            <div className="mt-4 space-y-3">
              {[
                ["Cold Rolled Steel", "1,134 kg", 82],
                ["Aluminium Alloy", "1,144 kg", 64],
                ["Control PCB", "70 EA", 28]
              ].map(([label, value, width]) => (
                <div key={String(label)}>
                  <div className="flex justify-between text-[11px]">
                    <span className="text-white/55">{label}</span>
                    <span className="font-mono text-white/70">{value}</span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${width}%` }}
                      transition={{ duration: 1.1, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full rounded-full bg-gradient-to-r from-azure to-violet"
                    />
                  </div>
                </div>
              ))}
            </div>
          </motion.div>

          <div className="mt-6 flex flex-wrap gap-4 text-[10px] text-white/30">
            <span className="inline-flex items-center gap-1.5"><LockKeyhole className="h-3 w-3" /> JWT sessions</span>
            <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3 w-3" /> Server-enforced RBAC</span>
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3" /> Immutable audit trail</span>
          </div>
        </div>

        <p className="relative text-[10px] text-white/25">SupplySphere 1.0 · Pune Plant 01 · Assessment 15</p>
      </div>

      <div className="flex min-h-screen flex-col px-5 py-6 sm:px-10 lg:px-16">
        <div className="flex items-center justify-between lg:hidden">
          <Link href="/"><Logo /></Link>
          <Link href="/" className="text-[12px] text-black/40">Back</Link>
        </div>

        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-10">
          <h2 className="text-[28px] font-semibold tracking-[-0.04em]">Sign in to SupplySphere</h2>
          <p className="mt-1.5 text-sm text-black/45">Use a demo role below, or enter your credentials.</p>

          <form
            className="mt-8 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-black/60">Work email</span>
              <input
                type="email"
                value={email}
                autoComplete="username"
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-3 text-sm outline-none transition focus:border-azure/60 focus:ring-4 focus:ring-azure/10"
                placeholder="you@company.com"
                required
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium text-black/60">Password</span>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  autoComplete="current-password"
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-3 pr-11 text-sm outline-none transition focus:border-azure/60 focus:ring-4 focus:ring-azure/10"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-black/30 hover:bg-black/[0.04] hover:text-black/60"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <AnimatePresence>
              {error ? (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="rounded-xl border border-rose-500/15 bg-rose-500/[0.06] px-3.5 py-2.5 text-[12px] text-rose-700"
                >
                  {error}
                </motion.p>
              ) : null}
            </AnimatePresence>

            <button
              type="submit"
              disabled={submitting}
              className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink text-sm font-medium text-white transition hover:bg-black/85 disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {submitting ? "Signing in…" : "Sign in"}
              {!submitting ? <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /> : null}
            </button>
          </form>

          <div className="mt-8">
            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-black/[0.08]" />
              <span className="text-[10px] uppercase tracking-[0.14em] text-black/30">One-click demo roles</span>
              <span className="h-px flex-1 bg-black/[0.08]" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {demoAccounts.map((account) => (
                <button
                  key={account.role}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setEmail(account.email);
                    setPassword(account.password);
                    submit(account.email, account.password);
                  }}
                  className="group rounded-xl border border-black/[0.07] bg-white px-3 py-2.5 text-left transition hover:border-black/15 hover:shadow-sm disabled:opacity-50"
                >
                  <p className="text-[11px] font-semibold text-ink">{account.role}</p>
                  <p className="mt-0.5 truncate text-[9px] text-black/35">{account.blurb}</p>
                </button>
              ))}
            </div>
            <p className="mt-4 text-center text-[10px] leading-relaxed text-black/30">
              Demo environment. Data is synthetic and resets on reseed.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
