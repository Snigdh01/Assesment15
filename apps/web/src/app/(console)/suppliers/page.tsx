"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Mail, MapPin, Plus, Search, Star, Users } from "lucide-react";
import { ApiError, api, API_URL, getAccessToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Supplier } from "@/lib/types";
import { date, inr, pct } from "@/lib/format";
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

export default function SuppliersPage() {
  const { can } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selected, setSelected] = useState<Supplier | null>(null);
  const [form, setForm] = useState({
    name: "",
    category: "Metals",
    email: "",
    phone: "",
    city: "Pune",
    paymentTerms: "NET30",
    leadTimeDays: "14",
    rating: "4.0"
  });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["suppliers", search, status],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (status) params.set("status", status);
      return api<Supplier[]>(`/suppliers?${params.toString()}`);
    }
  });

  const totals = useMemo(() => {
    const list = data ?? [];
    return {
      spend: list.reduce((sum, supplier) => sum + supplier.spendCents, 0),
      open: list.reduce((sum, supplier) => sum + supplier.openPos, 0),
      onTime: list.length ? list.reduce((sum, supplier) => sum + supplier.onTimeRate, 0) / list.length : 0
    };
  }, [data]);

  async function createSupplier() {
    setSubmitting(true);
    try {
      await api("/suppliers", {
        method: "POST",
        body: {
          name: form.name,
          category: form.category,
          email: form.email,
          phone: form.phone || undefined,
          city: form.city || undefined,
          paymentTerms: form.paymentTerms,
          leadTimeDays: Number(form.leadTimeDays),
          rating: Number(form.rating)
        }
      });
      push("success", "Supplier created and ready for purchase orders.");
      setOpen(false);
      setForm({ name: "", category: "Metals", email: "", phone: "", city: "Pune", paymentTerms: "NET30", leadTimeDays: "14", rating: "4.0" });
      await queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not create supplier");
    } finally {
      setSubmitting(false);
    }
  }

  async function exportCsv() {
    const response = await fetch(`${API_URL}/integrations/export?entity=suppliers`, {
      headers: { authorization: `Bearer ${getAccessToken()}` }
    });
    if (!response.ok) {
      push("error", "Export failed");
      return;
    }
    const blob = await response.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "supplysphere-suppliers.csv";
    link.click();
    URL.revokeObjectURL(link.href);
    push("success", "Supplier CSV downloaded.");
  }

  if (isError) return <ErrorState message={error instanceof Error ? error.message : "Unable to load suppliers"} retry={() => refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Procurement"
        title="Suppliers"
        description="Scorecards, lead times and committed spend across your qualified supply base."
        actions={
          <>
            <Button variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" /> Export CSV</Button>
            {can("procurement_officer") ? (
              <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add supplier</Button>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          ["Committed spend", inr(totals.spend, true), "Across all purchase orders"],
          ["Open purchase orders", String(totals.open), "Awaiting receipt or closure"],
          ["Average on-time rate", pct(totals.onTime * 100, 1), "Weighted by supplier"]
        ].map(([label, value, hint]) => (
          <Card key={String(label)} className="p-5">
            <p className="text-[11px] text-black/40">{label}</p>
            <p className="mt-2 text-[22px] font-semibold tracking-[-0.03em]">{value}</p>
            <p className="mt-0.5 text-[10px] text-black/30">{hint}</p>
          </Card>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, code or city" className="pl-9" />
        </div>
        <Select value={status} onChange={(event) => setStatus(event.target.value)} className="w-auto min-w-[140px]">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="on_hold">On hold</option>
          <option value="inactive">Inactive</option>
        </Select>
        <span className="ml-auto text-[11px] text-black/35">{data?.length ?? 0} suppliers</span>
      </div>

      {isLoading ? (
        <Skeleton className="h-96" />
      ) : (data ?? []).length === 0 ? (
        <Card><EmptyState icon={<Users className="h-5 w-5" />} title="No suppliers found" description="Adjust your filters or add a new supplier." /></Card>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Supplier</Th>
              <Th>Category</Th>
              <Th>Location</Th>
              <Th className="text-right">Lead time</Th>
              <Th className="text-right">On-time</Th>
              <Th className="text-right">Rating</Th>
              <Th className="text-right">Open POs</Th>
              <Th className="text-right">Committed</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((supplier) => (
              <tr key={supplier.id} className="cursor-pointer transition hover:bg-black/[0.015]" onClick={() => setSelected(supplier)}>
                <Td>
                  <div className="flex items-center gap-3">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-black/[0.045] text-[9px] font-semibold text-black/50">
                      {supplier.name.split(" ").slice(0, 2).map((word) => word[0]).join("")}
                    </span>
                    <div>
                      <p className="font-medium text-ink">{supplier.name}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-black/35">{supplier.code}</p>
                    </div>
                  </div>
                </Td>
                <Td>{supplier.category}</Td>
                <Td>
                  <span className="inline-flex items-center gap-1 text-black/50"><MapPin className="h-3 w-3" /> {supplier.city ?? "—"}</span>
                </Td>
                <Td className="text-right font-mono">{supplier.leadTimeDays}d</Td>
                <Td className="text-right font-mono">{pct(supplier.onTimeRate * 100)}</Td>
                <Td className="text-right">
                  <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {supplier.rating.toFixed(1)}
                  </span>
                </Td>
                <Td className="text-right font-mono">{supplier.openPos}</Td>
                <Td className="text-right font-mono text-[11px]">{inr(supplier.spendCents, true)}</Td>
                <Td><Badge status={supplier.status} /></Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.name ?? "Supplier"}
        description={selected ? `${selected.code} · ${selected.category}` : undefined}
        footer={<Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>}
      >
        {selected ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3">
              {[
                ["On-time delivery", pct(selected.onTimeRate * 100, 1)],
                ["Rating", `${selected.rating.toFixed(1)} / 5`],
                ["Lead time", `${selected.leadTimeDays} days`],
                ["Payment terms", selected.paymentTerms ?? "—"],
                ["Committed spend", inr(selected.spendCents)],
                ["Open purchase orders", String(selected.openPos)]
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-black/[0.025] p-3">
                  <p className="text-[10px] text-black/35">{label}</p>
                  <p className="mt-1 text-[13px] font-medium text-ink">{value}</p>
                </div>
              ))}
            </div>
            <div className="space-y-2 rounded-xl border border-black/[0.06] p-4 text-[12px]">
              <p className="flex items-center gap-2 text-black/55"><Mail className="h-3.5 w-3.5 text-black/30" /> {selected.email}</p>
              {selected.phone ? <p className="text-black/55">{selected.phone}</p> : null}
              <p className="text-black/40">{selected.address ?? "No address on file"}</p>
              <p className="text-[10px] text-black/30">Supplier since {date(selected.createdAt)}</p>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-black/[0.025] px-4 py-3">
              <span className="text-[11px] text-black/45">Account status</span>
              <Badge status={selected.status} />
            </div>
          </div>
        ) : null}
      </Modal>

      {can("procurement_officer") ? (
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="Add supplier"
          description="New suppliers start active and can immediately receive purchase orders."
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button loading={submitting} onClick={createSupplier} disabled={!form.name || !form.email}>Create supplier</Button>
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company name" className="sm:col-span-2"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Precision Metals Ltd." /></Field>
            <Field label="Category"><Input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} /></Field>
            <Field label="Work email"><Input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="orders@supplier.test" /></Field>
            <Field label="Phone" hint="optional"><Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field>
            <Field label="City"><Input value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} /></Field>
            <Field label="Payment terms">
              <Select value={form.paymentTerms} onChange={(event) => setForm({ ...form, paymentTerms: event.target.value })}>
                {["NET15", "NET30", "NET45", "NET60", "ADVANCE"].map((term) => <option key={term}>{term}</option>)}
              </Select>
            </Field>
            <Field label="Lead time (days)"><Input type="number" min={0} value={form.leadTimeDays} onChange={(event) => setForm({ ...form, leadTimeDays: event.target.value })} /></Field>
            <Field label="Initial rating"><Input type="number" min={0} max={5} step={0.1} value={form.rating} onChange={(event) => setForm({ ...form, rating: event.target.value })} /></Field>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
