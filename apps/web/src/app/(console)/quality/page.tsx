"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardCheck, FlaskConical, Search, ShieldX } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { QualityInspection } from "@/lib/types";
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
  useToast,
  cn
} from "@/components/ui";

export default function QualityPage() {
  const { can } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"pending" | "decided" | "all">("pending");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<QualityInspection | null>(null);
  const [result, setResult] = useState<"passed" | "failed" | "on_hold">("passed");
  const [defects, setDefects] = useState("0");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const inspections = useQuery({ queryKey: ["quality"], queryFn: () => api<QualityInspection[]>("/quality-inspections?pageSize=100") });

  const filtered = useMemo(() => {
    const list = inspections.data ?? [];
    const byFilter = filter === "all" ? list : filter === "pending" ? list.filter((row) => row.status === "pending") : list.filter((row) => row.status !== "pending");
    if (!search) return byFilter;
    const term = search.toLowerCase();
    return byFilter.filter((row) => `${row.inspectionNumber} ${row.batchNumber} ${row.sku} ${row.woNumber}`.toLowerCase().includes(term));
  }, [inspections.data, filter, search]);

  const pending = (inspections.data ?? []).filter((row) => row.status === "pending").length;
  const passed = (inspections.data ?? []).filter((row) => row.status === "passed").length;
  const failed = (inspections.data ?? []).filter((row) => row.status === "failed").length;

  function openInspection(inspection: QualityInspection) {
    setSelected(inspection);
    setResult("passed");
    setDefects("0");
    setNotes("");
  }

  async function decide() {
    if (!selected) return;
    setSubmitting(true);
    try {
      await api(`/quality-inspections/${selected.id}/decide`, {
        method: "POST",
        body: { result, defects: Number(defects) || 0, notes: notes || undefined }
      });
      push("success", result === "passed" ? "Batch released to finished goods." : result === "failed" ? "Batch rejected and stock scrapped." : "Batch placed on hold.");
      setSelected(null);
      queryClient.invalidateQueries({ queryKey: ["quality"] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["dispatch"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["work-orders"] });
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not record decision");
    } finally {
      setSubmitting(false);
    }
  }

  if (inspections.isError) return <ErrorState message="Unable to load inspections" retry={() => inspections.refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Quality"
        title="Inspections"
        description="Production output waits in quarantine. Release it, reject it, or keep it on hold."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {([
          ["Pending", pending, "bg-amber-500/10 text-amber-700"],
          ["Released", passed, "bg-emerald-500/10 text-emerald-700"],
          ["Rejected", failed, "bg-rose-500/10 text-rose-700"]
        ] as const).map(([label, value, tone]) => (
          <Card key={String(label)} className="flex items-center gap-4 p-5">
            <span className={cn("grid h-10 w-10 place-items-center rounded-xl", tone)}>
              <FlaskConical className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[22px] font-semibold tracking-[-0.03em]">{value}</p>
              <p className="text-[10px] text-black/35">{label} inspections</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl border border-black/[0.08] bg-white p-1">
          {(["pending", "decided", "all"] as const).map((value) => (
            <button
              key={value}
              onClick={() => setFilter(value)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-[11px] font-medium capitalize transition",
                filter === value ? "bg-ink text-white" : "text-black/45 hover:text-ink"
              )}
            >
              {value}
            </button>
          ))}
        </div>
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search inspection or batch" className="pl-9" />
        </div>
        <span className="ml-auto text-[11px] text-black/35">{filtered.length} inspections</span>
      </div>

      {inspections.isLoading ? (
        <Skeleton className="h-80" />
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<ClipboardCheck className="h-5 w-5" />} title={filter === "pending" ? "Nothing waiting" : "No inspections found"} description="Output from production automatically creates a pending inspection." /></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {filtered.map((inspection) => (
            <Card key={inspection.id} hover className="p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-medium text-ink">{inspection.inspectionNumber}</span>
                    <Badge status={inspection.status} />
                  </div>
                  <p className="mt-2 text-[14px] font-semibold tracking-[-0.01em] text-ink">{inspection.itemName}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-black/35">{inspection.sku} · {inspection.woNumber}</p>
                </div>
                <span className={cn(
                  "grid h-9 w-9 place-items-center rounded-xl",
                  inspection.status === "passed" ? "bg-emerald-500/10 text-emerald-600" : inspection.status === "failed" ? "bg-rose-500/10 text-rose-600" : "bg-amber-500/10 text-amber-600"
                )}>
                  {inspection.status === "passed" ? <CheckCircle2 className="h-4 w-4" /> : inspection.status === "failed" ? <ShieldX className="h-4 w-4" /> : <FlaskConical className="h-4 w-4" />}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-black/[0.05] pt-4">
                {[
                  ["Batch", inspection.batchNumber],
                  ["Quantity", `${qty(inspection.batchQuantity)} units`],
                  ["Sample", `${inspection.sampleSize} units`]
                ].map(([label, value]) => (
                  <div key={label}>
                    <p className="text-[9px] text-black/30">{label}</p>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-black/60">{value}</p>
                  </div>
                ))}
              </div>
              {inspection.notes ? <p className="mt-3 line-clamp-2 text-[10px] leading-relaxed text-black/40">{inspection.notes}</p> : null}
              <div className="mt-4 flex items-center justify-between">
                <span className="text-[9.5px] text-black/30">{date(inspection.createdAt, true)}</span>
                {can("quality_inspector") && inspection.status === "pending" ? (
                  <Button size="sm" onClick={() => openInspection(inspection)}>Inspect batch</Button>
                ) : (
                  <span className="text-[10px] text-black/35">
                    {inspection.status === "pending" ? "Awaiting quality" : `Decided ${date(inspection.decidedAt)}`}
                  </span>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `Inspect ${selected.batchNumber}` : "Inspect batch"}
        description={selected ? `${selected.itemName} · ${selected.woNumber}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSelected(null)}>Cancel</Button>
            <Button
              variant={result === "passed" ? "success" : result === "failed" ? "danger" : "primary"}
              loading={submitting}
              onClick={decide}
            >
              {result === "passed" ? "Release batch" : result === "failed" ? "Reject & scrap" : "Keep on hold"}
            </Button>
          </>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {[
                ["Batch quantity", `${qty(selected.batchQuantity)} units`],
                ["Sample size", `${selected.sampleSize} units`],
                ["Current batch status", titleize(selected.batchStatus)],
                ["Work order", selected.woNumber]
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-black/[0.025] p-3">
                  <p className="text-[10px] text-black/35">{label}</p>
                  <p className="mt-1 text-[12px] font-medium text-ink">{value}</p>
                </div>
              ))}
            </div>
            <Field label="Decision">
              <div className="grid grid-cols-3 gap-2">
                {[
                  ["passed", "Pass", "Release to finished goods"],
                  ["failed", "Fail", "Scrap the whole batch"],
                  ["on_hold", "Hold", "Keep in quarantine"]
                ].map(([value, label, hint]) => (
                  <button
                    key={value}
                    onClick={() => setResult(value as typeof result)}
                    className={cn(
                      "rounded-xl border p-3 text-left transition",
                      result === value ? "border-ink bg-ink text-white" : "border-black/[0.08] bg-white hover:border-black/20"
                    )}
                  >
                    <p className="text-[12px] font-medium">{label}</p>
                    <p className={cn("mt-0.5 text-[9px]", result === value ? "text-white/50" : "text-black/35")}>{hint}</p>
                  </button>
                ))}
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Defects found"><Input type="number" min={0} value={defects} onChange={(event) => setDefects(event.target.value)} /></Field>
              <Field label="Inspector"><Input value="You" readOnly className="bg-black/[0.02] text-black/40" /></Field>
            </div>
            <Field label="Inspection notes">
              <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Dimensional checks, torque results, visual defects…" />
            </Field>
            {result === "failed" ? (
              <div className="rounded-xl border border-rose-500/15 bg-rose-500/[0.06] px-4 py-3 text-[10px] leading-relaxed text-rose-800/70">
                Rejecting writes a negative scrap movement for the full batch quantity. The batch cannot be dispatched.
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
