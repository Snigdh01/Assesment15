"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowDownRight,
  BrainCircuit,
  CalendarClock,
  CheckCircle2,
  Gauge,
  PackageSearch,
  Plus,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  TrendingUp,
  TriangleAlert
} from "lucide-react";
import { api, apiEnvelope } from "@/lib/api";
import type { Item, MrpPlan, OperationsAnalytics } from "@/lib/types";
import { date, inr, pct, qty, titleize } from "@/lib/format";
import { AreaChart, BarChart, Donut, ProgressBar } from "@/components/charts";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
  TableShell,
  Td,
  Th,
  useToast,
  cn
} from "@/components/ui";

interface DemandRow {
  itemId: string;
  quantity: string;
}

export default function AnalyticsPage() {
  const { push } = useToast();
  const [tab, setTab] = useState<"operations" | "mrp">("operations");
  const [demand, setDemand] = useState<DemandRow[]>([{ itemId: "", quantity: "100" }]);

  const operations = useQuery({
    queryKey: ["analytics", "operations"],
    queryFn: () => apiEnvelope<OperationsAnalytics>("/analytics/operations")
  });
  const mrp = useQuery({
    queryKey: ["analytics", "mrp"],
    queryFn: () => apiEnvelope<MrpPlan>("/analytics/mrp")
  });
  const items = useQuery({ queryKey: ["items"], queryFn: () => api<Item[]>("/items") });

  const custom = useQuery({
    queryKey: ["analytics", "mrp-custom", demand],
    queryFn: () =>
      apiEnvelope<MrpPlan>("/analytics/mrp", {
        method: "POST",
        body: {
          demand: demand
            .filter((row) => row.itemId && Number(row.quantity) > 0)
            .map((row) => ({ itemId: row.itemId, quantity: Number(row.quantity) }))
        }
      }),
    enabled: false
  });

  const source = (operations.data?.meta?.source ?? "fallback") as string;
  const mrpSource = ((custom.data ?? mrp.data)?.meta?.source ?? "fallback") as string;
  const data = operations.data?.data;
  const mrpData = (custom.data ?? mrp.data)?.data;

  const agingSegments = useMemo(
    () =>
      (data?.inventoryAging ?? []).map((bucket, index) => ({
        label: bucket.bucket,
        value: Math.round(bucket.valueCents / 100),
        color: ["#30d158", "#0a84ff", "#ff9f0a", "#ff375f"][index] ?? "#8e8e93"
      })),
    [data]
  );

  async function runMrp() {
    const rows = demand.filter((row) => row.itemId && Number(row.quantity) > 0);
    if (!rows.length) {
      push("error", "Add at least one demand line.");
      return;
    }
    const result = await custom.refetch();
    if (result.isError) push("error", "MRP engine could not be reached.");
    else push("success", "Material requirements exploded across the BOM.");
  }

  if (operations.isError) return <ErrorState message="Unable to load analytics" retry={() => operations.refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Intelligence"
        title="Analytics & MRP"
        description="Operational analytics and material requirements planning, powered by the Python planning service."
        actions={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1.5 text-[10px] font-medium text-black/50">
              <Server className="h-3 w-3" /> {titleize(source)}
            </span>
            <Button variant="secondary" onClick={() => { operations.refetch(); mrp.refetch(); }} loading={operations.isFetching}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </>
        }
      />

      <div className="mb-4 flex rounded-xl border border-black/[0.08] bg-white p-1">
        {([
          ["operations", "Operations analytics", Activity],
          ["mrp", "MRP planning", BrainCircuit]
        ] as const).map(([value, label, Icon]) => (
          <button
            key={String(value)}
            onClick={() => setTab(value as "operations" | "mrp")}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[11.5px] font-medium transition",
              tab === value ? "bg-ink text-white" : "text-black/45 hover:text-ink"
            )}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {tab === "operations" ? (
        operations.isLoading || !data ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-72 lg:col-span-2" />
            <Skeleton className="h-72" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {([
                ["Overall yield", pct(data.productionYield.overallPercent, 1), "Produced vs planned", Gauge, "text-azure"],
                ["Fulfillment rate", pct(data.fulfillment.fulfillmentRate, 1), `${data.fulfillment.total} dispatch orders`, TrendingUp, "text-emerald-600"],
                ["Inventory ageing", `${data.inventoryAging.reduce((sum, bucket) => sum + bucket.items, 0)}`, "Stock lots tracked", PackageSearch, "text-violet"],
                ["Downtime risk", `${data.downtime.estimatedHours}h`, `${data.downtime.onHold} orders on hold`, TriangleAlert, "text-amber-600"]
              ] as const).map(([label, value, hint, Icon, tone]) => (
                <Card key={String(label)} className="p-5">
                  <div className="flex items-start justify-between">
                    <p className="text-[11px] text-black/40">{label}</p>
                    <Icon className={cn("h-4 w-4", tone)} />
                  </div>
                  <p className="mt-2 text-[24px] font-semibold tracking-[-0.03em]">{value}</p>
                  <p className="text-[10px] text-black/30">{hint}</p>
                </Card>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="p-5 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[13px] font-semibold">Supplier performance</p>
                    <p className="mt-0.5 text-[11px] text-black/35">Composite score blends rating, on-time delivery and volume</p>
                  </div>
                  <Badge tone="info">{data.supplierPerformance.length} suppliers</Badge>
                </div>
                <div className="mt-4">
                  <TableShell className="rounded-none border-0">
                    <thead>
                      <tr>
                        <Th>Supplier</Th>
                        <Th className="text-right">Rating</Th>
                        <Th className="text-right">On-time</Th>
                        <Th className="text-right">Spend</Th>
                        <Th className="text-right">Share</Th>
                        <Th>Risk</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...data.supplierPerformance]
                        .sort((a, b) => b.score - a.score)
                        .map((supplier) => (
                          <tr key={supplier.supplierId}>
                            <Td className="font-medium text-ink">{supplier.name}</Td>
                            <Td className="text-right font-mono">{supplier.rating.toFixed(1)}</Td>
                            <Td className="text-right font-mono">{pct(supplier.onTimeRate * 100)}</Td>
                            <Td className="text-right font-mono text-[11px]">{inr(supplier.spendCents, true)}</Td>
                            <Td className="text-right">
                              <div className="ml-auto flex w-24 items-center gap-2">
                                <ProgressBar value={supplier.sharePercent} color="#0a84ff" />
                                <span className="font-mono text-[9px] text-black/40">{supplier.sharePercent}%</span>
                              </div>
                            </Td>
                            <Td>
                              <Badge tone={supplier.riskLevel === "high" ? "danger" : supplier.riskLevel === "medium" ? "warning" : "success"}>
                                {supplier.riskLevel}
                              </Badge>
                            </Td>
                          </tr>
                        ))}
                    </tbody>
                  </TableShell>
                </div>
              </Card>

              <Card className="p-5">
                <p className="text-[13px] font-semibold">Inventory ageing</p>
                <p className="mt-0.5 text-[11px] text-black/35">Value by days since last movement</p>
                <div className="mt-6 flex justify-center">
                  <Donut
                    segments={agingSegments}
                    centerValue={inr(agingSegments.reduce((sum, segment) => sum + segment.value, 0), true)}
                    centerLabel="value"
                  />
                </div>
                <div className="mt-5 space-y-2 border-t border-black/[0.05] pt-4">
                  {data.inventoryAging.map((bucket) => (
                    <div key={bucket.bucket} className="flex items-center justify-between text-[11px]">
                      <span className="text-black/45">{bucket.bucket}</span>
                      <span className="font-mono text-[10px] text-black/60">{bucket.items} lots</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Card className="p-5 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[13px] font-semibold">Production yield by item</p>
                    <p className="mt-0.5 text-[11px] text-black/35">Produced quantity against plan</p>
                  </div>
                  <Badge status="in_progress">Live</Badge>
                </div>
                <div className="mt-5">
                  {data.productionYield.byItem.length === 0 ? (
                    <EmptyState title="No completed production yet" description="Yield appears once work orders report output." />
                  ) : (
                    <BarChart
                      data={data.productionYield.byItem.map((item) => ({ label: item.sku, value: item.yieldPercent }))}
                      color="#7d5cff"
                      height={170}
                      formatter={(value) => pct(value, 1)}
                    />
                  )}
                </div>
              </Card>

              <Card className="p-5">
                <p className="text-[13px] font-semibold">Quality & dispatch</p>
                <p className="mt-0.5 text-[11px] text-black/35">Current disposition mix</p>
                <div className="mt-5 space-y-3">
                  {[
                    ["Passed batches", data.quality.passed ?? 0, "emerald"],
                    ["Pending inspections", data.quality.pending ?? 0, "amber"],
                    ["Failed batches", data.quality.failed ?? 0, "rose"],
                    ["Dispatched", data.fulfillment.byStatus.dispatched ?? 0, "blue"],
                    ["Delivered", data.fulfillment.byStatus.delivered ?? 0, "emerald"]
                  ].map(([label, value, tone]) => (
                    <div key={String(label)} className="flex items-center gap-3">
                      <span className={cn(
                        "h-2 w-2 rounded-full",
                        tone === "emerald" ? "bg-emerald-500" : tone === "amber" ? "bg-amber-500" : tone === "rose" ? "bg-rose-500" : "bg-blue-500"
                      )} />
                      <span className="flex-1 text-[11px] text-black/50">{label}</span>
                      <span className="font-mono text-[11px] text-black/70">{value}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-5 rounded-xl bg-black/[0.025] p-3 text-[10px] leading-relaxed text-black/40">
                  Generated {date(data.generatedAt, true)} by the FastAPI operations analytics engine.
                </div>
              </Card>
            </div>
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {([
              ["Plan horizon", `${mrpData?.horizonDays ?? 30} days`, CalendarClock],
              ["Demand lines", String(mrpData?.plan.length ?? 0), BrainCircuit],
              ["Shortages", String(mrpData?.shortages.length ?? 0), TriangleAlert],
              ["Capacity load", pct(mrpData?.capacity.utilisationPercent ?? 0, 1), Gauge]
            ] as const).map(([label, value, Icon]) => (
              <Card key={String(label)} className="p-5">
                <div className="flex items-start justify-between">
                  <p className="text-[11px] text-black/40">{label}</p>
                  <Icon className="h-4 w-4 text-black/25" />
                </div>
                <p className="mt-2 text-[22px] font-semibold tracking-[-0.03em]">{value}</p>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[13px] font-semibold">Material requirements plan</p>
                  <p className="mt-0.5 text-[11px] text-black/35">BOM explosion with net requirement and lead-time offset</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.04] px-2.5 py-1 text-[9px] text-black/45">
                  <Server className="h-3 w-3" /> {titleize(mrpSource)}
                </span>
              </div>
              <div className="mt-4">
                {mrp.isLoading || !mrpData ? (
                  <Skeleton className="h-64" />
                ) : mrpData.plan.length === 0 ? (
                  <EmptyState icon={<Sparkles className="h-5 w-5" />} title="No open demand" description="Plan a work order or add a demand line to generate requirements." />
                ) : (
                  <TableShell className="rounded-none border-0">
                    <thead>
                      <tr>
                        <Th>Item</Th>
                        <Th className="text-right">Gross</Th>
                        <Th className="text-right">On hand</Th>
                        <Th className="text-right">Safety</Th>
                        <Th className="text-right">Net</Th>
                        <Th className="text-right">Order qty</Th>
                        <Th>Earliest start</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {mrpData.plan.map((row) => (
                        <tr key={`${row.itemId}-${row.level ?? 0}`}>
                          <Td>
                            <p className="font-medium text-ink">{row.name}</p>
                            <p className="font-mono text-[9px] text-black/35">{row.sku}</p>
                          </Td>
                          <Td className="text-right font-mono">{qty(row.grossRequirement)}</Td>
                          <Td className="text-right font-mono text-black/45">{qty(row.onHand)}</Td>
                          <Td className="text-right font-mono text-black/45">{qty(row.safetyStock)}</Td>
                          <Td className={cn("text-right font-mono", row.shortage && "text-rose-600")}>{qty(row.netRequirement)}</Td>
                          <Td className="text-right font-mono">{qty(row.plannedOrderQty)}</Td>
                          <Td className="text-[10px] text-black/45">{row.earliestStart ? date(row.earliestStart) : "—"}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </TableShell>
                )}
              </div>
            </Card>

            <div className="space-y-4">
              <Card className="p-5">
                <p className="text-[13px] font-semibold">Simulate demand</p>
                <p className="mt-0.5 text-[11px] text-black/35">Explode a hypothetical build plan through every BOM level.</p>
                <div className="mt-4 space-y-2">
                  {demand.map((row, index) => (
                    <div key={index} className="grid grid-cols-[1.5fr_0.6fr_auto] gap-2">
                      <Select
                        value={row.itemId}
                        onChange={(event) => {
                          const next = [...demand];
                          next[index] = { ...row, itemId: event.target.value };
                          setDemand(next);
                        }}
                      >
                        <option value="">Select item</option>
                        {(items.data ?? []).map((item) => (
                          <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>
                        ))}
                      </Select>
                      <Input
                        type="number"
                        min={1}
                        value={row.quantity}
                        onChange={(event) => {
                          const next = [...demand];
                          next[index] = { ...row, quantity: event.target.value };
                          setDemand(next);
                        }}
                      />
                      <Button variant="ghost" size="sm" onClick={() => setDemand(demand.filter((_, i) => i !== index))} disabled={demand.length === 1}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setDemand([...demand, { itemId: "", quantity: "50" }])}>
                    <Plus className="h-3 w-3" /> Add line
                  </Button>
                  <Button size="sm" onClick={runMrp} loading={custom.isFetching} className="ml-auto">
                    <BrainCircuit className="h-3.5 w-3.5" /> Run MRP
                  </Button>
                </div>
              </Card>

              <Card className="p-5">
                <p className="text-[13px] font-semibold">Shortages</p>
                <div className="mt-3 space-y-2">
                  {(mrpData?.shortages ?? []).length === 0 ? (
                    <div className="flex items-center gap-2 rounded-xl bg-emerald-500/[0.06] px-3 py-3 text-[11px] text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" /> Every requirement is covered by stock.
                    </div>
                  ) : (
                    mrpData!.shortages.map((row) => (
                      <div key={row.itemId} className="flex items-center justify-between rounded-xl bg-rose-500/[0.05] px-3 py-2.5 text-[10.5px]">
                        <div>
                          <p className="text-black/60">{row.name}</p>
                          <p className="font-mono text-[9px] text-black/30">{row.sku}</p>
                        </div>
                        <span className="font-mono text-rose-700">short {qty(row.netRequirement)}</span>
                      </div>
                    ))
                  )}
                </div>
              </Card>

              <Card className="p-5">
                <p className="text-[13px] font-semibold">Capacity & assumptions</p>
                <div className="mt-3 space-y-2 text-[10.5px] text-black/45">
                  <div className="flex justify-between">
                    <span>Load</span><span className="font-mono">{mrpData?.capacity.loadHours ?? 0}h</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Available</span><span className="font-mono">{mrpData?.capacity.availableHours ?? 0}h</span>
                  </div>
                  <div className="pt-2">
                    <ProgressBar value={mrpData?.capacity.utilisationPercent ?? 0} color={(mrpData?.capacity.utilisationPercent ?? 0) > 90 ? "#ff375f" : "#30d158"} />
                  </div>
                  {(mrpData?.assumptions ?? []).map((assumption) => (
                    <p key={assumption} className="flex gap-1.5 leading-relaxed">
                      <ArrowDownRight className="mt-0.5 h-3 w-3 shrink-0" /> {assumption}
                    </p>
                  ))}
                </div>
              </Card>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="p-5">
              <p className="text-[13px] font-semibold">Planning benchmark</p>
              <p className="mt-0.5 text-[11px] text-black/35">Python engine throughput from the local benchmark suite</p>
              <div className="mt-4 flex items-end gap-4">
                <p className="text-[32px] font-semibold tracking-[-0.04em]">0.79<span className="ml-1 text-[13px] font-normal text-black/35">ms</span></p>
                <p className="pb-1 text-[10px] text-black/35">avg for 200 demand lines</p>
              </div>
              <div className="mt-3">
                <AreaChart values={[0.94, 0.88, 0.91, 0.83, 0.86, 0.79, 0.73]} color="#30d158" height={90} />
              </div>
            </Card>
            <Card className="p-5">
              <p className="text-[13px] font-semibold">Service topology</p>
              <p className="mt-0.5 text-[11px] text-black/35">Analytics calls are versioned and degrade gracefully</p>
              <div className="mt-4 space-y-2">
                {[
                  ["Next.js console", "Apps / web", "active"],
                  ["Express API", "apps/api · :4000", "active"],
                  ["FastAPI planning", "services/planning-analytics · :8001", source === "python-service" ? "active" : "warning"]
                ].map(([name, detail, status]) => (
                  <div key={name} className="flex items-center justify-between rounded-lg bg-black/[0.025] px-3 py-2 text-[10.5px]">
                    <div>
                      <p className="text-black/60">{name}</p>
                      <p className="font-mono text-[9px] text-black/30">{detail}</p>
                    </div>
                    <Badge status={status}>{status === "active" ? "Online" : "Fallback"}</Badge>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
