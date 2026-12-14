"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  KeyRound,
  Lock,
  Search,
  ServerCog,
  ShieldCheck,
  UserCog,
  UserRound,
  Users
} from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { AdminUser } from "@/lib/types";
import { date, inr, titleize } from "@/lib/format";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Select,
  Skeleton,
  TableShell,
  Td,
  Th,
  useToast,
  cn
} from "@/components/ui";

const roleMatrix: Array<{ role: string; label: string; scopes: string[] }> = [
  { role: "procurement_officer", label: "Procurement officer", scopes: ["Suppliers", "Purchase orders", "Receive (PO scope)"] },
  { role: "supplier", label: "Supplier", scopes: ["Own POs", "Acknowledge", "Ship notices"] },
  { role: "warehouse_operator", label: "Warehouse operator", scopes: ["Receipts", "Inventory", "Dispatch (assigned site)"] },
  { role: "production_planner", label: "Production planner", scopes: ["BOMs", "Work orders", "MRP"] },
  { role: "quality_inspector", label: "Quality inspector", scopes: ["Inspections", "Batch release", "Hold"] },
  { role: "finance_officer", label: "Finance officer", scopes: ["PO approval above limit", "Analytics", "Audit"] }
];

const roleTone: Record<string, "info" | "violet" | "success" | "warning" | "danger" | "neutral"> = {
  admin: "danger",
  procurement_officer: "info",
  supplier: "violet",
  warehouse_operator: "warning",
  production_planner: "success",
  quality_inspector: "info",
  finance_officer: "neutral"
};

