"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Boxes, Building2, Factory, Layers, Package, Plus, Warehouse } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Item, WarehouseRow } from "@/lib/types";
import { date, inr, qty, titleize } from "@/lib/format";
import { ProgressBar } from "@/components/charts";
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

interface BinRow {
  id: string;
  code: string;
  name: string;
  binType: string;
  capacity: number;
  occupancy?: number;
  currentStock?: number;
}

export default function WarehousesPage() {
  const { can } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [itemOpen, setItemOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ sku: "", name: "", type: "raw", uom: "EA", unitCostCents: "", reorderPoint: "0", safetyStock: "0", leadTimeDays: "7" });

  const warehouses = useQuery({ queryKey: ["warehouses"], queryFn: () => api<WarehouseRow[]>("/warehouses") });
  const items = useQuery({ queryKey: ["items"], queryFn: () => api<Item[]>("/items") });
  const bins = useQuery({
    queryKey: ["warehouse-bins", selected],
    queryFn: () => api<BinRow[]>(`/warehouses/${selected}/bins`),
    enabled: !!selected
  });

  const active = (warehouses.data ?? []).find((warehouse) => warehouse.id === selected) ?? null;
  const totalUnits = (warehouses.data ?? []).reduce((sum, warehouse) => sum + warehouse.totalUnits, 0);
  const totalBins = (warehouses.data ?? []).reduce((sum, warehouse) => sum + warehouse.binCount, 0);

  async function createItem() {
    setSubmitting(true);
    try {
      await api("/items", {
        method: "POST",
        body: {
          sku: form.sku,
          name: form.name,
          type: form.type,
          uom: form.uom,
          unitCostCents: Math.round(Number(form.unitCostCents) || 0),
          reorderPoint: Number(form.reorderPoint) || 0,
          safetyStock: Number(form.safetyStock) || 0,
          leadTimeDays: Number(form.leadTimeDays) || 7
        }
      });
      push("success", "Item added to the catalog.");
      setItemOpen(false);
      setForm({ sku: "", name: "", type: "raw", uom: "EA", unitCostCents: "", reorderPoint: "0", safetyStock: "0", leadTimeDays: "7" });
      queryClient.invalidateQueries({ queryKey: ["items"] });
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not create item");
    } finally {
      setSubmitting(false);
    }
  }

  if (warehouses.isError) return <ErrorState message="Unable to load warehouses" retry={() => warehouses.refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Network"
        title="Warehouses & items"
        description="Plants, bins and the item master that every movement references."
        actions={can("production_planner", "warehouse_operator") ? <Button onClick={() => setItemOpen(true)}><Plus className="h-4 w-4" /> New item</Button> : null}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-[11px] text-black/40">Locations</p>
          <p className="mt-2 text-[24px] font-semibold tracking-[-0.03em]">{warehouses.data?.length ?? 0}</p>
          <p className="text-[10px] text-black/30">Raw, finished and mixed plants</p>
        </Card>
        <Card className="p-5">
          <p className="text-[11px] text-black/40">Storage bins</p>
          <p className="mt-2 text-[24px] font-semibold tracking-[-0.03em]">{totalBins}</p>
          <p className="text-[10px] text-black/30">Addressable stock locations</p>
        </Card>
        <Card className="p-5">
          <p className="text-[11px] text-black/40">Units distributed</p>
          <p className="mt-2 text-[24px] font-semibold tracking-[-0.03em]">{qty(totalUnits)}</p>
          <p className="text-[10px] text-black/30">Across the visible network</p>
        </Card>
      </div>

      {warehouses.isLoading ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(warehouses.data ?? []).map((warehouse) => (
            <button
              key={warehouse.id}
              onClick={() => setSelected(warehouse.id)}
              className={cn(
                "group rounded-2xl border bg-white p-5 text-left transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(0,0,0,0.06)]",
                selected === warehouse.id ? "border-ink/30 ring-1 ring-ink/10" : "border-black/[0.06]"
              )}
            >
              <div className="flex items-start justify-between">
                <span className={cn(
                  "grid h-10 w-10 place-items-center rounded-xl",
                  warehouse.type === "raw" ? "bg-blue-500/10 text-azure" : warehouse.type === "finished" ? "bg-emerald-500/10 text-emerald-600" : "bg-violet-500/10 text-violet"
                )}>
                  <Warehouse className="h-5 w-5" />
                </span>
                <Badge status={warehouse.status} />
              </div>
              <p className="mt-4 text-[14px] font-semibold tracking-[-0.01em] text-ink">{warehouse.name}</p>
              <p className="mt-0.5 font-mono text-[10px] text-black/35">{warehouse.code} · {titleize(warehouse.type)}</p>
              <p className="mt-3 flex items-center gap-1.5 text-[10.5px] text-black/40"><Factory className="h-3 w-3" /> {warehouse.plant}</p>
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-black/[0.05] pt-4">
                <div>
                  <p className="text-[10px] text-black/30">Total units</p>
                  <p className="mt-0.5 font-mono text-[13px] text-ink">{qty(warehouse.totalUnits)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-black/30">Bins</p>
                  <p className="mt-0.5 font-mono text-[13px] text-ink">{warehouse.binCount}</p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {active ? (
        <Card className="mt-5 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div>
              <p className="text-[13px] font-semibold">Bins in {active.code}</p>
              <p className="mt-0.5 text-[11px] text-black/35">{active.address ?? active.plant}</p>
            </div>
            <span className="rounded-full bg-black/[0.04] px-2.5 py-1 text-[10px] text-black/45">{active.binCount} bins</span>
          </div>
          {bins.isLoading ? (
            <div className="p-5"><Skeleton className="h-28" /></div>
          ) : (bins.data ?? []).length === 0 ? (
            <EmptyState icon={<Boxes className="h-5 w-5" />} title="No bins configured" description="This warehouse has no addressable bins yet." />
          ) : (
            <TableShell className="rounded-none border-x-0 border-b-0">
              <thead>
                <tr>
                  <Th>Bin</Th>
                  <Th>Type</Th>
                  <Th className="text-right">Capacity</Th>
                  <Th className="text-right">Current stock</Th>
                  <Th>Utilisation</Th>
                </tr>
              </thead>
              <tbody>
                {(bins.data ?? []).map((bin) => {
                  const stock = Number(bin.currentStock ?? bin.occupancy ?? 0);
                  return (
                    <tr key={bin.id}>
                      <Td>
                        <p className="font-mono text-[11px] font-medium text-ink">{bin.code}</p>
                        <p className="text-[9px] text-black/35">{bin.name}</p>
                      </Td>
                      <Td><Badge>{titleize(bin.binType)}</Badge></Td>
                      <Td className="text-right font-mono">{qty(bin.capacity)}</Td>
                      <Td className="text-right font-mono">{qty(stock)}</Td>
                      <Td>
                        <div className="flex w-32 items-center gap-2">
                          <ProgressBar value={stock} max={bin.capacity || 1} color={stock / (bin.capacity || 1) > 0.9 ? "#ff9f0a" : "#0a84ff"} />
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </TableShell>
          )}
        </Card>
      ) : null}

      <div className="mt-8 flex items-center justify-between">
        <div>
          <p className="text-[15px] font-semibold tracking-[-0.02em]">Item master</p>
          <p className="mt-0.5 text-[11px] text-black/35">Units of measure, costs and reorder policy</p>
        </div>
        <span className="text-[10px] text-black/30">{items.data?.length ?? 0} items</span>
      </div>

      <div className="mt-3">
        {items.isLoading ? (
          <Skeleton className="h-72" />
        ) : (
          <TableShell>
            <thead>
              <tr>
                <Th>Item</Th>
                <Th>Type</Th>
                <Th>UoM</Th>
                <Th className="text-right">Unit cost</Th>
                <Th className="text-right">On hand</Th>
                <Th className="text-right">Reorder point</Th>
                <Th className="text-right">Safety stock</Th>
                <Th className="text-right">Lead time</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {(items.data ?? []).map((item) => (
                <tr key={item.id} className="transition hover:bg-black/[0.015]">
                  <Td>
                    <p className="font-medium text-ink">{item.name}</p>
                    <p className="font-mono text-[10px] text-black/35">{item.sku}</p>
                  </Td>
                  <Td><Badge tone={item.type === "finished" ? "success" : item.type === "raw" ? "info" : "violet"}>{titleize(item.type)}</Badge></Td>
                  <Td className="font-mono text-[11px]">{item.uom}</Td>
                  <Td className="text-right font-mono text-[11px]">{inr(item.unitCostCents)}</Td>
                  <Td className="text-right font-mono">{qty(item.totalOnHand)}</Td>
                  <Td className="text-right font-mono text-black/45">{qty(item.reorderPoint)}</Td>
                  <Td className="text-right font-mono text-black/45">{qty(item.safetyStock)}</Td>
                  <Td className="text-right font-mono text-[11px]">{item.leadTimeDays}d</Td>
                  <Td><Badge status={item.status} /></Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        )}
      </div>

      <Modal
        open={itemOpen}
        onClose={() => setItemOpen(false)}
        title="New item"
        description="Add a raw material, component or finished good to the master."
        footer={
          <>
            <Button variant="ghost" onClick={() => setItemOpen(false)}>Cancel</Button>
            <Button loading={submitting} onClick={createItem} disabled={!form.sku || !form.name}>Create item</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="SKU"><Input value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} placeholder="RM-STEEL-02" /></Field>
          <Field label="Name"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Stainless steel sheet" /></Field>
          <Field label="Type">
            <Select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
              {["raw", "component", "finished", "consumable"].map((type) => <option key={type}>{type}</option>)}
            </Select>
          </Field>
          <Field label="Unit of measure">
            <Select value={form.uom} onChange={(event) => setForm({ ...form, uom: event.target.value })}>
              {["EA", "KG", "G", "L", "M", "BOX"].map((uom) => <option key={uom}>{uom}</option>)}
            </Select>
          </Field>
          <Field label="Unit cost (paise)"><Input type="number" min={0} value={form.unitCostCents} onChange={(event) => setForm({ ...form, unitCostCents: event.target.value })} /></Field>
          <Field label="Lead time (days)"><Input type="number" min={0} value={form.leadTimeDays} onChange={(event) => setForm({ ...form, leadTimeDays: event.target.value })} /></Field>
          <Field label="Reorder point"><Input type="number" min={0} value={form.reorderPoint} onChange={(event) => setForm({ ...form, reorderPoint: event.target.value })} /></Field>
          <Field label="Safety stock"><Input type="number" min={0} value={form.safetyStock} onChange={(event) => setForm({ ...form, safetyStock: event.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}
