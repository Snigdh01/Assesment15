"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Fingerprint, History, Search, ShieldCheck } from "lucide-react";
import { api, apiEnvelope } from "@/lib/api";
import type { AuditRow } from "@/lib/types";
import { date, titleize } from "@/lib/format";
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  TableShell,
  Td,
  Th,
  cn
} from "@/components/ui";

const entityFilters = [
  "purchase_order",
  "goods_receipt",
  "stock_ledger",
  "work_order",
  "production_batch",
  "quality_inspection",
  "dispatch_order",
  "supplier",
  "item",
  "user",
  "integration"
];

export default function AuditPage() {
  const [search, setSearch] = useState("");
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditRow | null>(null);

  const audit = useQuery({
    queryKey: ["audit", entityType, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: "50" });
      if (entityType) params.set("entityType", entityType);
      return apiEnvelope<AuditRow[]>(`/audit-logs?${params.toString()}`);
    }
  });

  const rows = useMemo(() => {
    const list = audit.data?.data ?? [];
    if (!search) return list;
    const term = search.toLowerCase();
    return list.filter((row) => `${row.action} ${row.entityType} ${row.actorName} ${row.entityId ?? ""}`.toLowerCase().includes(term));
  }, [audit.data, search]);

  const total = Number(audit.data?.meta?.total ?? rows.length);
  const pageSize = Number(audit.data?.meta?.pageSize ?? 50);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  if (audit.isError) return <ErrorState message="Unable to load the audit trail" retry={() => audit.refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Governance"
        title="Audit trail"
        description="Every privileged action is appended with actor, before/after state and the originating request ID."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/15 bg-emerald-500/[0.07] px-3 py-1.5 text-[10px] font-medium text-emerald-700">
            <ShieldCheck className="h-3 w-3" /> Immutable, append-only
          </span>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          ["Events recorded", total, "Across the whole platform"],
          ["Actor attribution", "100%", "Every mutation carries an identity"],
          ["Request correlation", "Enabled", "Traced with X-Request-Id"]
        ].map(([label, value, hint]) => (
          <Card key={String(label)} className="p-5">
            <p className="text-[11px] text-black/40">{label}</p>
            <p className="mt-2 text-[22px] font-semibold tracking-[-0.03em]">{value}</p>
            <p className="text-[10px] text-black/30">{hint}</p>
          </Card>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search action, actor or entity"
            className="pl-9"
          />
        </div>
        <Select
          value={entityType}
          onChange={(event) => {
            setEntityType(event.target.value);
            setPage(1);
          }}
          className="w-auto min-w-[180px]"
        >
          <option value="">All entity types</option>
          {entityFilters.map((value) => (
            <option key={value} value={value}>{titleize(value)}</option>
          ))}
        </Select>
        <span className="ml-auto text-[11px] text-black/35">{rows.length} of {total} events</span>
      </div>

      {audit.isLoading ? (
        <Skeleton className="h-96" />
      ) : rows.length === 0 ? (
        <Card><EmptyState icon={<History className="h-5 w-5" />} title="No audit events" description="Actions will appear here as roles make changes." /></Card>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>When</Th>
              <Th>Actor</Th>
              <Th>Action</Th>
              <Th>Entity</Th>
              <Th>Entity ID</Th>
              <Th>Request</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="cursor-pointer transition hover:bg-black/[0.015]" onClick={() => setSelected(row)}>
                <Td className="whitespace-nowrap text-[10px] text-black/45">{date(row.createdAt, true)}</Td>
                <Td>
                  <p className="font-medium text-ink">{row.actorName}</p>
                  <p className="text-[9.5px] text-black/35">{row.actorRole ? titleize(row.actorRole) : "System"}</p>
                </Td>
                <Td>
                  <span className="font-mono text-[10.5px] text-black/65">{row.action}</span>
                </Td>
                <Td><Badge tone="info">{titleize(row.entityType)}</Badge></Td>
                <Td className="font-mono text-[9.5px] text-black/35">{row.entityId ? row.entityId.slice(0, 18) : "—"}</Td>
                <Td className="font-mono text-[9.5px] text-black/30">{row.requestId ?? "—"}</Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <div className="mt-4 flex items-center justify-between rounded-xl border border-black/[0.06] bg-white px-4 py-3 text-[11px] text-black/45">
        <span>Page {page} of {totalPages}</span>
        <div className="flex gap-2">
          <button
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            disabled={page <= 1}
            className="rounded-lg border border-black/[0.08] px-3 py-1.5 transition hover:bg-black/[0.03] disabled:opacity-40"
          >
            Previous
          </button>
          <button
            onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
            disabled={page >= totalPages}
            className="rounded-lg border border-black/[0.08] px-3 py-1.5 transition hover:bg-black/[0.03] disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? titleize(selected.action) : "Audit event"}
        description={selected ? `${titleize(selected.entityType)} · ${selected.actorName}` : undefined}
        width="max-w-2xl"
        footer={
          <button
            onClick={() => setSelected(null)}
            className="rounded-xl bg-white px-4 py-2 text-sm font-medium text-ink ring-1 ring-black/10 transition hover:bg-black/[0.03]"
          >
            Close
          </button>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Actor", selected.actorName],
                ["Role", selected.actorRole ? titleize(selected.actorRole) : "System"],
                ["Request ID", selected.requestId ?? "—"],
                ["When", date(selected.createdAt, true)]
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-black/[0.025] p-3">
                  <p className="text-[10px] text-black/35">{label}</p>
                  <p className="mt-1 truncate font-mono text-[10px] text-ink">{value}</p>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-black/[0.06] px-4 py-2.5 text-[10.5px] text-black/45">
              <Fingerprint className="h-3.5 w-3.5" /> Entity <span className="font-mono text-black/60">{selected.entityType}</span>
              <span className="font-mono text-[9px] text-black/30">{selected.entityId ?? "—"}</span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ["Before", selected.before],
                ["After", selected.after]
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-xl border border-black/[0.06]">
                  <p className="border-b border-black/[0.05] px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-black/35">{label as string}</p>
                  <pre className={cn("max-h-64 overflow-auto scrollbar-thin p-3 text-[9.5px] leading-relaxed", label === "Before" ? "text-black/50" : "text-emerald-900/70")}>
{value ? JSON.stringify(value, null, 2) : "—"}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