export default function AdminPage() {
  const { user } = useAuth();
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const users = useQuery({ queryKey: ["admin", "users"], queryFn: () => api<AdminUser[]>("/admin/users"), enabled: user?.role === "admin" });

  const filtered = useMemo(() => {
    const list = users.data ?? [];
    return list.filter((row) => {
      const matchesRole = !role || row.role === role;
      const term = search.toLowerCase();
      const matchesSearch = !term || `${row.fullName} ${row.email} ${row.role}`.toLowerCase().includes(term);
      return matchesRole && matchesSearch;
    });
  }, [users.data, search, role]);

  const summary = useMemo(() => {
    const list = users.data ?? [];
    return {
      total: list.length,
      active: list.filter((row) => row.status === "active").length,
      suppliers: list.filter((row) => row.role === "supplier").length,
      admins: list.filter((row) => row.role === "admin").length
    };
  }, [users.data]);

  async function toggleStatus(target: AdminUser) {
    const next = target.status === "active" ? "suspended" : "active";
    setBusy(target.id);
    try {
      await api(`/admin/users/${target.id}/status`, { method: "PATCH", body: { status: next } });
      push("success", `${target.fullName} is now ${next}.`);
      queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    } catch (err) {
      push("error", err instanceof ApiError ? err.message : "Could not change status");
    } finally {
      setBusy(null);
    }
  }

  if (user?.role !== "admin") {
    return <ErrorState message="Administration is restricted to administrators. Ask an administrator if you need access." />;
  }

  if (users.isError) return <ErrorState message="Unable to load administration data. Administrator access is required." retry={() => users.refetch()} />;

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="People & access"
        description="Manage identities, role scope and approval limits. Every status change is audited."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1.5 text-[10px] font-medium text-black/50">
            <Lock className="h-3 w-3" /> RBAC enforced server-side
          </span>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          ["Total identities", summary.total, "Across every role", Users, "text-azure"],
          ["Active accounts", summary.active, "Able to sign in", UserRound, "text-emerald-600"],
          ["Supplier accounts", summary.suppliers, "Scoped to their own POs", Building2, "text-violet"],
          ["Administrators", summary.admins, "Full platform scope", ShieldCheck, "text-rose-600"]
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

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-black/25" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or email" className="pl-9" />
        </div>
        <Select value={role} onChange={(event) => setRole(event.target.value)} className="w-auto min-w-[170px]">
          <option value="">All roles</option>
          {["admin", "procurement_officer", "supplier", "warehouse_operator", "production_planner", "quality_inspector", "finance_officer"].map((value) => (
            <option key={value} value={value}>{titleize(value)}</option>
          ))}
        </Select>
        <span className="ml-auto text-[11px] text-black/35">{filtered.length} identities</span>
      </div>

      {users.isLoading ? (
        <Skeleton className="h-96" />
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<Users className="h-5 w-5" />} title="No users match" description="Adjust the filters to find an identity." /></Card>
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>Identity</Th>
              <Th>Role</Th>
              <Th>Scope</Th>
              <Th className="text-right">Approval limit</Th>
              <Th>Joined</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id} className="transition hover:bg-black/[0.015]">
                <Td>
                  <div className="flex items-center gap-3">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink text-[9px] font-semibold text-white">
                      {row.fullName.split(" ").map((word) => word[0]).slice(0, 2).join("")}
                    </span>
                    <div>
                      <p className="font-medium text-ink">{row.fullName}</p>
                      <p className="mt-0.5 text-[10px] text-black/35">{row.email}</p>
                    </div>
                  </div>
                </Td>
                <Td><Badge tone={roleTone[row.role] ?? "neutral"}>{titleize(row.role)}</Badge></Td>
                <Td className="text-[10px] text-black/45">
                  {row.warehouseCode ?? row.supplierName ?? row.plant ?? "Global"}
                </Td>
                <Td className="text-right font-mono text-[11px]">{inr(row.approvalLimitCents)}</Td>
                <Td className="text-[10px] text-black/40">{date(row.createdAt)}</Td>
                <Td><Badge status={row.status} /></Td>
                <Td>
                  {row.id === user?.id ? (
                    <span className="text-[10px] text-black/30">You</span>
                  ) : (
                    <Button
                      size="sm"
                      variant={row.status === "active" ? "secondary" : "success"}
                      loading={busy === row.id}
                      onClick={() => toggleStatus(row)}
                    >
                      {row.status === "active" ? "Suspend" : "Activate"}
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <div className="mt-8">
        <p className="text-[15px] font-semibold tracking-[-0.02em]">Role matrix</p>
        <p className="mt-0.5 text-[11px] text-black/35">Least-privilege scopes applied by the API, not just the interface</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {roleMatrix.map((entry) => (
            <Card key={entry.role} className="p-4">
              <div className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-black/[0.04] text-black/40">
                  <UserCog className="h-3.5 w-3.5" />
                </span>
                <p className="text-[12px] font-medium text-ink">{entry.label}</p>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {entry.scopes.map((scope) => (
                  <span key={scope} className="rounded-md bg-black/[0.035] px-2 py-0.5 text-[9px] text-black/45">{scope}</span>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            <KeyRound className="h-4 w-4 text-azure" /> Security posture
          </div>
          <div className="mt-4 space-y-2.5">
            {[
              ["Access tokens", "JWT · 15 minute TTL"],
              ["Refresh tokens", "Rotating · 7 day TTL"],
              ["Password hashing", "scrypt with per-user salt"],
              ["Approval threshold", "₹2,500 · finance above limit"],
              ["Idempotency", "Enforced on receipts & dispatch"]
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between rounded-lg bg-black/[0.025] px-3 py-2 text-[10.5px]">
                <span className="text-black/45">{label}</span>
                <span className="font-mono text-[9.5px] text-black/65">{value}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 text-[13px] font-semibold">
            <ServerCog className="h-4 w-4 text-violet" /> Runtime
          </div>
          <div className="mt-4 space-y-2.5">
            {[
              ["API", "Express · /api/v1 · :4000", "Online"],
              ["Console", "Next.js 15 · :3000", "Online"],
              ["Planning", "FastAPI · :8001", "Online"],
              ["Database", "SQLite demo · Postgres 16 schema", "Healthy"],
              ["Cache", "Redis · rate limits & idempotency", "Ready"]
            ].map(([label, detail, status]) => (
              <div key={label} className="flex items-center justify-between rounded-lg bg-black/[0.025] px-3 py-2 text-[10.5px]">
                <div>
                  <p className="text-black/60">{label}</p>
                  <p className="font-mono text-[9px] text-black/30">{detail}</p>
                </div>
                <Badge tone="success">{status}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
