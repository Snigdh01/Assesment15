"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Boxes, Factory, GitBranch, Layers, Pause, Plus, Search, ShieldAlert, Trash2 } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Bom, Item, WarehouseRow, WorkOrder } from "@/lib/types";
import { date, qty, titleize } from "@/lib/format";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  TableShell,
  Td,
  Th,
  useToast,
  cn
} from "@/components/ui";

interface Shortage {
  sku: string;
  itemName?: string;
  required?: number;
  available?: number;
  shortfall?: number;
  uom?: string;
}

interface WorkOrderDetail extends WorkOrder {
  reservations?: Array<{ id: string; itemId: string; sku: string; itemName: string; uom: string; quantity: number; status: string; warehouseId: string }>;
  batches?: Array<{ id: string; batchNumber: string; status: string; quantity: number }>;
}

interface Traceability {
  workOrder: WorkOrderDetail;
  batches: Array<{
    batch: { id: string; batch_number: string; status: string; quantity: number; produced_at: string };
    components: Array<{ sku: string; item_name: string; quantity: number }>;
    ledger: Array<{ movement_type: string; quantity: number; reference_type: string; reference_id: string; created_at: string; note: string | null }>;
    dispatches: Array<{ dispatch_number: string; status: string; quantity: number }>;
  }>;
}

const priorityTone: Record<string, "neutral" | "warning" | "danger"> = {
  low: "neutral",
  normal: "neutral",
  high: "warning",
  urgent: "danger"
};

