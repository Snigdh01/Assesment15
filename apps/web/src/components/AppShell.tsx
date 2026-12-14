"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardCheck,
  Factory,
  FlaskConical,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageOpen,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
  Warehouse,
  X
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { Badge, cn } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { initials } from "@/lib/format";
import type { Role } from "@/lib/api";

const groups: Array<{
  label: string;
  items: Array<{ href: string; label: string; icon: typeof LayoutDashboard; roles?: Role[] }>;
}> = [
  {
    label: "Overview",
    items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }]
  },
  {
    label: "Operate",
    items: [
      { href: "/suppliers", label: "Suppliers", icon: Users, roles: ["procurement_officer", "admin"] },
      { href: "/purchase-orders", label: "Purchase orders", icon: ClipboardCheck },
      { href: "/receipts", label: "Goods receipts", icon: PackageOpen, roles: ["warehouse_operator", "procurement_officer", "admin"] },
      { href: "/inventory", label: "Inventory", icon: Warehouse },
      { href: "/warehouses", label: "Warehouses", icon: Factory }
    ]
  },
  {
    label: "Build & ship",
    items: [
      { href: "/boms", label: "Bills of materials", icon: GitBranch, roles: ["production_planner", "admin"] },
      { href: "/work-orders", label: "Work orders", icon: Factory, roles: ["production_planner", "warehouse_operator", "quality_inspector", "admin"] },
      { href: "/quality", label: "Quality", icon: FlaskConical, roles: ["quality_inspector", "production_planner", "admin"] },
      { href: "/dispatch", label: "Dispatch", icon: Truck, roles: ["warehouse_operator", "admin"] }
    ]
  },
  {
    label: "Intelligence",
    items: [
      { href: "/analytics", label: "Analytics & MRP", icon: ChartNoAxesCombined, roles: ["procurement_officer", "warehouse_operator", "production_planner", "quality_inspector", "finance_officer", "admin"] },
      { href: "/audit", label: "Audit trail", icon: ShieldCheck, roles: ["finance_officer", "quality_inspector", "admin"] },
      { href: "/integrations", label: "Integrations", icon: Sparkles, roles: ["procurement_officer", "warehouse_operator", "admin"] },
      { href: "/admin", label: "Administration", icon: Settings2, roles: ["admin"] }
    ]
  }
];

