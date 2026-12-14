"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  ClipboardCheck,
  Factory,
  FlaskConical,
  PackageOpen,
  RefreshCw,
  ShieldCheck,
  Truck,
  Warehouse
} from "lucide-react";
import { api } from "@/lib/api";
import type { Role } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { DashboardData } from "@/lib/types";
import { date, inr, qty, titleize } from "@/lib/format";
import { AreaChart, BarChart, Donut, ProgressBar } from "@/components/charts";
import { Badge, Button, Card, ErrorState, PageHeader, Skeleton, Stat, TableShell, Td, Th } from "@/components/ui";

const pipelineColors: Record<string, string> = {
  planned: "#8e8e93",
  reserved: "#7d5cff",
  released: "#0a84ff",
  in_progress: "#ff9f0a",
  completed: "#30d158",
  on_hold: "#ff375f",
  cancelled: "#48484a"
};

export default function DashboardPage() {
  const { user, can } = useAuth();
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api<DashboardData>("/dashboard")
  });

  const firstName = user?.fullName.split(" ")[0] ?? "there";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  if (isError) {
    return <ErrorState message={error instanceof Error ? error.message : "Dashboard could not load"} retry={() => refetch()} />;
  }

  const kpis = data?.kpis;
  const quickActions: Array<{ href: string; label: string; icon: typeof PackageOpen; hint: string; roles: Role[] }> = [
    { href: "/receipts", label: "Receive material", icon: PackageOpen, hint: "Post a goods receipt", roles: ["procurement_officer", "warehouse_operator", "admin"] as Role[] },
    { href: "/work-orders", label: "Reserve materials", icon: Factory, hint: "All-or-nothing allocation", roles: ["production_planner", "warehouse_operator", "admin"] as Role[] },
    { href: "/quality", label: "Inspect a batch", icon: FlaskConical, hint: `${kpis?.pendingInspections ?? 0} waiting`, roles: ["quality_inspector", "production_planner", "admin"] as Role[] },
    { href: "/dispatch", label: "Create dispatch", icon: Truck, hint: `${kpis?.readyDispatches ?? 0} ready`, roles: ["warehouse_operator", "admin"] as Role[] }
  ].filter((action) => can(...action.roles));
  const pipelineSegments = (data?.pipeline ?? []).map((entry) => ({
    label: titleize(entry.status),
    value: entry.count,
    color: pipelineColors[entry.status] ?? "#8e8e93"
  }));

  return (
    <div>
      <PageHeader
        eyebrow={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
        title={`${greeting}, ${firstName}.`}
        description="A live view of procurement, production and the shop floor."
        actions={
          <>
            <Button variant="secondary" size="md" onClick={() => refetch()} loading={isFetching}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
            {can("production_planner", "admin") ? (
              <Link href="/work-orders">
                <Button size="md">
                  <Factory className="h-4 w-4" /> Plan production
                </Button>
              </Link>
            ) : null}
          </>
        }
      />

      {isLoading || !kpis ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-[124px]" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-80 lg:col-span-2" />
            <Skeleton className="h-80" />
          </div>
        </div>
      ) : (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Inventory value" value={inr(kpis.inventoryValueCents, true)} hint={`${qty(kpis.inventoryUnits)} units on hand`} icon={<Warehouse className="h-4 w-4" />} tone="info" />
            <Stat label="Open purchase orders" value={kpis.openPurchaseOrders} hint={`${kpis.pendingPurchaseOrders} awaiting approval`} icon={<ClipboardCheck className="h-4 w-4" />} tone="violet" />
            <Stat label="Production in flight" value={kpis.activeWorkOrders} hint={`${kpis.activeReservations} active reservations`} icon={<Factory className="h-4 w-4" />} tone="warning" />
            <Stat label="Quality queue" value={kpis.pendingInspections} hint={`${kpis.batchesOnHold} batches on hold`} icon={<FlaskConical className="h-4 w-4" />} tone="danger" />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold">Procurement spend</p>
                  <p className="mt-0.5 text-[11px] text-black/35">Committed value across purchase orders</p>
                </div>
                <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-medium text-emerald-700">
                  {inr((data?.spendTrend ?? []).reduce((sum, item) => sum + item.spend_cents, 0), true)} total
                </span>
              </div>
              <div className="mt-5">
                <AreaChart
                  values={(data?.spendTrend ?? []).map((item) => item.spend_cents / 100)}
                  labels={(data?.spendTrend ?? []).map((item) => item.month)}
                  height={158}
                  valueFormatter={(value) => `₹${Math.round(value).toLocaleString("en-IN")}`}
                />
              </div>
              <div className="mt-5 grid grid-cols-3 gap-3 border-t border-black/[0.05] pt-4">
                {[
                  ["Suppliers active", kpis.activeSuppliers],
                  ["SKUs tracked", kpis.activeItems],
                  ["Ready to dispatch", kpis.readyDispatches]
                ].map(([label, value]) => (
                  <div key={String(label)}>
                    <p className="text-[17px] font-semibold tracking-tight">{value}</p>
                    <p className="mt-0.5 text-[10px] text-black/35">{label}</p>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[13px] font-semibold">Order pipeline</p>
                  <p className="mt-0.5 text-[11px] text-black/35">Work orders by status</p>
                </div>
                <Link href="/work-orders" className="rounded-lg p-1.5 text-black/30 transition hover:bg-black/5 hover:text-black">
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </div>
              <div className="mt-6 flex justify-center">
                <Donut
                  segments={pipelineSegments}
                  centerValue={String((data?.pipeline ?? []).reduce((sum, entry) => sum + entry.count, 0))}
                  centerLabel="orders"
                />
              </div>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[13px] font-semibold">Warehouse mix</p>
                  <p className="mt-0.5 text-[11px] text-black/35">Units by location</p>
                </div>
                <Warehouse className="h-4 w-4 text-black/25" />
              </div>
              <div className="mt-5">
                <BarChart
                  data={(data?.warehouseMix ?? []).map((item) => ({ label: item.code.replace("WH-", ""), value: item.units }))}
                  color="#7d5cff"
                  formatter={(value) => `${qty(value)} u`}
                />
              </div>
              <div className="mt-4 space-y-2 border-t border-black/[0.05] pt-4">
                {(data?.warehouseMix ?? []).map((warehouse) => (
                  <div key={warehouse.code} className="flex items-center justify-between text-[11px]">
                    <span className="text-black/45">{warehouse.name}</span>
                    <span className="font-mono text-[10px] text-black/60">{qty(warehouse.units)}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="overflow-hidden lg:col-span-2">
              <div className="flex items-center justify-between px-5 pt-5">
                <div>
                  <p className="text-[13px] font-semibold">Low stock alerts</p>
                  <p className="mt-0.5 text-[11px] text-black/35">Below reorder point, net of reservations</p>
                </div>
                <Link href="/inventory" className="text-[11px] font-medium text-azure">View stock</Link>
              </div>
              {(data?.lowStock ?? []).length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-black/40">All materials are above their reorder points.</div>
              ) : (
                <div className="mt-4">
                  <TableShell className="rounded-none border-x-0 border-b-0">
                    <thead>
                      <tr>
                        <Th>Item</Th>
                        <Th>SKU</Th>
                        <Th className="text-right">On hand</Th>
                        <Th className="text-right">Reserved</Th>
                        <Th className="text-right">Reorder at</Th>
                        <Th>Coverage</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.lowStock.map((item) => (
                        <tr key={item.id} className="transition hover:bg-black/[0.015]">
                          <Td className="font-medium text-ink">{item.name}</Td>
                          <Td className="font-mono text-[11px] text-black/45">{item.sku}</Td>
                          <Td className="text-right font-mono">{qty(item.on_hand)} {item.uom}</Td>
                          <Td className="text-right font-mono text-black/45">{qty(item.reserved)}</Td>
                          <Td className="text-right font-mono text-black/45">{qty(item.reorder_point)}</Td>
                          <Td>
                            <div className="w-24">
                              <ProgressBar value={item.on_hand} max={item.reorder_point || 1} color="#ff9f0a" />
                            </div>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </TableShell>
                </div>
              )}
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[13px] font-semibold">Recent activity</p>
                  <p className="mt-0.5 text-[11px] text-black/35">Every action is written to the immutable audit trail</p>
                </div>
                {can("finance_officer", "quality_inspector", "admin") ? (
                  <Link href="/audit" className="text-[11px] font-medium text-azure">Full audit</Link>
                ) : null}
              </div>
              <div className="mt-4 divide-y divide-black/[0.04]">
                {(data?.recentActivity ?? []).slice(0, 6).map((activity) => (
                  <div key={activity.id} className="flex items-center gap-3 py-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-black/[0.04] text-black/35">
                      <Activity className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11.5px] text-black/70">{titleize(activity.action)}</p>
                      <p className="mt-0.5 text-[9.5px] text-black/30">
                        {activity.actor_name} · {titleize(activity.entity_type)}
                      </p>
                    </div>
                    <span className="shrink-0 text-[9px] text-black/25">{date(activity.created_at)}</span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-semibold">Quick actions</p>
                <ShieldCheck className="h-4 w-4 text-black/20" />
              </div>
              <div className="mt-4 grid gap-2">
                {quickActions.map((action) => (
                  <Link
                    key={action.href}
                    href={action.href}
                    className="group flex items-center gap-3 rounded-xl border border-black/[0.05] px-3 py-2.5 transition hover:border-black/10 hover:bg-black/[0.015]"
                  >
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-black/[0.04] text-black/50 group-hover:bg-ink group-hover:text-white">
                      <action.icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="flex-1">
                      <p className="text-[11px] font-medium text-ink">{action.label}</p>
                      <p className="text-[9px] text-black/35">{action.hint}</p>
                    </div>
                    <ArrowRight className="h-3 w-3 text-black/20 transition group-hover:text-black/50" />
                  </Link>
                ))}
              </div>
              <div className="mt-4 rounded-xl bg-gradient-to-br from-azure/[0.08] to-violet/[0.05] p-3.5">
                <div className="flex items-center gap-2 text-[10px] font-medium text-azure">
                  <Boxes className="h-3.5 w-3.5" /> Capstone guarantee
                </div>
                <p className="mt-1.5 text-[10px] leading-relaxed text-black/45">
                  Competing work orders can never over-allocate material. Reservations are atomic and traceable to every batch.
                </p>
              </div>
            </Card>
          </div>
        </motion.div>
      )}
    </div>
  );
}
