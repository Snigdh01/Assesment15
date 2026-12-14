"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PackageOpen, Plus, Search } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { PurchaseOrder, Receipt } from "@/lib/types";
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
  Textarea,
  useToast
} from "@/components/ui";

interface ReceiptDraft {
  poLineId: string;
  quantity: string;
  acceptedQuantity: string;
  rejectedQuantity: string;
}

export default function ReceiptsPage() {
  const { can } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [poId, setPoId] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<ReceiptDraft[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [detail, setDetail] = useState<Receipt | null>(null);

  const receipts = useQuery({ queryKey: ["receipts"], queryFn: () => api<Receipt[]>("/goods-receipts?pageSize=100") });
  const orders = useQuery({
    queryKey: ["purchase-orders", "receivable"],
    queryFn: () => api<PurchaseOrder[]>("/purchase-orders?pageSize=100")
  });
  const selectedPo = useQuery({
    queryKey: ["purchase-order", poId],
    queryFn: () => api<PurchaseOrder>(`/purchase-orders/${poId}`),
    enabled: !!poId
  });

  const receivable = useMemo(
    () => (orders.data ?? []).filter((order) => ["approved", "sent", "acknowledged", "partially_received"].includes(order.status)),
    [orders.data]
  );
  const filtered = useMemo(() => {
    const list = receipts.data ?? [];
    if (!search) return list;
    const term = search.toLowerCase();
    return list.filter((receipt) => `${receipt.receiptNumber} ${receipt.poNumber} ${receipt.supplierName}`.toLowerCase().includes(term));
  }, [receipts.data, search]);

  function choosePo(id: string) {
    setPoId(id);
    setLines([]);
  }

  useEffect(() => {
    const order = selectedPo.data;
    if (!order) return;
    setLines(
      (order.lines ?? [])
        .filter((line) => line.quantity - line.receivedQuantity > 0)
        .map((line) => ({
          poLineId: line.id,
          quantity: String(line.quantity - line.receivedQuantity),
          acceptedQuantity: String(line.quantity - line.receivedQuantity),
          rejectedQuantity: "0"
        }))
    );
  }, [selectedPo.data]);

  async function submitReceipt() {
    setSubmitting(true);
    try {
      const idempotencyKey = `ui-grn-${crypto.randomUUID()}`;
      await api("/goods-receipts", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: {
          poId,
          notes: notes || undefined,
          lines: lines.map((line) => ({
            poLineId: line.poLineId,
            quantity: Number(line.quantity),
            acceptedQuantity: Number(line.acceptedQuantity),
            rejectedQuantity: Number(line.rejectedQuantity)
          }))
        }
      });
      push("success", "Goods receipt posted. Stock ledger updated.");
      setOpen(false);
      setPoId("");
      setNotes("");
      setLines([]);
      queryClient.invalidateQueries({ queryKey: ["receipts"] });
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not post receipt");
    } finally {
      setSubmitting(false);
    }
  }

  if (receipts.isError) return <ErrorState message="Unable to load receipts" retry={() => receipts.refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Warehouse"
        title="Goods receipts"
        description="Post receipts against approved purchase orders. Every accepted unit enters the stock ledger."
        actions={can("warehouse_operator", "procurement_officer") ? <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Post receipt</Button> : null}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search GRN, PO or supplier" className="pl-9" />
        </div>
        <span className="ml-auto text-[11px] text-black/35">{filtered.length} receipts</span>
      </div>

      {receipts.isLoading ? (
        <Skeleton className="h-80" />
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<PackageOpen className="h-5 w-5" />} title="No receipts yet" description="Post a receipt to bring material into stock." /></Card>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Receipt</Th>
              <Th>Purchase order</Th>
              <Th>Supplier</Th>
              <Th>Warehouse</Th>
              <Th className="text-right">Lines</Th>
              <Th className="text-right">Accepted</Th>
              <Th>Status</Th>
              <Th>Received</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((receipt) => (
              <tr key={receipt.id} className="cursor-pointer transition hover:bg-black/[0.015]" onClick={() => setDetail(receipt)}>
                <Td className="font-mono text-[11px] font-medium text-ink">{receipt.receiptNumber}</Td>
                <Td className="font-mono text-[11px] text-black/50">{receipt.poNumber}</Td>
                <Td className="font-medium text-ink">{receipt.supplierName}</Td>
                <Td className="font-mono text-[11px] text-black/45">{receipt.warehouseCode}</Td>
                <Td className="text-right font-mono">{receipt.lineCount}</Td>
                <Td className="text-right font-mono">{qty(receipt.acceptedQty)}</Td>
                <Td><Badge status={receipt.status} /></Td>
                <Td className="text-[11px] text-black/45">{date(receipt.createdAt)}</Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail?.receiptNumber ?? "Receipt"}
        description={detail ? `${detail.poNumber} · ${detail.supplierName}` : undefined}
        footer={<Button variant="secondary" onClick={() => setDetail(null)}>Close</Button>}
      >
        {detail ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {[
                ["Warehouse", detail.warehouseCode],
                ["Lines", String(detail.lineCount)],
                ["Accepted quantity", qty(detail.acceptedQty)],
                ["Posted", date(detail.createdAt, true)]
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-black/[0.025] p-3">
                  <p className="text-[10px] text-black/35">{label}</p>
                  <p className="mt-1 text-[12px] font-medium text-ink">{value}</p>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-black/[0.06] p-4">
              <p className="text-[10px] uppercase tracking-[0.12em] text-black/30">Status</p>
              <div className="mt-2 flex items-center gap-2"><Badge status={detail.status} /> <span className="text-[11px] text-black/45">Stock ledger updated</span></div>
              {detail.notes ? <p className="mt-3 text-[11px] text-black/45">{detail.notes}</p> : null}
            </div>
          </div>
        ) : null}
      </Modal>

      {can("warehouse_operator", "procurement_officer") ? (
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="Post goods receipt"
          description="Receipts are idempotent. The accepted quantity is added to the ledger exactly once."
          width="max-w-2xl"
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button loading={submitting} onClick={submitReceipt} disabled={!poId || lines.length === 0}>Post receipt</Button>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Purchase order">
              <Select value={poId} onChange={(event) => choosePo(event.target.value)}>
                <option value="">Select a receivable order</option>
                {receivable.map((order) => (
                  <option key={order.id} value={order.id}>{order.poNumber} · {order.supplierName} · {order.status}</option>
                ))}
              </Select>
            </Field>

            {selectedPo.isLoading ? <Skeleton className="h-32" /> : null}
            {selectedPo.data ? (
              <div>
                <div className="space-y-2">
                  {(selectedPo.data.lines ?? []).map((line) => {
                    const draft = lines.find((entry) => entry.poLineId === line.id);
                    const outstanding = line.quantity - line.receivedQuantity;
                    if (!draft) {
                      return (
                        <div key={line.id} className="flex items-center justify-between rounded-xl bg-black/[0.02] px-3 py-2.5 text-[11px] text-black/35">
                          <span>{line.sku} fully received</span>
                          <Badge tone="success">Complete</Badge>
                        </div>
                      );
                    }
                    return (
                      <div key={line.id} className="rounded-xl border border-black/[0.06] p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <div>
                            <p className="text-[11.5px] font-medium text-ink">{line.itemName}</p>
                            <p className="mt-0.5 font-mono text-[9px] text-black/35">{line.sku} · outstanding {qty(outstanding)} {line.uom}</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            ["Received", "quantity"],
                            ["Accepted", "acceptedQuantity"],
                            ["Rejected", "rejectedQuantity"]
                          ].map(([label, key]) => (
                            <label key={key} className="block">
                              <span className="mb-1 block text-[9px] text-black/35">{label}</span>
                              <Input
                                type="number"
                                min={0}
                                step="0.001"
                                value={draft[key as keyof ReceiptDraft]}
                                onChange={(event) => {
                                  const next = lines.map((entry) =>
                                    entry.poLineId === line.id ? { ...entry, [key]: event.target.value } : entry
                                  );
                                  setLines(next);
                                }}
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <Field label="Notes" hint="optional">
              <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Cartons intact, two units short-shipped…" />
            </Field>
            <div className="rounded-xl bg-blue-500/[0.05] px-4 py-3 text-[10px] leading-relaxed text-blue-800/70">
              Idempotency key is generated per submission. Replaying the same key returns the original receipt instead of double-posting stock.
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
