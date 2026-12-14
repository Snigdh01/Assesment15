"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Barcode,
  BellRing,
  Boxes,
  CheckCircle2,
  FileSpreadsheet,
  QrCode,
  Radio,
  ScanLine,
  ServerCog,
  Ship,
  Truck
} from "lucide-react";
import { ApiError, api, API_URL, getAccessToken } from "@/lib/api";
import type { IntegrationData } from "@/lib/types";
import { date, titleize } from "@/lib/format";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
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

interface IntegrationPayload extends IntegrationData {
  counts?: Array<{ status: string; count: number }>;
}

const seedCsv = `code,name,category,email,city,lead_time_days
SUP-EDF-01,Everest Die Forge,Metals,orders@everestforge.test,Pune,12
SUP-OPT-02,Optima Sensors,Electronics,orders@optimasensors.test,Bengaluru,18`;

export default function IntegrationsPage() {
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"events" | "notifications" | "scans" | "data">("events");
  const [scanCode, setScanCode] = useState("");
  const [scanType, setScanType] = useState("goods_receipt");
  const [lastScan, setLastScan] = useState<{ label: string; resolvedType: string; code: string } | null>(null);
  const [entity, setEntity] = useState<"suppliers" | "items">("suppliers");
  const [csv, setCsv] = useState(seedCsv);
  const [importing, setImporting] = useState(false);
  const [scanning, setScanning] = useState(false);

  const integrations = useQuery({
    queryKey: ["integrations"],
    queryFn: () => api<IntegrationPayload>("/integrations/events")
  });

  const data = integrations.data;
  const events = data?.events ?? [];
  const notifications = data?.notifications ?? [];
  const scans = data?.scans ?? [];
  const delivered = useMemo(() => events.filter((event) => event.status === "processed").length, [events]);

  async function runScan() {
    if (!scanCode.trim()) return;
    setScanning(true);
    try {
      const result = await api<{ label: string; resolvedType: string; code: string }>("/integrations/scan", {
        method: "POST",
        body: { code: scanCode.trim(), scanType }
      });
      setLastScan(result);
      setScanCode("");
      push("success", `Scanned ${result.label} · ${titleize(result.resolvedType)}`);
      queryClient.invalidateQueries({ queryKey: ["integrations"] });
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Scan could not be resolved");
    } finally {
      setScanning(false);
    }
  }

  async function importCsv() {
    setImporting(true);
    try {
      const result = await api<{ imported: number }>("/integrations/import", {
        method: "POST",
        body: { entity, csv }
      });
      push("success", `${result.imported} ${entity} imported in a single transaction.`);
      queryClient.invalidateQueries({ queryKey: ["integrations"] });
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      queryClient.invalidateQueries({ queryKey: ["items"] });
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Import failed");
    } finally {
      setImporting(false);
    }
  }

  async function download(kind: "inventory" | "suppliers") {
    const response = await fetch(`${API_URL}/integrations/export?entity=${kind}`, {
      headers: { authorization: `Bearer ${getAccessToken()}` }
    });
    if (!response.ok) {
      push("error", "Export failed");
      return;
    }
    const blob = await response.blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `supplysphere-${kind}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    push("success", `${titleize(kind)} CSV downloaded.`);
  }

  if (integrations.isError) return <ErrorState message="Unable to load integrations" retry={() => integrations.refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Ecosystem"
        title="Integrations"
        description="Supplier portals, carrier sandboxes, barcode capture and EDI-style CSV exchange — all in one place."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1.5 text-[10px] font-medium text-black/50">
            <Radio className="h-3 w-3 text-emerald-500" /> Webhook receiver live
          </span>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          ["Webhook events", events.length, `${delivered} processed`, BellRing, "text-azure"],
          ["Notifications", notifications.length, "Supplier + buyer emails", BellRing, "text-violet"],
          ["Barcode scans", scans.length, "Goods, batches and orders", ScanLine, "text-emerald-600"],
          ["Data duties", "2", "CSV import & export", FileSpreadsheet, "text-amber-600"]
        ] as const).map(([label, value, hint, Icon, tone]) => (
          <Card key={String(label)} className="p-5">
            <div className="flex items-start justify-between">
              <p className="text-[11px] text-black/40">{label}</p>
              <Icon className={cn("h-4 w-4", tone)} />
            </div>
            <p className="mt-2 text-[24px] font-semibold tracking-[-0.03em]">{value}</p>
            <p className="text-[10px] text-black/30">{hint}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-1 border-b border-black/[0.06] p-2">
              {[
                ["events", "Webhook events", Radio],
                ["notifications", "Notifications", BellRing],
                ["scans", "Barcode scans", Barcode],
                ["data", "CSV exchange", FileSpreadsheet]
              ].map(([value, label, Icon]) => (
                <button
                  key={String(value)}
                  onClick={() => setTab(value as typeof tab)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium transition",
                    tab === value ? "bg-ink text-white" : "text-black/45 hover:bg-black/[0.04] hover:text-ink"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" /> {label as string}
                </button>
              ))}
            </div>

            {integrations.isLoading ? (
              <div className="p-5"><Skeleton className="h-72" /></div>
            ) : tab === "events" ? (
              <div className="p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-[13px] font-semibold">Supplier & carrier callbacks</p>
                    <p className="mt-0.5 text-[11px] text-black/35">Verified with HMAC-SHA256 and replay-protected</p>
                  </div>
                  <Badge tone="success">Receiver healthy</Badge>
                </div>
                {events.length === 0 ? (
                  <EmptyState icon={<Radio className="h-5 w-5" />} title="No webhook events yet" description="Supplier acknowledgements and shipping updates will appear here." />
                ) : (
                  <TableShell className="rounded-none border-0">
                    <thead>
                      <tr>
                        <Th>Provider</Th>
                        <Th>Event</Th>
                        <Th>External ID</Th>
                        <Th>Attempts</Th>
                        <Th>Status</Th>
                        <Th>Received</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {events.map((event) => (
                        <tr key={event.id}>
                          <Td><Badge tone="violet">{titleize(event.provider)}</Badge></Td>
                          <Td>
                            <p className="font-mono text-[11px] text-black/65">{event.eventType}</p>
                            {event.lastError ? <p className="mt-0.5 text-[9px] text-rose-600">{event.lastError}</p> : null}
                          </Td>
                          <Td className="font-mono text-[9.5px] text-black/35">{event.externalId}</Td>
                          <Td className="font-mono text-[11px]">{event.attempts}</Td>
                          <Td><Badge status={event.status === "processed" ? "passed" : event.status} /></Td>
                          <Td className="text-[10px] text-black/40">{date(event.createdAt, true)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </TableShell>
                )}
              </div>
            ) : tab === "notifications" ? (
              <div className="p-5">
                <p className="text-[13px] font-semibold">Outbound notifications</p>
                <p className="mt-0.5 text-[11px] text-black/35">Supplier and buyer notifications, captured for audit</p>
                <div className="mt-4 divide-y divide-black/[0.04]">
                  {notifications.length === 0 ? (
                    <EmptyState icon={<BellRing className="h-5 w-5" />} title="No notifications" />
                  ) : notifications.map((notification) => (
                    <div key={notification.id} className="flex items-start gap-3 py-3">
                      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-black/[0.04] text-black/40">
                        <BellRing className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-[11.5px] font-medium text-ink">{notification.subject}</p>
                          <Badge tone="info">{notification.channel}</Badge>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-black/40">{notification.recipient}</p>
                        <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-black/35">{notification.body}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <Badge status={notification.status} />
                        <p className="mt-1 text-[9px] text-black/25">{date(notification.createdAt, true)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : tab === "scans" ? (
              <div className="p-5">
                <p className="text-[13px] font-semibold">Barcode & QR scan log</p>
                <p className="mt-0.5 text-[11px] text-black/35">Scans resolve to items, batches, purchase orders or dispatches</p>
                <div className="mt-4 space-y-1.5">
                  {scans.length === 0 ? (
                    <EmptyState icon={<Barcode className="h-5 w-5" />} title="No scans yet" description="Use the scan simulator to resolve a code." />
                  ) : scans.map((scan) => (
                    <div key={scan.id} className="flex items-center justify-between rounded-lg bg-black/[0.025] px-3 py-2.5 text-[10.5px]">
                      <div className="flex items-center gap-2">
                        <QrCode className="h-3.5 w-3.5 text-black/30" />
                        <span className="font-mono text-black/60">{scan.code}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone="info">{titleize(scan.scanType)}</Badge>
                        <span className="text-[9px] text-black/30">{date(scan.createdAt, true)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[13px] font-semibold">CSV import & export</p>
                    <p className="mt-0.5 text-[11px] text-black/35">Bulk master data exchange with transactional validation</p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => download("inventory")}><ArrowDownToLine className="h-3.5 w-3.5" /> Inventory</Button>
                    <Button variant="secondary" size="sm" onClick={() => download("suppliers")}><ArrowDownToLine className="h-3.5 w-3.5" /> Suppliers</Button>
                  </div>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <Field label="Entity">
                    <Select value={entity} onChange={(event) => setEntity(event.target.value as typeof entity)}>
                      <option value="suppliers">Suppliers</option>
                      <option value="items">Items</option>
                    </Select>
                  </Field>
                  <Field label="Rows">
                    <Input readOnly value={`${csv.trim().split(/\r?\n/).length - 1} data rows`} className="bg-black/[0.02] text-black/45" />
                  </Field>
                </div>
                <Field label="CSV payload" className="mt-3">
                  <Textarea value={csv} onChange={(event) => setCsv(event.target.value)} className="min-h-[168px] font-mono text-[10px]" spellCheck={false} />
                </Field>
                <div className="mt-3 flex items-center justify-between">
                  <p className="text-[9.5px] text-black/30">Imports are all-or-nothing. Duplicate keys abort the transaction.</p>
                  <Button size="sm" loading={importing} onClick={importCsv}>
                    <ArrowUpFromLine className="h-3.5 w-3.5" /> Import {entity}
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-2 text-[13px] font-semibold">
              <ScanLine className="h-4 w-4 text-azure" /> Scan simulator
            </div>
            <p className="mt-1 text-[10.5px] leading-relaxed text-black/40">
              Resolve a SKU, batch, PO or dispatch number exactly as a handheld scanner would.
            </p>
            <div className="mt-4 space-y-3">
              <Field label="Code"><Input value={scanCode} onChange={(event) => setScanCode(event.target.value)} placeholder="RM-STEEL-02 or BATCH-2026-1204" /></Field>
              <Field label="Scan context">
                <Select value={scanType} onChange={(event) => setScanType(event.target.value)}>
                  {["goods_receipt", "material_issue", "production_output", "dispatch"].map((value) => (
                    <option key={value} value={value}>{titleize(value)}</option>
                  ))}
                </Select>
              </Field>
              <Button className="w-full" loading={scanning} onClick={runScan} disabled={!scanCode.trim()}>
                <Barcode className="h-4 w-4" /> Resolve scan
              </Button>
            </div>
            {lastScan ? (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-500/[0.06] px-3 py-2.5 text-[10px] text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{lastScan.code} → {lastScan.label} ({titleize(lastScan.resolvedType)})</span>
              </div>
            ) : null}
          </Card>

          <Card className="p-5">
            <p className="text-[13px] font-semibold">Supplier mock portal</p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-black/40">
              Purchase orders can be acknowledged, and advance-ship notices received, over signed webhooks.
            </p>
            <div className="mt-3 space-y-2 text-[10px]">
              {[
                ["Endpoint", "POST /api/v1/webhooks/supplier"],
                ["Signature", "X-SupplySphere-Signature"],
                ["Events", "po.acknowledged · asn.created"]
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between">
                  <span className="text-black/35">{label}</span>
                  <span className="font-mono text-[9px] text-black/60">{value}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/[0.08] px-2.5 py-1 text-[9px] font-medium text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> Idempotent replay protected
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2 text-[13px] font-semibold">
              <Ship className="h-4 w-4 text-violet" /> Shipping sandbox
            </div>
            <p className="mt-1 text-[10.5px] leading-relaxed text-black/40">
              Carrier label creation and tracking events run against a sandbox adapter with deterministic responses.
            </p>
            <div className="mt-3 space-y-2">
              {([
                ["BlueDart Surface", "Tracking + POD", Truck],
                ["Delhivery Express", "Label generation", Boxes],
                ["Internal fleet", "Route manifests", ServerCog]
              ] as const).map(([name, detail, Icon]) => (
                <div key={String(name)} className="flex items-center gap-2 rounded-lg bg-black/[0.025] px-3 py-2 text-[10px]">
                  <Icon className="h-3.5 w-3.5 text-black/30" />
                  <div className="flex-1">
                    <p className="text-black/60">{name as string}</p>
                    <p className="text-[9px] text-black/30">{detail as string}</p>
                  </div>
                  <Badge tone="success">Sandbox</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
