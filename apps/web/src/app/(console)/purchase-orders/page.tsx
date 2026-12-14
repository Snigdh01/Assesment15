"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardCheck, Eye, Plus, Search, Send, Trash2, Truck } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Item, PurchaseOrder, Supplier, WarehouseRow } from "@/lib/types";
import { date, inr, qty, titleize, todayPlus } from "@/lib/format";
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
  Textarea,
  useToast
} from "@/components/ui";

interface DraftLine {
  itemId: string;
  quantity: string;
  unitPriceCents: string;
}

export default function PurchaseOrdersPage() {
  const { can, user } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    supplierId: "",
    warehouseId: "",
    expectedDate: todayPlus(14),
    notes: "",
    submit: true
  });
  const [lines, setLines] = useState<DraftLine[]>([{ itemId: "", quantity: "10", unitPriceCents: "" }]);

  const orders = useQuery({
    queryKey: ["purchase-orders", status],
    queryFn: () => api<PurchaseOrder[]>(`/purchase-orders?pageSize=100${status ? `&status=${status}` : ""}`)
  });
  const detail = useQuery({
    queryKey: ["purchase-order", detailId],
    queryFn: () => api<PurchaseOrder>(`/purchase-orders/${detailId}`),
    enabled: !!detailId
  });
  const suppliers = useQuery({ queryKey: ["suppliers", "all"], queryFn: () => api<Supplier[]>("/suppliers") });
  const warehouses = useQuery({ queryKey: ["warehouses"], queryFn: () => api<WarehouseRow[]>("/warehouses") });
  const items = useQuery({ queryKey: ["items"], queryFn: () => api<Item[]>("/items") });

  const filtered = useMemo(() => {
    const list = orders.data ?? [];
    if (!search) return list;
    const term = search.toLowerCase();
    return list.filter((order) => `${order.poNumber} ${order.supplierName} ${order.warehouseCode}`.toLowerCase().includes(term));
  }, [orders.data, search]);

  const estimate = useMemo(
    () =>
      lines.reduce((sum, line) => {
        const quantity = Number(line.quantity) || 0;
        const price = Number(line.unitPriceCents) || 0;
        return sum + Math.round(quantity * price * 1.18);
      }, 0),
    [lines]
  );

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
    queryClient.invalidateQueries({ queryKey: ["purchase-order"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }

  async function action(order: PurchaseOrder, path: string, message: string) {
    setBusy(`${order.id}:${path}`);
    try {
      await api(`/purchase-orders/${order.id}/${path}`, { method: "POST" });
      push("success", message);
      refresh();
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  async function createOrder() {
    setSubmitting(true);
    try {
      await api("/purchase-orders", {
        method: "POST",
        body: {
          supplierId: form.supplierId,
          warehouseId: form.warehouseId,
          expectedDate: form.expectedDate,
          notes: form.notes || undefined,
          submit: form.submit,
          lines: lines
            .filter((line) => line.itemId && Number(line.quantity) > 0)
            .map((line) => ({
              itemId: line.itemId,
              quantity: Number(line.quantity),
              unitPriceCents: Math.round(Number(line.unitPriceCents) || 0),
              taxRate: 0.18
            }))
        }
      });
      push("success", form.submit ? "Purchase order submitted for approval." : "Purchase order saved as draft.");
      setOpen(false);
      setLines([{ itemId: "", quantity: "10", unitPriceCents: "" }]);
      refresh();
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not create purchase order");
    } finally {
      setSubmitting(false);
    }
  }

  if (orders.isError) return <ErrorState message="Unable to load purchase orders" retry={() => orders.refetch()} />;

  const canCreate = can("procurement_officer");

  return (
    <div>
      <PageHeader
        eyebrow="Procurement"
        title="Purchase orders"
        description="Raise, approve and send commitments. Totals and tax are computed server-side."
        actions={canCreate ? <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New purchase order</Button> : null}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search PO or supplier" className="pl-9" />
        </div>
        <Select value={status} onChange={(event) => setStatus(event.target.value)} className="w-auto min-w-[150px]">
          <option value="">All statuses</option>
          {["draft", "submitted", "approved", "sent", "acknowledged", "received", "cancelled"].map((value) => (
            <option key={value} value={value}>{titleize(value)}</option>
          ))}
        </Select>
        <span className="ml-auto text-[11px] text-black/35">{filtered.length} orders</span>
      </div>

      {orders.isLoading ? (
        <Skeleton className="h-96" />
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<ClipboardCheck className="h-5 w-5" />} title="No purchase orders" description="Create a purchase order to begin the procurement thread." /></Card>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>PO number</Th>
              <Th>Supplier</Th>
              <Th>Warehouse</Th>
              <Th>Expected</Th>
              <Th className="text-right">Lines</Th>
              <Th className="text-right">Received</Th>
              <Th className="text-right">Total</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((order) => (
              <tr key={order.id} className="transition hover:bg-black/[0.015]">
                <Td>
                  <button onClick={() => setDetailId(order.id)} className="font-mono text-[11px] font-medium text-ink hover:text-azure">{order.poNumber}</button>
                  <p className="mt-0.5 text-[9px] text-black/30">{date(order.createdAt)}</p>
                </Td>
                <Td className="font-medium text-ink">{order.supplierName}</Td>
                <Td className="font-mono text-[11px] text-black/45">{order.warehouseCode}</Td>
                <Td className="text-[11px]">{order.expectedDate ? date(order.expectedDate) : "—"}</Td>
                <Td className="text-right font-mono">{order.lineCount}</Td>
                <Td className="text-right">
                  <div className="ml-auto flex w-24 items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-black/[0.06]">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, order.receivedPct)}%` }} />
                    </div>
                    <span className="font-mono text-[10px] text-black/40">{Math.round(order.receivedPct)}%</span>
                  </div>
                </Td>
                <Td className="text-right font-mono text-[11px]">{inr(order.totalCents)}</Td>
                <Td><Badge status={order.status} /></Td>
                <Td>
                  <div className="flex items-center justify-end gap-1">
                    <button onClick={() => setDetailId(order.id)} className="grid h-7 w-7 place-items-center rounded-lg text-black/35 hover:bg-black/5 hover:text-black" title="View details">
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    {can("procurement_officer") && ["draft", "submitted"].includes(order.status) ? (
                      <Button size="sm" variant="secondary" onClick={() => action(order, "submit", `${order.poNumber} submitted.`)} loading={busy === `${order.id}:submit`}>
                        Submit
                      </Button>
                    ) : null}
                    {can("finance_officer", "procurement_officer") && ["submitted", "draft"].includes(order.status) ? (
                      <Button size="sm" variant="success" onClick={() => action(order, "approve", `${order.poNumber} approved.`)} loading={busy === `${order.id}:approve`}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </Button>
                    ) : null}
                    {can("procurement_officer") && order.status === "approved" ? (
                      <Button size="sm" onClick={() => action(order, "send", `${order.poNumber} sent to supplier.`)} loading={busy === `${order.id}:send`}>
                        <Send className="h-3.5 w-3.5" /> Send
                      </Button>
                    ) : null}
                    {can("supplier") && order.status === "sent" ? (
                      <Button size="sm" onClick={() => action(order, "acknowledge", `${order.poNumber} acknowledged.`)} loading={busy === `${order.id}:acknowledge`}>
                        Acknowledge
                      </Button>
                    ) : null}
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <div className="mt-4 rounded-xl border border-black/[0.06] bg-white px-4 py-3 text-[11px] text-black/40">
        Approval threshold is <span className="font-medium text-black/60">₹2,500</span>. Orders above a user&apos;s limit need a finance officer.
        Your limit: <span className="font-mono text-black/60">{inr(user?.approvalLimitCents ?? 0)}</span>.
      </div>

      <Modal
        open={!!detailId}
        onClose={() => setDetailId(null)}
        title={detail.data?.poNumber ?? "Purchase order"}
        description={detail.data ? `${detail.data.supplierName} · ${detail.data.warehouseCode}` : undefined}
        width="max-w-3xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDetailId(null)}>Close</Button>
            {detail.data && can("procurement_officer") && !["cancelled", "received"].includes(detail.data.status) ? (
              <Button variant="danger" onClick={() => {
                action(detail.data!, "cancel", "Purchase order cancelled.");
                setDetailId(null);
              }}>
                <Trash2 className="h-4 w-4" /> Cancel order
              </Button>
            ) : null}
          </>
        }
      >
        {detail.isLoading || !detail.data ? (
          <Skeleton className="h-52" />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Status", titleize(detail.data.status)],
                ["Expected", detail.data.expectedDate ? date(detail.data.expectedDate) : "—"],
                ["Subtotal", inr(detail.data.subtotalCents)],
                ["Tax", inr(detail.data.taxCents)]
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-black/[0.025] p-3">
                  <p className="text-[10px] text-black/35">{label}</p>
                  <p className="mt-1 text-[12px] font-medium text-ink">{value}</p>
                </div>
              ))}
            </div>
            <div className="overflow-hidden rounded-xl border border-black/[0.07]">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-black/[0.02]">
                  <tr>
                    <th className="px-3 py-2 font-medium text-black/40">Item</th>
                    <th className="px-3 py-2 text-right font-medium text-black/40">Qty</th>
                    <th className="px-3 py-2 text-right font-medium text-black/40">Received</th>
                    <th className="px-3 py-2 text-right font-medium text-black/40">Unit</th>
                    <th className="px-3 py-2 text-right font-medium text-black/40">Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail.data.lines ?? []).map((line) => (
                    <tr key={line.id} className="border-t border-black/[0.05]">
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-ink">{line.itemName}</p>
                        <p className="font-mono text-[9px] text-black/35">{line.sku}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">{qty(line.quantity)} {line.uom}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-black/45">{qty(line.receivedQuantity)}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{inr(line.unitPriceCents)}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{inr(line.lineTotalCents)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-black/[0.02]">
                  <tr>
                    <td colSpan={4} className="px-3 py-2.5 text-right text-[10px] text-black/40">Total incl. tax</td>
                    <td className="px-3 py-2.5 text-right font-mono text-[12px] font-semibold text-ink">{inr(detail.data.totalCents)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {(detail.data.receipts ?? []).length ? (
              <div>
                <p className="mb-2 text-[11px] font-medium text-black/50">Goods receipts</p>
                <div className="space-y-1.5">
                  {detail.data.receipts!.map((receipt) => (
                    <div key={receipt.id} className="flex items-center justify-between rounded-lg bg-black/[0.025] px-3 py-2 text-[11px]">
                      <span className="font-mono text-black/55">{receipt.receiptNumber}</span>
                      <span className="text-black/40">{qty(receipt.acceptedQty)} accepted · {date(receipt.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {detail.data.notes ? <p className="rounded-xl border border-black/[0.06] p-3 text-[11px] text-black/45">{detail.data.notes}</p> : null}
          </div>
        )}
      </Modal>

      {canCreate ? (
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="New purchase order"
          description="Line pricing is submitted in paise; tax is calculated by the server."
          width="max-w-3xl"
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button loading={submitting} onClick={createOrder} disabled={!form.supplierId || !form.warehouseId || lines.every((line) => !line.itemId)}>
                {form.submit ? "Create & submit" : "Save draft"}
              </Button>
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Supplier">
              <Select value={form.supplierId} onChange={(event) => setForm({ ...form, supplierId: event.target.value })}>
                <option value="">Select supplier</option>
                {(suppliers.data ?? []).filter((supplier) => supplier.status === "active").map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Deliver to">
              <Select value={form.warehouseId} onChange={(event) => setForm({ ...form, warehouseId: event.target.value })}>
                <option value="">Select warehouse</option>
                {(warehouses.data ?? []).map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Expected date"><Input type="date" value={form.expectedDate} onChange={(event) => setForm({ ...form, expectedDate: event.target.value })} /></Field>
            <Field label="Submit now">
              <Select value={form.submit ? "yes" : "no"} onChange={(event) => setForm({ ...form, submit: event.target.value === "yes" })}>
                <option value="yes">Send for approval</option>
                <option value="no">Keep as draft</option>
              </Select>
            </Field>
          </div>

          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[12px] font-medium text-black/60">Order lines</p>
              <Button size="sm" variant="secondary" onClick={() => setLines([...lines, { itemId: "", quantity: "10", unitPriceCents: "" }])}>
                <Plus className="h-3 w-3" /> Add line
              </Button>
            </div>
            <div className="space-y-2">
              {lines.map((line, index) => (
                <div key={index} className="grid gap-2 rounded-xl border border-black/[0.06] p-3 sm:grid-cols-[1.6fr_0.7fr_0.9fr_auto]">
                  <Select
                    value={line.itemId}
                    onChange={(event) => {
                      const item = (items.data ?? []).find((entry) => entry.id === event.target.value);
                      const next = [...lines];
                      next[index] = {
                        ...line,
                        itemId: event.target.value,
                        unitPriceCents: item ? String(item.unitCostCents) : line.unitPriceCents
                      };
                      setLines(next);
                    }}
                  >
                    <option value="">Select item</option>
                    {(items.data ?? []).filter((item) => item.status === "active").map((item) => (
                      <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>
                    ))}
                  </Select>
                  <Input type="number" min={0.001} step="0.001" placeholder="Qty" value={line.quantity} onChange={(event) => {
                    const next = [...lines];
                    next[index] = { ...line, quantity: event.target.value };
                    setLines(next);
                  }} />
                  <Input type="number" min={0} placeholder="Unit price (paise)" value={line.unitPriceCents} onChange={(event) => {
                    const next = [...lines];
                    next[index] = { ...line, unitPriceCents: event.target.value };
                    setLines(next);
                  }} />
                  <Button variant="ghost" size="sm" onClick={() => setLines(lines.filter((_, i) => i !== index))} disabled={lines.length === 1}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-black/[0.025] px-4 py-3">
              <span className="text-[11px] text-black/40">Estimated total incl. 18% tax</span>
              <span className="font-mono text-[13px] font-semibold">{inr(estimate)}</span>
            </div>
          </div>
          <Field label="Notes" hint="optional" className="mt-4">
            <Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Delivery instructions, packaging requirements…" />
          </Field>
        </Modal>
      ) : null}
    </div>
  );
}