export default function WorkOrdersPage() {
  const { can } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [traceOpen, setTraceOpen] = useState(false);
  const [outputId, setOutputId] = useState<string | null>(null);
  const [outputQty, setOutputQty] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [shortages, setShortages] = useState<Shortage[]>([]);
  const [form, setForm] = useState({ bomId: "", quantityPlanned: "20", warehouseId: "", componentWarehouseId: "", priority: "normal" });

  const orders = useQuery({
    queryKey: ["work-orders", status],
    queryFn: () => api<WorkOrder[]>(`/work-orders?pageSize=100${status ? `&status=${status}` : ""}`)
  });
  const boms = useQuery({ queryKey: ["boms"], queryFn: () => api<Bom[]>("/boms") });
  const warehouses = useQuery({ queryKey: ["warehouses"], queryFn: () => api<WarehouseRow[]>("/warehouses") });
  const detail = useQuery({
    queryKey: ["work-order", detailId],
    queryFn: () => api<WorkOrderDetail>(`/work-orders/${detailId}`),
    enabled: !!detailId
  });
  const bomDetail = useQuery({
    queryKey: ["bom", form.bomId],
    queryFn: () => api<Bom>(`/boms/${form.bomId}`),
    enabled: !!form.bomId
  });
  const trace = useQuery({
    queryKey: ["work-order-trace", traceOpen ? detailId : null],
    queryFn: () => api<Traceability>(`/work-orders/${detailId}/traceability`),
    enabled: traceOpen && !!detailId
  });

  const filtered = useMemo(() => {
    const list = orders.data ?? [];
    if (!search) return list;
    const term = search.toLowerCase();
    return list.filter((order) => `${order.woNumber} ${order.sku} ${order.itemName}`.toLowerCase().includes(term));
  }, [orders.data, search]);

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ["work-orders"] });
    queryClient.invalidateQueries({ queryKey: ["work-order"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["inventory"] });
    queryClient.invalidateQueries({ queryKey: ["quality"] });
  }

  async function runAction(order: WorkOrder, path: string, message: string, body?: unknown) {
    const key = `${order.id}:${path}`;
    setBusy(key);
    setShortages([]);
    try {
      await api(`/work-orders/${order.id}/${path}`, { method: "POST", body });
      push("success", message);
      refresh();
    } catch (err) {
      if (err instanceof ApiError && err.code === "INSUFFICIENT_MATERIAL") {
        const details = err.details as { shortages?: Shortage[] } | undefined;
        setShortages(details?.shortages ?? []);
        setDetailId(order.id);
        push("error", "Materials are insufficient. Nothing was reserved.");
      } else {
        push("error", err instanceof ApiError ? err.message : "Action failed");
      }
    } finally {
      setBusy(null);
    }
  }

  async function createWo() {
    const versionId = bomDetail.data?.versions?.[0]?.id;
    if (!versionId) {
      push("error", "This BOM has no active version.");
      return;
    }
    setSubmitting(true);
    setShortages([]);
    try {
      await api("/work-orders", {
        method: "POST",
        body: {
          bomVersionId: versionId,
          quantityPlanned: Number(form.quantityPlanned),
          warehouseId: form.warehouseId,
          componentWarehouseId: form.componentWarehouseId || undefined,
          priority: form.priority,
          plannedStart: new Date().toISOString().slice(0, 10)
        }
      });
      push("success", "Work order planned. Materials can now be reserved.");
      setOpen(false);
      setForm({ ...form, bomId: "", quantityPlanned: "20" });
      refresh();
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not create work order");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitOutput() {
    if (!outputId) return;
    setSubmitting(true);
    try {
      await api(`/work-orders/${outputId}/output`, { method: "POST", body: { quantity: Number(outputQty) } });
      push("success", "Production output received into a quality-held batch.");
      setOutputId(null);
      setOutputQty("");
      refresh();
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not record output");
    } finally {
      setSubmitting(false);
    }
  }

  if (orders.isError) return <ErrorState message="Unable to load work orders" retry={() => orders.refetch()} />;

  const rawWarehouses = (warehouses.data ?? []).filter((warehouse) => ["raw", "mixed"].includes(warehouse.type));
  const finishedWarehouses = (warehouses.data ?? []).filter((warehouse) => ["finished", "mixed"].includes(warehouse.type));

  return (
    <div>
      <PageHeader
        eyebrow="Production"
        title="Work orders"
        description="Reserve scarce materials atomically, consume them into production and receive traceable output."
        actions={can("production_planner") ? <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Plan work order</Button> : null}
      />

      <div className="mb-4 rounded-2xl border border-violet-500/15 bg-gradient-to-r from-violet-500/[0.06] to-blue-500/[0.03] px-4 py-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-violet-500/10 text-violet">
            <ShieldAlert className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[11.5px] font-medium text-violet-900/80">Capstone · no over-allocation</p>
            <p className="mt-0.5 text-[10.5px] leading-relaxed text-black/45">
              Reserving a work order is all-or-nothing. If any component is short, no reservation is written and the exact shortfall is returned.
            </p>
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search work order or SKU" className="pl-9" />
        </div>
        <Select value={status} onChange={(event) => setStatus(event.target.value)} className="w-auto min-w-[150px]">
          <option value="">All statuses</option>
          {["planned", "reserved", "released", "in_progress", "completed", "on_hold", "cancelled"].map((value) => (
            <option key={value} value={value}>{titleize(value)}</option>
          ))}
        </Select>
        <span className="ml-auto text-[11px] text-black/35">{filtered.length} work orders</span>
      </div>

      {orders.isLoading ? (
        <Skeleton className="h-96" />
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<Factory className="h-5 w-5" />} title="No work orders" description="Plan a work order from an active BOM to begin production." /></Card>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Work order</Th>
              <Th>Output</Th>
              <Th>Priority</Th>
              <Th className="text-right">Planned</Th>
              <Th className="text-right">Produced</Th>
              <Th>Progress</Th>
              <Th>Materials</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((order) => {
              const progress = order.quantityPlanned ? Math.min(100, (order.quantityProduced / order.quantityPlanned) * 100) : 0;
              return (
                <tr key={order.id} className="transition hover:bg-black/[0.015]">
                  <Td>
                    <button onClick={() => setDetailId(order.id)} className="font-mono text-[11px] font-medium text-ink hover:text-azure">{order.woNumber}</button>
                    <p className="mt-0.5 text-[9px] text-black/30">{order.bomNumber} · {order.warehouseCode}</p>
                  </Td>
                  <Td>
                    <p className="font-medium text-ink">{order.itemName}</p>
                    <p className="font-mono text-[9px] text-black/35">{order.sku}</p>
                  </Td>
                  <Td><Badge tone={priorityTone[order.priority] ?? "neutral"}>{order.priority}</Badge></Td>
                  <Td className="text-right font-mono">{qty(order.quantityPlanned)}</Td>
                  <Td className="text-right font-mono">{qty(order.quantityProduced)}</Td>
                  <Td>
                    <div className="flex w-28 items-center gap-2">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-black/[0.06]">
                        <div className={cn("h-full rounded-full", order.status === "completed" ? "bg-emerald-500" : "bg-azure")} style={{ width: `${progress}%` }} />
                      </div>
                      <span className="font-mono text-[9px] text-black/35">{Math.round(progress)}%</span>
                    </div>
                  </Td>
                  <Td className="font-mono text-[10px] text-black/45">{order.activeReservations} res.</Td>
                  <Td><Badge status={order.status} /></Td>
                  <Td>
                    <div className="flex items-center justify-end gap-1">
                      {can("production_planner", "warehouse_operator") && order.status === "planned" ? (
                        <Button size="sm" onClick={() => runAction(order, "reserve", "Materials reserved atomically.")} loading={busy === `${order.id}:reserve`}>
                          Reserve
                        </Button>
                      ) : null}
                      {can("production_planner") && order.status === "reserved" ? (
                        <Button size="sm" onClick={() => runAction(order, "release", "Work order released to the floor.")} loading={busy === `${order.id}:release`}>
                          Release
                        </Button>
                      ) : null}
                      {can("warehouse_operator", "production_planner") && order.status === "released" ? (
                        <Button size="sm" onClick={() => runAction(order, "consume", "Materials consumed into production.")} loading={busy === `${order.id}:consume`}>
                          Consume
                        </Button>
                      ) : null}
                      {can("warehouse_operator", "production_planner") && ["in_progress", "released"].includes(order.status) ? (
                        <Button size="sm" variant="success" onClick={() => {
                          setOutputId(order.id);
                          setOutputQty(String(Math.max(0, order.quantityPlanned - order.quantityProduced)));
                        }}>
                          Output
                        </Button>
                      ) : null}
                      <button onClick={() => setDetailId(order.id)} className="grid h-7 w-7 place-items-center rounded-lg text-black/30 hover:bg-black/5 hover:text-black" title="Details">
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableShell>
      )}

      <Modal
        open={!!detailId}
        onClose={() => { setDetailId(null); setShortages([]); }}
        title={detail.data?.woNumber ?? "Work order"}
        description={detail.data ? `${detail.data.itemName} · ${detail.data.sku}` : undefined}
        width="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => { setDetailId(null); setShortages([]); }}>Close</Button>
            {detail.data && can("production_planner") && ["planned", "reserved", "released", "in_progress", "on_hold"].includes(detail.data.status) ? (
              <Button variant="secondary" onClick={() => runAction(detail.data!, "cancel", "Work order cancelled and reservations released.")}>
                <Trash2 className="h-4 w-4" /> Cancel order
              </Button>
            ) : null}
            {detail.data ? (
              <Button variant="secondary" onClick={() => setTraceOpen(true)}>
                <Layers className="h-4 w-4" /> Traceability
              </Button>
            ) : null}
          </>
        }
      >
        {detail.isLoading || !detail.data ? (
          <Skeleton className="h-64" />
        ) : (
          <div className="space-y-5">
            {shortages.length ? (
              <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] p-4">
                <p className="flex items-center gap-2 text-[11px] font-semibold text-rose-700">
                  <AlertTriangle className="h-4 w-4" /> Reservation rejected · INSUFFICIENT_MATERIAL
                </p>
                <p className="mt-1 text-[10px] text-rose-900/50">The transaction rolled back. No partial allocations were written.</p>
                <div className="mt-3 space-y-1.5">
                  {shortages.map((shortage) => (
                    <div key={shortage.sku} className="flex items-center justify-between rounded-lg bg-white/70 px-3 py-2 text-[10px]">
                      <span className="font-mono text-black/60">{shortage.sku}</span>
                      <span className="text-rose-700">short {qty(shortage.shortfall ?? 0)} {shortage.uom ?? ""}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Status", titleize(detail.data.status)],
                ["Priority", titleize(detail.data.priority)],
                ["Planned", qty(detail.data.quantityPlanned)],
                ["Produced", qty(detail.data.quantityProduced)]
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-black/[0.025] p-3">
                  <p className="text-[10px] text-black/35">{label}</p>
                  <p className="mt-1 text-[12px] font-medium text-ink">{value}</p>
                </div>
              ))}
            </div>

            {(detail.data.reservations ?? []).length ? (
              <div>
                <p className="mb-2 text-[11px] font-medium text-black/55">Material reservations</p>
                <div className="space-y-1.5">
                  {detail.data.reservations!.map((reservation) => (
                    <div key={reservation.id} className="flex items-center justify-between rounded-lg bg-black/[0.025] px-3 py-2 text-[10.5px]">
                      <div>
                        <p className="text-black/60">{reservation.itemName}</p>
                        <p className="font-mono text-[9px] text-black/30">{reservation.sku}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-black/60">{qty(reservation.quantity)} {reservation.uom}</span>
                        <Badge status={reservation.status} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {(detail.data.batches ?? []).length ? (
              <div>
                <p className="mb-2 text-[11px] font-medium text-black/55">Production batches</p>
                <div className="space-y-1.5">
                  {detail.data.batches!.map((batch) => (
                    <div key={batch.id} className="flex items-center justify-between rounded-lg border border-black/[0.05] px-3 py-2 text-[10.5px]">
                      <span className="font-mono text-black/60">{batch.batchNumber}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-black/40">{qty(batch.quantity)} units</span>
                        <Badge status={batch.status} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 border-t border-black/[0.06] pt-4">
              {can("production_planner", "warehouse_operator") && detail.data.status === "planned" ? (
                <Button size="sm" onClick={() => runAction(detail.data!, "reserve", "Materials reserved atomically.")} loading={busy === `${detail.data.id}:reserve`}>Reserve materials</Button>
              ) : null}
              {can("production_planner") && detail.data.status === "reserved" ? (
                <Button size="sm" onClick={() => runAction(detail.data!, "release", "Work order released.")} loading={busy === `${detail.data.id}:release`}>Release to floor</Button>
              ) : null}
              {can("warehouse_operator", "production_planner") && detail.data.status === "released" ? (
                <Button size="sm" onClick={() => runAction(detail.data!, "consume", "Materials consumed.")} loading={busy === `${detail.data.id}:consume`}>Consume materials</Button>
              ) : null}
              {can("production_planner", "quality_inspector") && ["reserved", "released", "in_progress"].includes(detail.data.status) ? (
                <Button size="sm" variant="secondary" onClick={() => runAction(detail.data!, "hold", "Work order placed on hold.", { reason: "Placed on hold from the operations console" })}>
                  <Pause className="h-3.5 w-3.5" /> Place on hold
                </Button>
              ) : null}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={traceOpen}
        onClose={() => setTraceOpen(false)}
        title="Batch traceability"
        description={detail.data ? `${detail.data.woNumber} · ${detail.data.sku}` : undefined}
        width="max-w-3xl"
        footer={<Button variant="secondary" onClick={() => setTraceOpen(false)}>Close</Button>}
      >
        {trace.isLoading || !trace.data ? (
          <Skeleton className="h-64" />
        ) : trace.data.batches.length === 0 ? (
          <EmptyState icon={<Boxes className="h-5 w-5" />} title="No batches produced yet" description="Record production output to create a traceable batch." />
        ) : (
          <div className="space-y-5">
            {trace.data.batches.map((entry) => (
              <div key={entry.batch.id} className="rounded-xl border border-black/[0.07] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.05] pb-3">
                  <div>
                    <p className="font-mono text-[12px] font-medium text-ink">{entry.batch.batch_number}</p>
                    <p className="mt-0.5 text-[9.5px] text-black/35">Produced {date(entry.batch.produced_at)} · {qty(entry.batch.quantity)} units</p>
                  </div>
                  <Badge status={entry.batch.status} />
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.12em] text-black/30">Material genealogy</p>
                    <div className="mt-2 space-y-1.5">
                      {entry.components.map((component) => (
                        <div key={component.sku} className="flex justify-between text-[10px]">
                          <span className="text-black/50">{component.sku}</span>
                          <span className="font-mono text-black/40">{qty(component.quantity)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.12em] text-black/30">Ledger & dispatch</p>
                    <div className="mt-2 space-y-1.5">
                      {entry.ledger.slice(0, 3).map((row, index) => (
                        <div key={index} className="flex justify-between text-[10px]">
                          <span className="text-black/50">{titleize(row.movement_type)}</span>
                          <span className={cn("font-mono", row.quantity < 0 ? "text-rose-600" : "text-emerald-700")}>{row.quantity > 0 ? "+" : ""}{qty(row.quantity)}</span>
                        </div>
                      ))}
                      {entry.dispatches.map((dispatch) => (
                        <div key={dispatch.dispatch_number} className="flex justify-between text-[10px]">
                          <span className="text-black/50">{dispatch.dispatch_number}</span>
                          <span className="font-mono text-black/40">{qty(dispatch.quantity)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        open={!!outputId}
        onClose={() => setOutputId(null)}
        title="Record production output"
        description="Output is received into a quality-held batch. It cannot be dispatched until released."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOutputId(null)}>Cancel</Button>
            <Button loading={submitting} onClick={submitOutput} disabled={!outputQty || Number(outputQty) <= 0}>Receive output</Button>
          </>
        }
      >
        <Field label="Quantity produced"><Input type="number" min={0.001} value={outputQty} onChange={(event) => setOutputQty(event.target.value)} /></Field>
        <div className="mt-4 rounded-xl bg-blue-500/[0.05] px-4 py-3 text-[10px] leading-relaxed text-blue-900/60">
          The batch is created with a QR code. Quality inspection is auto-created in the pending queue.
        </div>
      </Modal>

      {can("production_planner") ? (
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="Plan a work order"
          description="Choose an active BOM version. Materials are reserved in a separate atomic step."
          width="max-w-xl"
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button loading={submitting} onClick={createWo} disabled={!form.bomId || !form.warehouseId || Number(form.quantityPlanned) <= 0}>Create work order</Button>
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Bill of materials" className="sm:col-span-2">
              <Select value={form.bomId} onChange={(event) => setForm({ ...form, bomId: event.target.value })}>
                <option value="">Select an active BOM</option>
                {(boms.data ?? []).filter((bom) => bom.status === "active").map((bom) => (
                  <option key={bom.id} value={bom.id}>{bom.bomNumber} · {bom.name}</option>
                ))}
              </Select>
            </Field>
            {bomDetail.data?.versions?.[0] ? (
              <div className="sm:col-span-2 rounded-xl bg-black/[0.025] px-4 py-2.5 text-[10px] text-black/45">
                Active version <span className="font-mono">v{bomDetail.data.versions[0].version}</span> · {bomDetail.data.versions[0].lines.length} components · yield {qty(bomDetail.data.versions[0].yieldQuantity)}
              </div>
            ) : null}
            <Field label="Quantity planned"><Input type="number" min={0.001} value={form.quantityPlanned} onChange={(event) => setForm({ ...form, quantityPlanned: event.target.value })} /></Field>
            <Field label="Priority">
              <Select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
                {["low", "normal", "high", "urgent"].map((value) => <option key={value}>{value}</option>)}
              </Select>
            </Field>
            <Field label="Finished goods warehouse">
              <Select value={form.warehouseId} onChange={(event) => setForm({ ...form, warehouseId: event.target.value })}>
                <option value="">Select warehouse</option>
                {finishedWarehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}
              </Select>
            </Field>
            <Field label="Component warehouse">
              <Select value={form.componentWarehouseId} onChange={(event) => setForm({ ...form, componentWarehouseId: event.target.value })}>
                <option value="">Default raw-material warehouse</option>
                {rawWarehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>)}
              </Select>
            </Field>
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-black/[0.06] px-4 py-3 text-[10px] text-black/40">
            <GitBranch className="h-3.5 w-3.5" /> Components and scrap are snapshotted onto the work order at planning time.
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
