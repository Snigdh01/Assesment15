"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, PackageCheck, Plus, Search, Ship, Truck } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { DispatchOrder, WarehouseRow } from "@/lib/types";
import { date, inr, qty, titleize } from "@/lib/format";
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
  useToast
} from "@/components/ui";

interface Batch {
  id: string;
  batchNumber: string;
  itemId: string;
  sku: string;
  itemName: string;
  uom: string;
  quantity: number;
  allocated: number;
  available: number;
  warehouseId: string;
  warehouseCode: string;
  status: string;
  producedAt: string;
}

export default function DispatchPage() {
  const { can } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [shipId, setShipId] = useState<string | null>(null);
  const [carrier, setCarrier] = useState("BlueDart Surface");
  const [tracking, setTracking] = useState("");
  const [form, setForm] = useState({ warehouseId: "", customerName: "", destination: "", carrier: "BlueDart Surface", batchId: "", quantity: "1", unitPriceCents: "1000" });

  const orders = useQuery({
    queryKey: ["dispatch", status],
    queryFn: () => api<DispatchOrder[]>(`/dispatch-orders?pageSize=100${status ? `&status=${status}` : ""}`)
  });
  const warehouses = useQuery({ queryKey: ["warehouses"], queryFn: () => api<WarehouseRow[]>("/warehouses") });
  const batches = useQuery({ queryKey: ["released-batches"], queryFn: () => api<Batch[]>("/inventory/batches?status=released") });
  const detail = useQuery({
    queryKey: ["dispatch", "detail", detailId],
    queryFn: () => api<DispatchOrder>(`/dispatch-orders/${detailId}`),
    enabled: !!detailId
  });

  const filtered = useMemo(() => {
    const list = orders.data ?? [];
    const next = status ? list.filter((order) => order.status === status) : list;
    if (!search) return next;
    const term = search.toLowerCase();
    return next.filter((order) => `${order.dispatchNumber} ${order.customerName} ${order.destination}`.toLowerCase().includes(term));
  }, [orders.data, status, search]);

  const availableBatches = useMemo(
    () => (batches.data ?? []).filter((batch) => batch.available > 0 && (!form.warehouseId || batch.warehouseId === form.warehouseId)),
    [batches.data, form.warehouseId]
  );
  const selectedBatch = availableBatches.find((batch) => batch.id === form.batchId);

  useEffect(() => {
    if (!selectedBatch) return;
    setForm((current) => ({
      ...current,
      warehouseId: selectedBatch.warehouseId,
      quantity: String(selectedBatch.available),
      unitPriceCents: current.unitPriceCents === "1000" ? "100000" : current.unitPriceCents
    }));
  }, [selectedBatch?.id]);

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ["dispatch"] });
    queryClient.invalidateQueries({ queryKey: ["released-batches"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["inventory"] });
  }

  async function createDispatch() {
    if (!selectedBatch) {
      push("error", "Select a released batch first.");
      return;
    }
    setSubmitting(true);
    try {
      await api("/dispatch-orders", {
        method: "POST",
        body: {
          warehouseId: selectedBatch.warehouseId,
          customerName: form.customerName,
          destination: form.destination,
          carrier: form.carrier || undefined,
          lines: [
            {
              itemId: selectedBatch.itemId,
              batchId: selectedBatch.id,
              quantity: Number(form.quantity),
              unitPriceCents: Math.round(Number(form.unitPriceCents) || 0)
            }
          ]
        }
      });
      push("success", "Dispatch created and ready to ship.");
      setOpen(false);
      setForm({ warehouseId: "", customerName: "", destination: "", carrier: "BlueDart Surface", batchId: "", quantity: "1", unitPriceCents: "1000" });
      refresh();
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not create dispatch");
    } finally {
      setSubmitting(false);
    }
  }

  async function markDispatched() {
    if (!shipId) return;
    setSubmitting(true);
    try {
      await api(`/dispatch-orders/${shipId}/dispatch`, {
        method: "POST",
        headers: { "Idempotency-Key": `ui-dsp-${crypto.randomUUID()}` },
        body: { carrier: carrier || undefined, trackingNumber: tracking || undefined }
      });
      push("success", "Shipment dispatched. Stock ledger updated.");
      setShipId(null);
      setTracking("");
      refresh();
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not dispatch shipment");
    } finally {
      setSubmitting(false);
    }
  }

  if (orders.isError) return <ErrorState message="Unable to load dispatch orders" retry={() => orders.refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Outbound"
        title="Dispatch"
        description="Ship only quality-released batches. Dispatch movements are written to the stock ledger."
        actions={can("warehouse_operator") ? <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Create dispatch</Button> : null}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          ["Ready to ship", (orders.data ?? []).filter((order) => order.status === "ready").length, "Packed and waiting"],
          ["In transit", (orders.data ?? []).filter((order) => order.status === "dispatched").length, "With the carrier"],
          ["Delivered", (orders.data ?? []).filter((order) => order.status === "delivered").length, "Proof of delivery logged"]
        ].map(([label, value, hint]) => (
          <Card key={String(label)} className="p-5">
            <p className="text-[11px] text-black/40">{label}</p>
            <p className="mt-2 text-[24px] font-semibold tracking-[-0.03em]">{value}</p>
            <p className="text-[10px] text-black/30">{hint}</p>
          </Card>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search dispatch or customer" className="pl-9" />
        </div>
        <Select value={status} onChange={(event) => setStatus(event.target.value)} className="w-auto min-w-[150px]">
          <option value="">All statuses</option>
          {["ready", "dispatched", "delivered", "cancelled"].map((value) => <option key={value}>{value}</option>)}
        </Select>
        <span className="ml-auto text-[11px] text-black/35">{filtered.length} shipments</span>
      </div>

      {orders.isLoading ? (
        <Skeleton className="h-80" />
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<Truck className="h-5 w-5" />} title="No dispatches" description="Create a dispatch from a quality-released batch." /></Card>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Dispatch</Th>
              <Th>Customer</Th>
              <Th>Destination</Th>
              <Th>Carrier</Th>
              <Th className="text-right">Lines</Th>
              <Th className="text-right">Quantity</Th>
              <Th className="text-right">Value</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((order) => (
              <tr key={order.id} className="transition hover:bg-black/[0.015]">
                <Td>
                  <button onClick={() => setDetailId(order.id)} className="font-mono text-[11px] font-medium text-ink hover:text-azure">{order.dispatchNumber}</button>
                  <p className="mt-0.5 text-[9px] text-black/30">{date(order.createdAt)}</p>
                </Td>
                <Td className="font-medium text-ink">{order.customerName}</Td>
                <Td className="text-[11px] text-black/50"><span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {order.destination}</span></Td>
                <Td className="text-[11px] text-black/50">{order.carrier ?? "—"}</Td>
                <Td className="text-right font-mono">{order.lineCount}</Td>
                <Td className="text-right font-mono">{qty(order.totalQuantity)}</Td>
                <Td className="text-right font-mono text-[11px]">{inr(order.valueCents)}</Td>
                <Td><Badge status={order.status} /></Td>
                <Td>
                  {can("warehouse_operator") && order.status === "ready" ? (
                    <Button size="sm" onClick={() => {
                      setShipId(order.id);
                      setCarrier(order.carrier ?? "BlueDart Surface");
                      setTracking("");
                    }}>
                      <Ship className="h-3.5 w-3.5" /> Dispatch
                    </Button>
                  ) : can("warehouse_operator") && order.status === "dispatched" ? (
                    <Button size="sm" variant="secondary" onClick={async () => {
                      try {
                        await api(`/dispatch-orders/${order.id}/delivered`, { method: "POST" });
                        push("success", "Marked as delivered.");
                        refresh();
                      } catch (err) {
                        push("error", err instanceof ApiError ? err.message : "Could not mark delivered");
                      }
                    }}>
                      <PackageCheck className="h-3.5 w-3.5" /> Delivered
                    </Button>
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <Modal
        open={!!detailId}
        onClose={() => setDetailId(null)}
        title={detail.data?.dispatchNumber ?? "Dispatch"}
        description={detail.data ? `${detail.data.customerName} · ${detail.data.destination}` : undefined}
        width="max-w-2xl"
        footer={<Button variant="secondary" onClick={() => setDetailId(null)}>Close</Button>}
      >
        {detail.isLoading || !detail.data ? <Skeleton className="h-48" /> : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Status", titleize(detail.data.status)],
                ["Carrier", detail.data.carrier ?? "—"],
                ["Tracking", detail.data.trackingNumber ?? "—"],
                ["Value", inr(detail.data.valueCents)]
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-black/[0.025] p-3">
                  <p className="text-[10px] text-black/35">{label}</p>
                  <p className="mt-1 truncate text-[11px] font-medium text-ink">{value}</p>
                </div>
              ))}
            </div>
            <div className="overflow-hidden rounded-xl border border-black/[0.07]">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-black/[0.02]">
                  <tr>
                    <th className="px-3 py-2 font-medium text-black/40">Item / batch</th>
                    <th className="px-3 py-2 text-right font-medium text-black/40">Quantity</th>
                    <th className="px-3 py-2 text-right font-medium text-black/40">Unit price</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.data.lines ?? []).map((line) => (
                    <tr key={line.id} className="border-t border-black/[0.05]">
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-ink">{line.itemName}</p>
                        <p className="font-mono text-[9px] text-black/35">{line.batchNumber}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">{qty(line.quantity)}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{inr(line.unitPriceCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!shipId}
        onClose={() => setShipId(null)}
        title="Dispatch shipment"
        description="Confirming writes outbound stock movements and cannot be replayed twice."
        footer={
          <>
            <Button variant="ghost" onClick={() => setShipId(null)}>Cancel</Button>
            <Button loading={submitting} onClick={markDispatched}><Ship className="h-4 w-4" /> Confirm dispatch</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Carrier"><Input value={carrier} onChange={(event) => setCarrier(event.target.value)} /></Field>
          <Field label="Tracking number" hint="optional"><Input value={tracking} onChange={(event) => setTracking(event.target.value)} placeholder="BD-77812" /></Field>
        </div>
        <div className="mt-4 rounded-xl bg-blue-500/[0.05] px-4 py-3 text-[10px] leading-relaxed text-blue-900/60">
          A unique Idempotency-Key is attached to this request. Replaying it returns the original response instead of double-shipping.
        </div>
      </Modal>

      {can("warehouse_operator") ? (
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="Create dispatch"
          description="Only quality-released batches are available."
          width="max-w-xl"
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button loading={submitting} onClick={createDispatch} disabled={!selectedBatch || !form.customerName || !form.destination}>Create dispatch</Button>
            </>
          }
        >
          {batches.isLoading ? <Skeleton className="h-24" /> : availableBatches.length === 0 ? (
            <div className="mb-4 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-4 py-3 text-[10.5px] text-amber-800">
              No released batches are available. Release a batch from the Quality queue first.
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Released batch" className="sm:col-span-2">
              <Select value={form.batchId} onChange={(event) => setForm({ ...form, batchId: event.target.value })}>
                <option value="">Select a released batch</option>
                {availableBatches.map((batch) => (
                  <option key={batch.id} value={batch.id}>{batch.batchNumber} · {batch.itemName} · {qty(batch.available)} available</option>
                ))}
              </Select>
            </Field>
            <Field label="Customer"><Input value={form.customerName} onChange={(event) => setForm({ ...form, customerName: event.target.value })} placeholder="Northstar Automation" /></Field>
            <Field label="Destination"><Input value={form.destination} onChange={(event) => setForm({ ...form, destination: event.target.value })} placeholder="Pune, MH" /></Field>
            <Field label="Quantity"><Input type="number" min={0.001} max={selectedBatch?.available} value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} /></Field>
            <Field label="Unit price (paise)"><Input type="number" min={0} value={form.unitPriceCents} onChange={(event) => setForm({ ...form, unitPriceCents: event.target.value })} /></Field>
            <Field label="Carrier" className="sm:col-span-2"><Input value={form.carrier} onChange={(event) => setForm({ ...form, carrier: event.target.value })} /></Field>
          </div>
          {selectedBatch ? (
            <div className="mt-4 rounded-xl bg-black/[0.025] px-4 py-3 text-[10px] text-black/45">
              {selectedBatch.batchNumber} · {qty(selectedBatch.available)} of {qty(selectedBatch.quantity)} available at {selectedBatch.warehouseCode}
            </div>
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
