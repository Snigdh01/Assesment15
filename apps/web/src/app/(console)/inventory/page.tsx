"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownToLine, Boxes, Download, History, PackageSearch, Plus, Search, SlidersHorizontal, Warehouse } from "lucide-react";
import { ApiError, api, API_URL, getAccessToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Item, LedgerRow, StockBalance, WarehouseRow } from "@/lib/types";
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
  Stat,
  TableShell,
  Td,
  Th,
  Textarea,
  useToast,
  cn
} from "@/components/ui";

export default function InventoryPage() {
  const { can } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"balances" | "ledger">("balances");
  const [search, setSearch] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [movementType, setMovementType] = useState("");
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ itemId: "", warehouseId: "", quantity: "", reason: "" });

  const balances = useQuery({
    queryKey: ["inventory", "balances", warehouseId],
    queryFn: () => api<StockBalance[]>(`/inventory/balances${warehouseId ? `?warehouseId=${warehouseId}` : ""}`)
  });
  const ledger = useQuery({
    queryKey: ["inventory", "ledger", warehouseId, movementType],
    queryFn: () => {
      const params = new URLSearchParams();
      if (warehouseId) params.set("warehouseId", warehouseId);
      if (movementType) params.set("movementType", movementType);
      return api<LedgerRow[]>(`/inventory/ledger?${params.toString()}`);
    }
  });
  const warehouses = useQuery({ queryKey: ["warehouses"], queryFn: () => api<WarehouseRow[]>("/warehouses") });
  const items = useQuery({ queryKey: ["items"], queryFn: () => api<Item[]>("/items") });

  const filteredBalances = useMemo(() => {
    const list = balances.data ?? [];
    if (!search) return list;
    const term = search.toLowerCase();
    return list.filter((row) => `${row.sku} ${row.itemName} ${row.warehouseCode}`.toLowerCase().includes(term));
  }, [balances.data, search]);

  const filteredLedger = useMemo(() => {
    const list = ledger.data ?? [];
    if (!search) return list;
    const term = search.toLowerCase();
    return list.filter((row) => `${row.sku} ${row.itemName} ${row.referenceType ?? ""} ${row.note ?? ""}`.toLowerCase().includes(term));
  }, [ledger.data, search]);

  const totals = useMemo(() => {
    const list = balances.data ?? [];
    return {
      value: list.reduce((sum, row) => sum + row.onHand * (row.lastCostCents || row.unitCostCents), 0),
      units: list.reduce((sum, row) => sum + row.onHand, 0),
      reserved: list.reduce((sum, row) => sum + row.reserved, 0),
      low: list.filter((row) => row.belowReorder).length
    };
  }, [balances.data]);

  async function exportCsv() {
    const response = await fetch(`${API_URL}/integrations/export?entity=inventory`, {
      headers: { authorization: `Bearer ${getAccessToken()}` }
    });
    if (!response.ok) {
      push("error", "Export failed");
      return;
    }
    const blob = await response.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "supplysphere-inventory.csv";
    link.click();
    URL.revokeObjectURL(link.href);
    push("success", "Inventory CSV downloaded.");
  }

  async function adjust() {
    setSubmitting(true);
    try {
      await api("/inventory/adjustments", {
        method: "POST",
        body: {
          itemId: form.itemId,
          warehouseId: form.warehouseId,
          quantity: Number(form.quantity),
          reason: form.reason
        }
      });
      push("success", "Stock adjustment posted with an audit trail.");
      setAdjustOpen(false);
      setForm({ itemId: "", warehouseId: "", quantity: "", reason: "" });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not post adjustment");
    } finally {
      setSubmitting(false);
    }
  }

  if (balances.isError) return <ErrorState message="Unable to load inventory" retry={() => balances.refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Warehouse"
        title="Inventory"
        description="On-hand, reserved and available balances, backed by an immutable movement ledger."
        actions={
          <>
            <Button variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" /> Export</Button>
            {can("warehouse_operator") ? (
              <Button onClick={() => setAdjustOpen(true)}><SlidersHorizontal className="h-4 w-4" /> Adjust stock</Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Inventory value" value={inr(totals.value, true)} hint="At latest movement cost" icon={<Boxes className="h-4 w-4" />} tone="info" />
        <Stat label="Units on hand" value={qty(totals.units)} hint="Across all visible locations" icon={<Warehouse className="h-4 w-4" />} tone="violet" />
        <Stat label="Reserved" value={qty(totals.reserved)} hint="Held by active work orders" icon={<ArrowDownToLine className="h-4 w-4" />} tone="warning" />
        <Stat label="Below reorder" value={totals.low} hint="At least one location" icon={<PackageSearch className="h-4 w-4" />} tone={totals.low ? "danger" : "success"} />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl border border-black/[0.08] bg-white p-1">
          {([
            ["balances", "Balances", Boxes],
            ["ledger", "Ledger", History]
          ] as const).map(([value, label, Icon]) => (
            <button
              key={String(value)}
              onClick={() => setTab(value as "balances" | "ledger")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium transition",
                tab === value ? "bg-ink text-white" : "text-black/45 hover:text-ink"
              )}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search SKU or item" className="pl-9" />
        </div>
        <Select value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} className="w-auto min-w-[170px]">
          <option value="">All warehouses</option>
          {(warehouses.data ?? []).map((warehouse) => (
            <option key={warehouse.id} value={warehouse.id}>{warehouse.code}</option>
          ))}
        </Select>
        {tab === "ledger" ? (
          <Select value={movementType} onChange={(event) => setMovementType(event.target.value)} className="w-auto min-w-[150px]">
            <option value="">All movements</option>
            {["receipt", "issue", "production_output", "dispatch", "adjustment", "scrap", "return"].map((type) => (
              <option key={type} value={type}>{titleize(type)}</option>
            ))}
          </Select>
        ) : null}
      </div>

      {tab === "balances" ? (
        balances.isLoading ? <Skeleton className="h-96" /> : filteredBalances.length === 0 ? (
          <Card><EmptyState icon={<Boxes className="h-5 w-5" />} title="No stock found" description="Try a different warehouse or search term." /></Card>
        ) : (
          <TableShell>
            <thead>
              <tr>
                <Th>Item</Th>
                <Th>Warehouse</Th>
                <Th className="text-right">On hand</Th>
                <Th className="text-right">Reserved</Th>
                <Th className="text-right">Available</Th>
                <Th className="text-right">Value</Th>
                <Th>Coverage</Th>
                <Th>Last movement</Th>
              </tr>
            </thead>
            <tbody>
              {filteredBalances.map((row) => (
                <tr key={`${row.itemId}-${row.warehouseId}`} className="transition hover:bg-black/[0.015]">
                  <Td>
                    <p className="font-medium text-ink">{row.itemName}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-black/35">{row.sku} · {row.uom}</p>
                  </Td>
                  <Td className="font-mono text-[11px] text-black/45">{row.warehouseCode}</Td>
                  <Td className="text-right font-mono">{qty(row.onHand)}</Td>
                  <Td className="text-right font-mono text-black/45">{qty(row.reserved)}</Td>
                  <Td className={cn("text-right font-mono", row.available <= 0 ? "text-rose-600" : "text-ink")}>{qty(row.available)}</Td>
                  <Td className="text-right font-mono text-[11px]">{inr(row.onHand * (row.lastCostCents || row.unitCostCents))}</Td>
                  <Td>
                    <div className="flex w-28 items-center gap-2">
                      <ProgressBar
                        value={row.available}
                        max={Math.max(row.reorderPoint, 1)}
                        color={row.available < row.reorderPoint ? "#ff9f0a" : "#30d158"}
                      />
                      {row.available < row.reorderPoint ? <span className="text-[9px] text-amber-600">low</span> : null}
                    </div>
                  </Td>
                  <Td className="text-[10px] text-black/35">{date(row.lastMovementAt)}</Td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        )
      ) : ledger.isLoading ? (
        <Skeleton className="h-96" />
      ) : filteredLedger.length === 0 ? (
        <Card><EmptyState icon={<History className="h-5 w-5" />} title="No ledger movements" description="Stock movements will appear here as they are posted." /></Card>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Item</Th>
              <Th>Warehouse</Th>
              <Th>Movement</Th>
              <Th className="text-right">Quantity</Th>
              <Th className="text-right">Balance after</Th>
              <Th>Reference</Th>
              <Th>Note</Th>
            </tr>
          </thead>
          <tbody>
            {filteredLedger.slice(0, 150).map((row) => (
              <tr key={row.id} className="transition hover:bg-black/[0.015]">
                <Td className="whitespace-nowrap text-[10px] text-black/40">{date(row.createdAt, true)}</Td>
                <Td>
                  <p className="text-[11.5px] font-medium text-ink">{row.itemName}</p>
                  <p className="font-mono text-[9px] text-black/35">{row.sku}</p>
                </Td>
                <Td className="font-mono text-[10px] text-black/45">{row.warehouseCode}</Td>
                <Td><Badge tone={row.quantity < 0 ? "warning" : "success"}>{titleize(row.movementType)}</Badge></Td>
                <Td className={cn("text-right font-mono", row.quantity < 0 ? "text-rose-600" : "text-emerald-700")}>
                  {row.quantity > 0 ? "+" : ""}{qty(row.quantity)} {row.uom}
                </Td>
                <Td className="text-right font-mono">{qty(row.balanceAfter)}</Td>
                <Td className="text-[10px] text-black/45">{row.referenceType ? titleize(row.referenceType) : "—"}</Td>
                <Td className="max-w-[220px] truncate text-[10px] text-black/35">{row.note ?? "—"}</Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <div className="mt-4 flex items-center gap-2 text-[10px] text-black/30">
        <History className="h-3 w-3" /> Showing up to 150 most recent movements. The ledger is append-only.
      </div>

      {can("warehouse_operator") ? (
        <Modal
          open={adjustOpen}
          onClose={() => setAdjustOpen(false)}
          title="Adjust stock"
          description="Post a signed quantity. Negative adjustments cannot drive stock below zero."
          footer={
            <>
              <Button variant="ghost" onClick={() => setAdjustOpen(false)}>Cancel</Button>
              <Button loading={submitting} onClick={adjust} disabled={!form.itemId || !form.warehouseId || !form.quantity || !form.reason}>
                <Plus className="h-4 w-4" /> Post adjustment
              </Button>
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Item" className="sm:col-span-2">
              <Select value={form.itemId} onChange={(event) => setForm({ ...form, itemId: event.target.value })}>
                <option value="">Select item</option>
                {(items.data ?? []).map((item) => (
                  <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Warehouse">
              <Select value={form.warehouseId} onChange={(event) => setForm({ ...form, warehouseId: event.target.value })}>
                <option value="">Select warehouse</option>
                {(warehouses.data ?? []).map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>{warehouse.code}</option>
                ))}
              </Select>
            </Field>
            <Field label="Quantity" hint="Use a negative number to reduce">
              <Input type="number" step="0.001" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} placeholder="e.g. -12.5" />
            </Field>
            <Field label="Reason" className="sm:col-span-2">
              <Textarea value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Cycle count correction, damaged goods…" />
            </Field>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
