"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Barcode,
  Boxes,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Factory,
  FileSpreadsheet,
  Fingerprint,
  FlaskConical,
  Gauge,
  GitBranch,
  Layers,
  LockKeyhole,
  PackageCheck,
  PackageOpen,
  ScanLine,
  ShieldCheck,
  Ship,
  Sparkles,
  Truck,
  Users,
  Warehouse,
  Zap
} from "lucide-react";
import { Counter, Reveal, item, stagger } from "./Reveal";

const modules = [
  { icon: Building2, title: "Suppliers", body: "Scorecards, approvals and supplier portal in one place." },
  { icon: ClipboardCheck, title: "Purchase orders", body: "Approval limits, tax, receipts and supplier acknowledgement." },
  { icon: PackageOpen, title: "Goods receipt", body: "Idempotent receiving with accepted and rejected quantities." },
  { icon: Layers, title: "Inventory ledger", body: "Every movement, immutable, with a running balance." },
  { icon: Warehouse, title: "Warehouses", body: "Plants, bins and stock distribution across locations." },
  { icon: GitBranch, title: "BOM", body: "Versioned bills of materials with scrap and availability checks." },
  { icon: Factory, title: "Work orders", body: "Plan, reserve, release, consume and produce." },
  { icon: Boxes, title: "Batches", body: "Quality-held output with full material genealogy." },
  { icon: FlaskConical, title: "Quality", body: "Sampling, defects and release or scrap decisions." },
  { icon: Truck, title: "Dispatch", body: "Release-checked shipments with carrier tracking." }
];

const roles = [
  { icon: ClipboardCheck, name: "Procurement", body: "Raise, negotiate and chase purchase orders." },
  { icon: Building2, name: "Supplier", body: "Acknowledge orders and confirm delivery windows." },
  { icon: Warehouse, name: "Warehouse", body: "Receive, reserve, adjust and dispatch stock." },
  { icon: Cpu, name: "Planner", body: "Build BOMs, plan work orders and run MRP." },
  { icon: FlaskConical, name: "Quality", body: "Inspect batches and release or reject output." },
  { icon: Gauge, name: "Finance", body: "Approve high-value commitments with audit." }
];