const roleLabel: Record<Role, string> = {
  admin: "Administrator",
  procurement_officer: "Procurement officer",
  supplier: "Supplier",
  warehouse_operator: "Warehouse operator",
  production_planner: "Production planner",
  quality_inspector: "Quality inspector",
  finance_officer: "Finance officer"
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, signOut, can } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
    setNotificationsOpen(false);
  }, [pathname]);

  if (!user) return null;

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <Link href="/dashboard"><Logo /></Link>
        <button className="grid h-8 w-8 place-items-center rounded-full text-black/40 hover:bg-black/5 lg:hidden" onClick={() => setMobileOpen(false)}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mx-3 mb-4 rounded-xl border border-black/[0.06] bg-white px-3 py-2.5 shadow-sm">
        <div className="flex items-center gap-2 text-[10px] text-black/35">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Pune Plant 01
          <span className="ml-auto rounded-md bg-black/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-black/35">PROD</span>
        </div>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto scrollbar-thin px-3 pb-5">
        {groups.map((group) => {
          const items = group.items.filter((item) => !item.roles || can(...item.roles));
          if (!items.length) return null;
          return (
            <div key={group.label}>
              <p className="mb-1.5 px-2.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-black/30">{group.label}</p>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] transition",
                        active ? "bg-ink text-white shadow-sm" : "text-black/55 hover:bg-black/[0.045] hover:text-ink"
                      )}
                    >
                      <item.icon className={cn("h-4 w-4", active ? "text-white" : "text-black/40 group-hover:text-black/70")} strokeWidth={1.8} />
                      {item.label}
                      {active ? <span className="ml-auto h-1 w-1 rounded-full bg-azure" /> : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-black/[0.06] p-3">
        <div className="rounded-xl bg-gradient-to-br from-black/[0.035] to-transparent p-3">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-[9px] font-semibold text-white">
              {initials(user.fullName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-medium text-ink">{user.fullName}</p>
              <p className="truncate text-[9px] text-black/35">{roleLabel[user.role]}</p>
            </div>
            <ChevronDown className="h-3 w-3 text-black/25" />
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-paper">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[248px] border-r border-black/[0.06] bg-white/70 backdrop-blur-xl lg:block">
        {sidebar}
      </aside>

      <AnimatePresence>
        {mobileOpen ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm lg:hidden">
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className="h-full w-[272px] bg-white"
            >
              {sidebar}
            </motion.aside>
            <button className="absolute inset-0 -z-10 cursor-default" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-black/[0.06] bg-paper/80 px-4 backdrop-blur-xl sm:px-6">
          <button className="grid h-9 w-9 place-items-center rounded-lg text-black/50 hover:bg-black/[0.05] lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu className="h-5 w-5" />
          </button>

          <div className="relative hidden max-w-xs flex-1 sm:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
            <input
              placeholder="Search orders, batches, SKUs…"
              className="h-9 w-full rounded-lg border border-black/[0.07] bg-white/70 pl-9 pr-14 text-[12px] outline-none transition placeholder:text-black/25 focus:border-black/15 focus:bg-white"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  const value = event.currentTarget.value.trim();
                  if (value) router.push(`/inventory?q=${encodeURIComponent(value)}`);
                }
              }}
            />
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-black/10 bg-white px-1.5 py-0.5 font-mono text-[9px] text-black/30">
              ⏎
            </span>
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/15 bg-emerald-500/[0.07] px-2.5 py-1 text-[10px] font-medium text-emerald-700 md:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> All systems operational
            </span>

            <div className="relative">
              <button
                onClick={() => setNotificationsOpen((value) => !value)}
                className="relative grid h-9 w-9 place-items-center rounded-lg text-black/45 transition hover:bg-black/[0.05] hover:text-ink"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-rose-500" />
              </button>
              <AnimatePresence>
                {notificationsOpen ? (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    className="absolute right-0 top-11 w-80 overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-2xl"
                  >
                    <div className="border-b border-black/[0.06] px-4 py-3">
                      <p className="text-[12px] font-semibold">Notifications</p>
                      <p className="text-[10px] text-black/35">Live operational signals</p>
                    </div>
                    <div className="divide-y divide-black/[0.04]">
                      {[
                        ["Quality hold", "BATCH-2026-1204 is waiting for final inspection.", "warning"],
                        ["Low stock", "RM-ELEC-07 Control PCB below reorder point.", "danger"],
                        ["Dispatch ready", "DSP-2026-0214 is packed for Northstar Automation.", "info"]
                      ].map(([title, body, tone]) => (
                        <div key={String(title)} className="flex gap-3 px-4 py-3">
                          <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", tone === "warning" ? "bg-amber-500" : tone === "danger" ? "bg-rose-500" : "bg-blue-500")} />
                          <div>
                            <p className="text-[11px] font-medium text-ink">{title}</p>
                            <p className="mt-0.5 text-[10px] leading-relaxed text-black/40">{body}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    <Link href="/quality" className="block border-t border-black/[0.06] px-4 py-2.5 text-[10px] font-medium text-azure hover:bg-black/[0.02]">
                      Open quality queue →
                    </Link>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>

            <div className="relative">
              <button
                onClick={() => setMenuOpen((value) => !value)}
                className="flex items-center gap-2 rounded-xl border border-black/[0.07] bg-white/70 py-1 pl-1 pr-2 transition hover:bg-white"
              >
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-[9px] font-semibold text-white">
                  {initials(user.fullName)}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block text-[11px] font-medium leading-tight text-ink">{user.fullName.split(" ")[0]}</span>
                  <span className="block text-[9px] leading-tight text-black/35">{roleLabel[user.role]}</span>
                </span>
                <ChevronDown className="h-3 w-3 text-black/30" />
              </button>
              <AnimatePresence>
                {menuOpen ? (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    className="absolute right-0 top-12 w-60 overflow-hidden rounded-2xl border border-black/[0.08] bg-white shadow-2xl"
                  >
                    <div className="border-b border-black/[0.06] px-4 py-3">
                      <p className="text-[12px] font-semibold">{user.fullName}</p>
                      <p className="mt-0.5 truncate text-[10px] text-black/35">{user.email}</p>
                      <Badge className="mt-2" tone="info">{roleLabel[user.role]}</Badge>
                    </div>
                    <div className="p-1.5">
                      <div className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[11px] text-black/50">
                        <span>Approval limit</span>
                        <span className="font-mono text-[10px] text-black/70">
                          ₹{(user.approvalLimitCents / 100).toLocaleString("en-IN")}
                        </span>
                      </div>
                      <button
                        onClick={async () => {
                          await signOut();
                          router.replace("/login");
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] text-rose-600 transition hover:bg-rose-500/[0.06]"
                      >
                        <LogOut className="h-3.5 w-3.5" /> Sign out
                      </button>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
