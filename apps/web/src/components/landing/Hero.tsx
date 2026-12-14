"use client";

import Link from "next/link";
import { motion, useMotionValue, useScroll, useSpring, useTransform } from "framer-motion";
import { useRef } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  CircleDot,
  Factory,
  Play,
  Radar,
  Sparkles,
  Truck
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { Counter } from "./Reveal";

const ease = [0.22, 1, 0.36, 1] as const;

export function Hero() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const mockY = useTransform(scrollYProgress, [0, 1], [0, 110]);
  const mockScale = useTransform(scrollYProgress, [0, 1], [1, 0.94]);
  const textY = useTransform(scrollYProgress, [0, 1], [0, 70]);
  const opacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);

  const tiltX = useMotionValue(0);
  const tiltY = useMotionValue(0);
  const rotateX = useSpring(useTransform(tiltY, [-0.5, 0.5], [7, -7]), { stiffness: 120, damping: 22 });
  const rotateY = useSpring(useTransform(tiltX, [-0.5, 0.5], [-8, 8]), { stiffness: 120, damping: 22 });

  return (
    <section ref={ref} className="relative min-h-[100svh] overflow-hidden bg-[#060608] pb-24 text-white">
      <div className="pointer-events-none absolute inset-0 grid-lines opacity-70" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[620px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_center,rgba(10,132,255,0.26),transparent_64%)] blur-2xl" />
      <div className="pointer-events-none absolute right-[-160px] top-[280px] h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle_at_center,rgba(125,92,255,0.22),transparent_66%)] blur-2xl" />
      <div className="pointer-events-none absolute left-[-180px] bottom-[60px] h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle_at_center,rgba(48,209,88,0.13),transparent_66%)] blur-2xl" />

      <div className="relative mx-auto max-w-6xl px-5 pt-32 sm:pt-40">
        <motion.div style={{ y: textY, opacity }} className="mx-auto max-w-3xl text-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.15, ease }}
            className="mx-auto mb-7 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[12px] text-white/65 backdrop-blur"
          >
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
            </span>
            SupplySphere 1.0 — now in production
            <Sparkles className="h-3 w-3 text-white/40" />
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 26 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.22, ease }}
            className="text-balance text-[46px] font-semibold leading-[0.98] tracking-[-0.055em] sm:text-[76px] lg:text-[88px]"
          >
            The operating system
            <span className="block text-gradient animate-shimmer">for manufacturing.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.36, ease }}
            className="mx-auto mt-6 max-w-xl text-[15px] leading-relaxed text-white/55 sm:text-[17px]"
          >
            Procurement, inventory, production and quality — one continuous thread.
            SupplySphere turns every purchase order, batch and pallet into a single,
            beautiful source of truth.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.46, ease }}
            className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
          >
            <Link
              href="/login"
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-sm font-semibold text-ink transition hover:bg-white/90"
            >
              Enter the console
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <a
              href="#platform"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-white/15 px-5 text-sm text-white/75 transition hover:border-white/30 hover:text-white"
            >
              <Play className="h-3.5 w-3.5 fill-white/80" />
              See how it works
            </a>
          </motion.div>
        </motion.div>

        <motion.div
          style={{ y: mockY, scale: mockScale, rotateX, rotateY, transformPerspective: 1400 }}
          onMouseMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            tiltX.set((event.clientX - rect.left) / rect.width - 0.5);
            tiltY.set((event.clientY - rect.top) / rect.height - 0.5);
          }}
          onMouseLeave={() => {
            tiltX.set(0);
            tiltY.set(0);
          }}
          initial={{ opacity: 0, y: 80 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.2, delay: 0.65, ease }}
          className="relative mx-auto mt-16 max-w-5xl sm:mt-20"
        >
          <div className="pointer-events-none absolute -inset-x-10 -top-6 bottom-0 rounded-[38px] bg-gradient-to-b from-white/[0.09] to-transparent blur-2xl" />
          <div className="relative overflow-hidden rounded-[24px] border border-white/[0.12] bg-[#0c0c10]/90 p-2 shadow-[0_60px_160px_rgba(0,0,0,0.7)] backdrop-blur-xl sm:rounded-[28px] sm:p-3">
            <div className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#101014] sm:rounded-[20px]">
              <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                </div>
                <div className="hidden items-center gap-2 rounded-md bg-white/[0.045] px-3 py-1 text-[10px] text-white/35 sm:flex">
                  <Radar className="h-3 w-3" />
                  app.supplysphere.io/console
                </div>
                <div className="flex items-center gap-2 text-[10px] text-white/40">
                  <CircleDot className="h-3 w-3 text-emerald-400" />
                  Live
                </div>
              </div>

              <div className="grid gap-3 p-3 sm:grid-cols-[184px_1fr] sm:p-4">
                <div className="hidden flex-col gap-1 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 sm:flex">
                  <div className="mb-4 px-1">
                    <Logo dark className="scale-[0.82] origin-left" />
                  </div>
                  {[
                    ["Overview", true],
                    ["Procurement", false],
                    ["Inventory", false],
                    ["Production", false],
                    ["Quality", false],
                    ["Dispatch", false]
                  ].map(([label, active]) => (
                    <div
                      key={String(label)}
                      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[11px] ${
                        active ? "bg-white/[0.07] text-white" : "text-white/40"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-azure" : "bg-white/15"}`} />
                      {label}
                    </div>
                  ))}
                  <div className="mt-auto rounded-xl border border-white/[0.06] bg-gradient-to-br from-azure/15 to-violet/10 p-3">
                    <p className="text-[10px] text-white/50">Materials reserved</p>
                    <p className="mt-1 text-[19px] font-semibold tracking-tight">98.4%</p>
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full w-[98%] rounded-full bg-gradient-to-r from-azure to-emerald-400" />
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-end justify-between gap-4 px-1">
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.16em] text-white/35">Today at a glance</p>
                      <p className="mt-1 text-[17px] font-semibold tracking-[-0.02em]">Good morning, Meera.</p>
                    </div>
                    <span className="hidden rounded-lg border border-white/10 px-2.5 py-1 text-[10px] text-white/45 sm:block">
                      Dec 14, 2026
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "Open POs", value: 12, tone: "text-azure" },
                      { label: "In production", value: 8, tone: "text-violet" },
                      { label: "On time", value: "97%", tone: "text-emerald-400" }
                    ].map((metric) => (
                      <div key={metric.label} className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-2.5 sm:p-3">
                        <p className="truncate text-[9px] text-white/35">{metric.label}</p>
                        <p className={`mt-1 text-[18px] font-semibold tracking-tight ${metric.tone}`}>{metric.value}</p>
                      </div>
                    ))}
                  </div>

                  <div className="grid gap-2 sm:grid-cols-[1.4fr_1fr]">
                    <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] text-white/45">Production throughput</p>
                        <span className="rounded-full bg-emerald-400/10 px-1.5 py-0.5 text-[8px] text-emerald-300">+14.8%</span>
                      </div>
                      <svg viewBox="0 0 300 90" className="mt-3 h-20 w-full" preserveAspectRatio="none">
                        <defs>
                          <linearGradient id="heroArea" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#0a84ff" stopOpacity="0.35" />
                            <stop offset="100%" stopColor="#0a84ff" stopOpacity="0" />
                          </linearGradient>
                        </defs>
                        <path
                          d="M0 72 C24 68, 34 48, 58 52 S92 66, 112 50 S150 22, 176 34 S214 58, 238 36 S276 18, 300 12 L300 90 L0 90 Z"
                          fill="url(#heroArea)"
                        />
                        <path
                          d="M0 72 C24 68, 34 48, 58 52 S92 66, 112 50 S150 22, 176 34 S214 58, 238 36 S276 18, 300 12"
                          fill="none"
                          stroke="#4da3ff"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-white/[0.025] p-3">
                      <p className="text-[10px] text-white/45">Batch traceability</p>
                      <div className="mt-3 space-y-2.5">
                        {[
                          ["Steel coil received", "done"],
                          ["Valve batch B-1204", "done"],
                          ["Quality released", "live"],
                          ["Dispatch ready", "next"]
                        ].map(([label, state]) => (
                          <div key={String(label)} className="flex items-center gap-2 text-[9px] text-white/45">
                            {state === "done" ? (
                              <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                            ) : state === "live" ? (
                              <span className="relative flex h-2.5 w-2.5 items-center justify-center">
                                <span className="absolute h-2.5 w-2.5 animate-ping rounded-full bg-azure/50" />
                                <span className="h-1.5 w-1.5 rounded-full bg-azure" />
                              </span>
                            ) : (
                              <span className="h-3 w-3 rounded-full border border-white/20" />
                            )}
                            {label}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <motion.div
            animate={{ y: [0, -12, 0] }}
            transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -right-3 top-24 hidden rounded-2xl border border-white/10 bg-[#111116]/90 p-3 shadow-2xl backdrop-blur-xl lg:block"
          >
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-400/10 text-emerald-300">
                <Boxes className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[9px] text-white/35">Reservation engine</p>
                <p className="text-[11px] font-medium text-white/80">Zero over-allocation</p>
              </div>
            </div>
          </motion.div>
          <motion.div
            animate={{ y: [0, 10, 0] }}
            transition={{ duration: 8, repeat: Infinity, ease: "easeInOut", delay: 1.4 }}
            className="absolute -left-4 bottom-20 hidden rounded-2xl border border-white/10 bg-[#111116]/90 p-3 shadow-2xl backdrop-blur-xl lg:block"
          >
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-azure/10 text-azure">
                <Truck className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[9px] text-white/35">Next dispatch</p>
                <p className="text-[11px] font-medium text-white/80">DSP-2026-0214 · 09:40</p>
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>

      <div className="relative mx-auto mt-16 grid max-w-4xl grid-cols-2 gap-6 border-t border-white/[0.07] px-5 pt-8 text-center sm:grid-cols-4">
        {[
          { value: 12.8, suffix: "M", label: "units traced" },
          { value: 99.98, suffix: "%", label: "ledger accuracy", decimals: 2 },
          { value: 340, suffix: "+", label: "production lines" },
          { value: 6, suffix: "", label: "roles, one truth" }
        ].map((stat) => (
          <div key={stat.label}>
            <Counter
              to={stat.value}
              suffix={stat.suffix}
              decimals={stat.decimals ?? 0}
              className="text-2xl font-semibold tracking-[-0.03em] text-white"
            />
            <p className="mt-1 text-[10px] uppercase tracking-[0.12em] text-white/30">{stat.label}</p>
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-paper" />
    </section>
  );
}