export function Sections() {
  return (
    <main className="relative overflow-hidden bg-paper">
      <section className="mx-auto max-w-5xl px-5 py-24 text-center sm:py-32">
        <Reveal>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-black/35">One system. Every handoff.</p>
          <h2 className="mx-auto mt-5 max-w-4xl text-balance text-[34px] font-semibold leading-[1.05] tracking-[-0.045em] text-ink sm:text-[56px]">
            Manufacturing isn’t a stack of spreadsheets.
            <span className="text-gradient-dark"> It’s a living system.</span>
          </h2>
        </Reveal>
        <Reveal delay={0.12}>
          <p className="mx-auto mt-6 max-w-2xl text-[15px] leading-relaxed text-black/50 sm:text-[17px]">
            SupplySphere connects the demand signal to the shop floor and the loading dock.
            No re-keying. No orphaned batches. No stock surprises at month end.
          </p>
        </Reveal>
      </section>

      <section id="platform" className="mx-auto max-w-6xl px-5 pb-24 sm:pb-32">
        <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <Reveal>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-black/35">The platform</p>
            <h3 className="mt-3 max-w-xl text-[30px] font-semibold leading-tight tracking-[-0.035em] sm:text-[42px]">
              Designed for the way factories actually work.
            </h3>
          </Reveal>
          <Reveal delay={0.1}>
            <Link href="/login" className="group inline-flex items-center gap-1.5 text-sm font-medium text-azure">
              Explore the live console
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </Reveal>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <Reveal className="lg:col-span-7">
            <div className="group relative h-full overflow-hidden rounded-[28px] bg-ink p-7 text-white sm:p-9">
              <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-azure/25 blur-3xl transition-opacity duration-700 group-hover:opacity-150" />
              <div className="relative flex h-full flex-col">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10 text-white">
                  <ClipboardCheck className="h-5 w-5" />
                </span>
                <h4 className="mt-6 max-w-sm text-[26px] font-semibold leading-tight tracking-[-0.03em]">
                  Procurement that thinks three steps ahead.
                </h4>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-white/50">
                  Approval limits, supplier scorecards and expected dates flow straight into
                  receiving — so the PO, the pallet and the payment always agree.
                </p>
                <div className="mt-7 rounded-2xl border border-white/10 bg-white/[0.045] p-4 backdrop-blur">
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.14em] text-white/35">Purchase order</p>
                      <p className="mt-1 font-mono text-xs text-white/80">PO-2026-0001</p>
                    </div>
                    <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-[10px] text-emerald-300">
                      Approved by finance
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-[10px]">
                    {[
                      ["Atlas Metals", "Supplier"],
                      ["₹50,150", "Value"],
                      ["20 Dec", "Expected"]
                    ].map(([value, label]) => (
                      <div key={label}>
                        <p className="text-white/70">{value}</p>
                        <p className="mt-0.5 text-white/30">{label}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center gap-1">
                    {[1, 1, 1, 0.7, 0].map((fill, index) => (
                      <div key={index} className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full rounded-full bg-azure" style={{ width: `${fill * 100}%` }} />
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex justify-between text-[9px] text-white/30">
                    <span>Draft</span>
                    <span>Approved</span>
                    <span>Sent</span>
                    <span>Received</span>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.08} className="lg:col-span-5">
            <div className="h-full rounded-[28px] border border-black/[0.06] bg-white p-7 sm:p-8">
              <div className="flex items-center justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-500/10 text-azure">
                  <Layers className="h-5 w-5" />
                </span>
                <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-medium text-emerald-700">
                  Balanced to the unit
                </span>
              </div>
              <h4 className="mt-6 text-[24px] font-semibold leading-tight tracking-[-0.03em]">
                A ledger that never blinks.
              </h4>
              <p className="mt-2 text-sm leading-relaxed text-black/45">
                Every receipt, issue, consumption and dispatch writes an immutable movement with a running balance.
              </p>
              <div className="mt-6 space-y-2">
                {[
                  ["Receipt", "+ 1,000 kg", "text-emerald-600"],
                  ["Reserved · WO-102", "− 96 kg", "text-black/45"],
                  ["Consumed · BATCH-1101", "− 72.8 kg", "text-black/45"],
                  ["Balance", "831.2 kg", "text-ink font-semibold"]
                ].map(([label, value, tone], index) => (
                  <div
                    key={String(label)}
                    className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-[11px] ${
                      index === 3 ? "bg-black/[0.035]" : "bg-transparent"
                    }`}
                  >
                    <span className="text-black/45">{label}</span>
                    <span className={`font-mono tabular-nums ${tone}`}>{value}</span>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.04} className="lg:col-span-4">
            <div className="h-full rounded-[28px] border border-black/[0.06] bg-white p-7">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-violet-500/10 text-violet">
                <Zap className="h-5 w-5" />
              </span>
              <h4 className="mt-6 text-[21px] font-semibold tracking-[-0.03em]">Atomic reservations</h4>
              <p className="mt-2 text-sm leading-relaxed text-black/45">
                When ten orders compete for the same steel, one wins cleanly. The rest are told exactly what is short.
              </p>
              <div className="mt-5 rounded-xl border border-amber-500/15 bg-amber-500/[0.06] p-3">
                <p className="flex items-center gap-1.5 text-[10px] font-medium text-amber-700">
                  <ShieldCheck className="h-3.5 w-3.5" /> INSUFFICIENT_MATERIAL
                </p>
                <p className="mt-1.5 font-mono text-[10px] leading-relaxed text-black/50">
                  RM-ALU-02 · short 41.6 kg
                  <br />
                  No partial reservation written.
                </p>
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.08} className="lg:col-span-4">
            <div className="h-full rounded-[28px] border border-black/[0.06] bg-white p-7">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-600">
                <FlaskConical className="h-5 w-5" />
              </span>
              <h4 className="mt-6 text-[21px] font-semibold tracking-[-0.03em]">Quality held by default</h4>
              <p className="mt-2 text-sm leading-relaxed text-black/45">
                Output lands in quarantine. Nothing ships until an inspector releases the batch.
              </p>
              <div className="mt-5 space-y-2">
                {[
                  ["BATCH-2026-1204", "On hold", "bg-amber-500/10 text-amber-700"],
                  ["BATCH-2026-1101", "Released", "bg-emerald-500/10 text-emerald-700"]
                ].map(([batch, status, tone]) => (
                  <div key={batch} className="flex items-center justify-between rounded-xl bg-black/[0.025] px-3 py-2.5">
                    <span className="font-mono text-[10px] text-black/55">{batch}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[9px] ${tone}`}>{status}</span>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.12} className="lg:col-span-4">
            <div className="h-full rounded-[28px] border border-black/[0.06] bg-white p-7">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange-500/10 text-ember">
                <ScanLine className="h-5 w-5" />
              </span>
              <h4 className="mt-6 text-[21px] font-semibold tracking-[-0.03em]">Scan. Don’t type.</h4>
              <p className="mt-2 text-sm leading-relaxed text-black/45">
                Barcodes and QR codes resolve instantly to items, batches, POs and dispatches.
              </p>
              <div className="mt-5 flex items-center gap-2 rounded-xl border border-dashed border-black/15 p-3">
                <Barcode className="h-7 w-7 text-black/35" />
                <div>
                  <p className="font-mono text-[10px] text-black/60">BATCH-2026-1101</p>
                  <p className="mt-0.5 text-[9px] text-black/35">Resolved · production output</p>
                </div>
                <BadgeCheck className="ml-auto h-4 w-4 text-emerald-500" />
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="modules" className="border-y border-black/[0.06] bg-white/60 py-24 sm:py-32">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal className="mx-auto max-w-2xl text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-black/35">Ten modules, one spine</p>
            <h3 className="mt-4 text-[32px] font-semibold leading-tight tracking-[-0.04em] sm:text-[46px]">
              Everything the factory touches.
            </h3>
            <p className="mt-4 text-sm leading-relaxed text-black/45">
              Each module is deep enough to run the floor, and designed to disappear into the whole.
            </p>
          </Reveal>
          <motion.div
            variants={stagger}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, margin: "-60px" }}
            className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          >
            {modules.map((module) => (
              <motion.div
                key={module.title}
                variants={item}
                whileHover={{ y: -4 }}
                className="rounded-2xl border border-black/[0.06] bg-white p-5 transition-shadow hover:shadow-[0_18px_40px_rgba(0,0,0,0.06)]"
              >
                <module.icon className="h-5 w-5 text-black/55" strokeWidth={1.6} />
                <p className="mt-4 text-[13px] font-semibold tracking-[-0.01em]">{module.title}</p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-black/40">{module.body}</p>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      <section id="traceability" className="relative overflow-hidden bg-[#070709] py-24 text-white sm:py-32">
        <div className="pointer-events-none absolute inset-0 grid-lines opacity-40" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[900px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(10,132,255,0.13),transparent_65%)] blur-2xl" />
        <div className="relative mx-auto max-w-6xl px-5">
          <div className="grid items-center gap-14 lg:grid-cols-2">
            <Reveal>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/35">Batch passport</p>
              <h3 className="mt-4 text-[34px] font-semibold leading-[1.05] tracking-[-0.045em] sm:text-[52px]">
                From purchase order
                <span className="block text-gradient animate-shimmer">to the loading dock.</span>
              </h3>
              <p className="mt-5 max-w-md text-sm leading-relaxed text-white/45">
                Open any finished batch and see the steel coil, the receipt, the work order,
                the inspector and the dispatch that carried it. One continuous, auditable thread.
              </p>
              <div className="mt-8 flex flex-wrap gap-2">
                {["PO", "Receipt", "Material", "Work order", "Batch", "Quality", "Dispatch"].map((step, index) => (
                  <span key={step} className="flex items-center gap-2">
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[10px] text-white/55">
                      {step}
                    </span>
                    {index < 6 ? <span className="h-px w-3 bg-white/15" /> : null}
                  </span>
                ))}
              </div>
            </Reveal>

            <Reveal delay={0.12}>
              <div className="relative rounded-[26px] border border-white/10 bg-white/[0.035] p-5 backdrop-blur-xl sm:p-7">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.16em] text-white/30">Production batch</p>
                    <p className="mt-1.5 font-mono text-sm text-white/85">BATCH-2026-1101</p>
                  </div>
                  <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-[10px] text-emerald-300">Released</span>
                </div>
                <div className="mt-6 space-y-0">
                  {[
                    { icon: Building2, title: "Atlas Metals & Alloys", meta: "PO-2026-0001 · 1,000 kg cold rolled steel", time: "04 Dec" },
                    { icon: PackageOpen, title: "Goods receipt GRN-2026-0104", meta: "Accepted 300 · rejected 0 · WH-RM-01", time: "10 Dec" },
                    { icon: Factory, title: "Work order WO-2026-0101", meta: "20 units · BOM v1 · 48.0 kg consumed", time: "11 Dec" },
                    { icon: FlaskConical, title: "Quality inspection QI-2026-0318", meta: "10 sampled · 0 defects · Kabir Shah", time: "12 Dec" },
                    { icon: Ship, title: "Dispatch DSP-2026-0201", meta: "Northstar Automation · BlueDart", time: "13 Dec" }
                  ].map((step, index, all) => (
                    <div key={step.title} className="relative flex gap-4 pb-5 last:pb-0">
                      {index < all.length - 1 ? (
                        <span className="absolute left-[15px] top-8 h-[calc(100%-20px)] w-px bg-white/10" />
                      ) : null}
                      <span className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/10 bg-[#101014] text-white/60">
                        <step.icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1 pt-0.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="truncate text-[12px] font-medium text-white/80">{step.title}</p>
                          <span className="shrink-0 text-[9px] text-white/25">{step.time}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-white/35">{step.meta}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/[0.08] pt-5">
                  {[
                    ["Genealogy", "Complete"],
                    ["Movements", "6 ledger rows"],
                    ["SLA", "On time"]
                  ].map(([label, value]) => (
                    <div key={label}>
                      <p className="text-[9px] uppercase tracking-[0.12em] text-white/25">{label}</p>
                      <p className="mt-1 text-[11px] text-white/70">{value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-24 sm:py-28">
        <div className="grid gap-6 rounded-[28px] border border-black/[0.06] bg-white p-8 sm:grid-cols-2 sm:p-12 lg:grid-cols-4">
          {[
            { value: 100, suffix: "%", label: "ledger coverage", copy: "Every movement, no exceptions." },
            { value: 0, suffix: "", label: "partial allocations", copy: "All-or-nothing reservations." },
            { value: 6, suffix: "", label: "role boundaries", copy: "Least privilege, enforced server-side." },
            { value: 1.4, suffix: "s", label: "avg MRP run", copy: "Planning that keeps up with demand." , decimals: 1 }
          ].map((stat) => (
            <div key={stat.label} className="border-black/[0.06] sm:border-l sm:pl-6 sm:first:border-l-0 sm:first:pl-0">
              <Counter
                to={stat.value}
                suffix={stat.suffix}
                decimals={stat.decimals ?? 0}
                className="text-[36px] font-semibold tracking-[-0.045em] text-ink"
              />
              <p className="mt-1 text-[12px] font-medium text-black/60">{stat.label}</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-black/35">{stat.copy}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="security" className="relative overflow-hidden bg-ink py-24 text-white sm:py-32">
        <div className="pointer-events-none absolute -left-40 top-0 h-[420px] w-[420px] rounded-full bg-violet/20 blur-3xl" />
        <div className="pointer-events-none absolute -right-32 bottom-0 h-[380px] w-[380px] rounded-full bg-azure/20 blur-3xl" />
        <div className="relative mx-auto max-w-6xl px-5">
          <div className="grid gap-14 lg:grid-cols-[0.9fr_1.1fr]">
            <Reveal>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/35">Industrial authorization</p>
              <h3 className="mt-4 text-[34px] font-semibold leading-[1.05] tracking-[-0.045em] sm:text-[50px]">
                Every role sees exactly
                <span className="block text-white/40">what it should.</span>
              </h3>
              <p className="mt-5 max-w-md text-sm leading-relaxed text-white/45">
                JWT sessions, resource-scoped access and a full audit trail. Suppliers see their orders.
                Warehouse operators see their plant. Finance sees the commitments that need a signature.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                {[
                  { icon: LockKeyhole, label: "JWT + refresh rotation" },
                  { icon: Fingerprint, label: "Resource scoping" },
                  { icon: ShieldCheck, label: "Approval limits" }
                ].map((item) => (
                  <span key={item.label} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-2 text-[11px] text-white/55">
                    <item.icon className="h-3.5 w-3.5 text-emerald-400" />
                    {item.label}
                  </span>
                ))}
              </div>
            </Reveal>
            <motion.div
              variants={stagger}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: "-60px" }}
              className="grid gap-3 sm:grid-cols-2"
            >
              {roles.map((role) => (
                <motion.div
                  key={role.name}
                  variants={item}
                  className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-5 backdrop-blur transition hover:border-white/20 hover:bg-white/[0.055]"
                >
                  <role.icon className="h-4 w-4 text-white/45" />
                  <p className="mt-4 text-[12px] font-medium text-white/85">{role.name}</p>
                  <p className="mt-1 text-[10px] leading-relaxed text-white/35">{role.body}</p>
                </motion.div>
              ))}
            </motion.div>
          </div>
          <Reveal delay={0.1}>
            <div className="mt-16 flex flex-col items-start justify-between gap-5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-6 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-400/10 text-emerald-300">
                  <PackageCheck className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[13px] font-medium text-white/85">Idempotent by design</p>
                  <p className="mt-0.5 text-[11px] text-white/35">Receipts and dispatches replay safely. Conflicts surface, never duplicate.</p>
                </div>
              </div>
              <span className="rounded-full border border-white/10 px-3 py-1.5 font-mono text-[10px] text-white/40">
                Idempotency-Key
              </span>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="relative overflow-hidden py-24 sm:py-32">
        <div className="pointer-events-none absolute left-1/2 top-0 h-[500px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(10,132,255,0.14),transparent_65%)] blur-3xl" />
        <div className="relative mx-auto max-w-3xl px-5 text-center">
          <Reveal>
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-black/[0.08] bg-white shadow-sm">
              <Sparkles className="h-5 w-5 text-azure" />
            </span>
            <h3 className="mt-7 text-[34px] font-semibold leading-[1.05] tracking-[-0.045em] sm:text-[52px]">
              Give every order,
              <span className="block text-gradient-dark">a perfect memory.</span>
            </h3>
            <p className="mx-auto mt-5 max-w-lg text-sm leading-relaxed text-black/45">
              Open the live demo console with seeded suppliers, purchase orders, batches and inspections.
              One click, no setup.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/login"
                className="group inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-sm font-medium text-white transition hover:bg-black/85"
              >
                Open SupplySphere
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <a href="#modules" className="inline-flex h-12 items-center rounded-full px-5 text-sm text-black/50 transition hover:text-ink">
                Browse the modules
              </a>
            </div>
          </Reveal>
        </div>
      </section>

      <footer className="border-t border-black/[0.06] bg-white/50 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-5 px-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <span className="text-sm font-semibold tracking-[-0.03em]">SupplySphere</span>
            <span className="text-[11px] text-black/35">The operating system for manufacturing.</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-[11px] text-black/40">
            <span>Assessment 15 · 2026</span>
            <a className="transition hover:text-ink" href="/docs">API docs</a>
            <Link className="transition hover:text-ink" href="/login">Sign in</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
