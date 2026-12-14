"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Boxes, CheckCircle2, GitBranch, Plus, Search, Trash2 } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Bom, Item } from "@/lib/types";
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
  useToast
} from "@/components/ui";

interface Availability {
  quantity: number;
  available: boolean;
  totalMaterialCostCents: number;
  components: Array<{ itemId: string; sku: string; itemName: string; uom: string; required: number; available: number; shortfall: number; lineCostCents: number }>;
}

interface DraftLine {
  componentItemId: string;
  quantityPer: string;
  scrapPercent: string;
}

export default function BomsPage() {
  const { can } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [checkQty, setCheckQty] = useState("10");
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ itemId: "", name: "", yieldQuantity: "1" });
  const [lines, setLines] = useState<DraftLine[]>([{ componentItemId: "", quantityPer: "1", scrapPercent: "0" }]);

  const boms = useQuery({ queryKey: ["boms"], queryFn: () => api<Bom[]>("/boms") });
  const items = useQuery({ queryKey: ["items"], queryFn: () => api<Item[]>("/items") });
  const detail = useQuery({
    queryKey: ["bom", detailId],
    queryFn: () => api<Bom>(`/boms/${detailId}`),
    enabled: !!detailId
  });
  const availability = useQuery({
    queryKey: ["bom-availability", detailId, checkQty],
    queryFn: () => api<Availability>(`/boms/${detailId}/availability?quantity=${Number(checkQty) || 1}`),
    enabled: !!detailId
  });

  const filtered = useMemo(() => {
    const list = boms.data ?? [];
    if (!search) return list;
    const term = search.toLowerCase();
    return list.filter((bom) => `${bom.bomNumber} ${bom.name} ${bom.sku} ${bom.itemName}`.toLowerCase().includes(term));
  }, [boms.data, search]);

  const finished = (items.data ?? []).filter((item) => item.type === "finished" || item.type === "component");
  const components = (items.data ?? []).filter((item) => item.type === "raw" || item.type === "component");

  async function createBom() {
    setSubmitting(true);
    try {
      await api("/boms", {
        method: "POST",
        body: {
          itemId: form.itemId,
          name: form.name,
          yieldQuantity: Number(form.yieldQuantity) || 1,
          lines: lines
            .filter((line) => line.componentItemId && Number(line.quantityPer) > 0)
            .map((line) => {
              const item = (items.data ?? []).find((entry) => entry.id === line.componentItemId);
              return {
                componentItemId: line.componentItemId,
                quantityPer: Number(line.quantityPer),
                scrapPercent: Number(line.scrapPercent) || 0,
                unitId: item?.unitId
              };
            })
        }
      });
      push("success", "Bill of materials created with an active version.");
      setOpen(false);
      setLines([{ componentItemId: "", quantityPer: "1", scrapPercent: "0" }]);
      setForm({ itemId: "", name: "", yieldQuantity: "1" });
      queryClient.invalidateQueries({ queryKey: ["boms"] });
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not create BOM");
    } finally {
      setSubmitting(false);
    }
  }

  if (boms.isError) return <ErrorState message="Unable to load BOMs" retry={() => boms.refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Production engineering"
        title="Bills of materials"
        description="Versioned recipes with scrap allowances, material cost and live availability checks."
        actions={can("production_planner", "procurement_officer") ? <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New BOM</Button> : null}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search BOM or SKU" className="pl-9" />
        </div>
        <span className="ml-auto text-[11px] text-black/35">{filtered.length} bills of materials</span>
      </div>

      {boms.isLoading ? (
        <Skeleton className="h-80" />
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<GitBranch className="h-5 w-5" />} title="No bills of materials" description="Create a BOM before planning a work order." /></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((bom) => (
            <button
              key={bom.id}
              onClick={() => {
                setDetailId(bom.id);
                setCheckQty("10");
              }}
              className="group rounded-2xl border border-black/[0.06] bg-white p-5 text-left transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_rgba(0,0,0,0.06)]"
            >
              <div className="flex items-start justify-between">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-500/10 text-violet">
                  <GitBranch className="h-5 w-5" />
                </span>
                <Badge status={bom.status} />
              </div>
              <p className="mt-4 text-[14px] font-semibold tracking-[-0.01em] text-ink">{bom.name}</p>
              <p className="mt-0.5 text-[10px] text-black/35">{bom.itemName}</p>
              <div className="mt-3 flex items-center gap-2">
                <span className="rounded-md bg-black/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-black/45">{bom.bomNumber}</span>
                <span className="font-mono text-[9px] text-black/30">v{bom.currentVersion}</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 border-t border-black/[0.05] pt-4">
                <div>
                  <p className="text-[10px] text-black/30">Components</p>
                  <p className="mt-0.5 font-mono text-[13px] text-ink">{bom.componentCount}</p>
                </div>
                <div>
                  <p className="text-[10px] text-black/30">Versions</p>
                  <p className="mt-0.5 font-mono text-[13px] text-ink">{bom.versionCount}</p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      <Modal
        open={!!detailId}
        onClose={() => setDetailId(null)}
        title={detail.data?.name ?? "Bill of materials"}
        description={detail.data ? `${detail.data.bomNumber} · ${detail.data.sku}` : undefined}
        width="max-w-3xl"
        footer={<Button variant="secondary" onClick={() => setDetailId(null)}>Close</Button>}
      >
        {detail.isLoading || !detail.data ? (
          <Skeleton className="h-64" />
        ) : (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["Output item", detail.data.itemName],
                ["Current version", `v${detail.data.currentVersion}`],
                ["Last updated", date(detail.data.createdAt)]
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-black/[0.025] p-3">
                  <p className="text-[10px] text-black/35">{label}</p>
                  <p className="mt-1 text-[12px] font-medium text-ink">{value}</p>
                </div>
              ))}
            </div>

            <div>
              <p className="mb-2 text-[11px] font-medium text-black/55">Components · active version</p>
              <div className="overflow-hidden rounded-xl border border-black/[0.07]">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-black/[0.02]">
                    <tr>
                      <th className="px-3 py-2 font-medium text-black/40">Component</th>
                      <th className="px-3 py-2 text-right font-medium text-black/40">Per unit</th>
                      <th className="px-3 py-2 text-right font-medium text-black/40">Scrap</th>
                      <th className="px-3 py-2 text-right font-medium text-black/40">Effective</th>
                      <th className="px-3 py-2 text-right font-medium text-black/40">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detail.data.versions ?? [])[0]?.lines.map((line) => (
                      <tr key={line.id} className="border-t border-black/[0.05]">
                        <td className="px-3 py-2.5">
                          <p className="font-medium text-ink">{line.itemName}</p>
                          <p className="font-mono text-[9px] text-black/35">{line.sku}</p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{qty(line.quantityPer)} {line.uom}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-black/45">{line.scrapPercent}%</td>
                        <td className="px-3 py-2.5 text-right font-mono">{qty(line.effectiveQuantity)}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{inr(line.lineCostCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-black/[0.02]">
                    <tr>
                      <td colSpan={4} className="px-3 py-2.5 text-right text-[10px] text-black/40">Material cost per unit</td>
                      <td className="px-3 py-2.5 text-right font-mono text-[12px] font-semibold">{inr((detail.data.versions ?? [])[0]?.totalCostCents ?? 0)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-black/[0.06] p-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-[12px] font-medium text-ink">Can we build it?</p>
                  <p className="mt-0.5 text-[10px] text-black/35">Checks raw-material warehouse availability</p>
                </div>
                <div className="flex items-center gap-2">
                  <Input type="number" min={1} value={checkQty} onChange={(event) => setCheckQty(event.target.value)} className="w-24" />
                  <span className="text-[11px] text-black/40">units</span>
                </div>
              </div>
              {availability.isLoading ? <Skeleton className="mt-4 h-24" /> : availability.data ? (
                <>
                  <div className="mt-4 flex items-center justify-between rounded-lg bg-black/[0.025] px-3 py-2.5">
                    <span className="text-[11px] text-black/50">Material cost for {qty(availability.data.quantity)} units</span>
                    <span className="font-mono text-[12px] font-semibold">{inr(availability.data.totalMaterialCostCents)}</span>
                  </div>
                  <div className="mt-3 space-y-2">
                    {availability.data.components.map((component) => (
                      <div key={component.itemId} className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="truncate text-black/50">{component.sku}</span>
                            <span className="font-mono text-black/40">{qty(component.required)} / {qty(component.available)} {component.uom}</span>
                          </div>
                          <div className="mt-1">
                            <ProgressBar value={component.available} max={Math.max(component.required, 1)} color={component.shortfall > 0 ? "#ff375f" : "#30d158"} />
                          </div>
                        </div>
                        {component.shortfall > 0 ? (
                          <Badge tone="danger">short {qty(component.shortfall)}</Badge>
                        ) : (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-lg bg-black/[0.025] px-3 py-2">
                    <span className="text-[10px] text-black/40">Overall</span>
                    <Badge tone={availability.data.available ? "success" : "warning"}>{availability.data.available ? "Ready to build" : "Material shortage"}</Badge>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        )}
      </Modal>

      {can("production_planner", "procurement_officer") ? (
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title="New bill of materials"
          description="Creates a BOM header and an active v1 with the components below."
          width="max-w-2xl"
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
              <Button loading={submitting} onClick={createBom} disabled={!form.itemId || !form.name || lines.every((line) => !line.componentItemId)}>Create BOM</Button>
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Output item" className="sm:col-span-2">
              <Select value={form.itemId} onChange={(event) => setForm({ ...form, itemId: event.target.value })}>
                <option value="">Select finished or component item</option>
                {finished.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}
              </Select>
            </Field>
            <Field label="BOM name"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="HydraFlow P-100 · standard" /></Field>
            <Field label="Yield quantity"><Input type="number" min={0.001} step="0.001" value={form.yieldQuantity} onChange={(event) => setForm({ ...form, yieldQuantity: event.target.value })} /></Field>
          </div>
          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[12px] font-medium text-black/60">Components</p>
              <Button size="sm" variant="secondary" onClick={() => setLines([...lines, { componentItemId: "", quantityPer: "1", scrapPercent: "0" }])}>
                <Plus className="h-3 w-3" /> Add component
              </Button>
            </div>
            <div className="space-y-2">
              {lines.map((line, index) => (
                <div key={index} className="grid gap-2 rounded-xl border border-black/[0.06] p-3 sm:grid-cols-[1.6fr_0.7fr_0.7fr_auto]">
                  <Select value={line.componentItemId} onChange={(event) => {
                    const next = [...lines];
                    next[index] = { ...line, componentItemId: event.target.value };
                    setLines(next);
                  }}>
                    <option value="">Select component</option>
                    {components.map((item) => <option key={item.id} value={item.id}>{item.sku} · {item.name}</option>)}
                  </Select>
                  <Input type="number" min={0.001} step="0.001" placeholder="Qty per unit" value={line.quantityPer} onChange={(event) => {
                    const next = [...lines];
                    next[index] = { ...line, quantityPer: event.target.value };
                    setLines(next);
                  }} />
                  <Input type="number" min={0} max={100} step="0.1" placeholder="Scrap %" value={line.scrapPercent} onChange={(event) => {
                    const next = [...lines];
                    next[index] = { ...line, scrapPercent: event.target.value };
                    setLines(next);
                  }} />
                  <Button variant="ghost" size="sm" onClick={() => setLines(lines.filter((_, i) => i !== index))} disabled={lines.length === 1}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
