import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db/database.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { callPlanningService } from "../lib/planningClient.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

function now() {
  return new Date();
}

function operationsSnapshot() {
  const db = getDb();
  const suppliers = db
    .prepare(
      `SELECT s.id, s.name, s.rating, s.on_time_rate,
         COALESCE(SUM(CASE WHEN po.status NOT IN ('draft','cancelled') THEN po.total_cents ELSE 0 END),0) AS spend_cents,
         COUNT(CASE WHEN po.status NOT IN ('draft','cancelled') THEN 1 END) AS po_count,
         SUM(CASE WHEN po.expected_date IS NOT NULL AND po.status = 'received'
                   AND date(po.expected_date) < date(po.approved_at) THEN 1 ELSE 0 END) AS late_orders
       FROM suppliers s LEFT JOIN purchase_orders po ON po.supplier_id = s.id
       GROUP BY s.id`
    )
    .all()
    .map((raw) => {
      const s = raw as Record<string, unknown>;
      return {
        supplierId: s.id,
        name: s.name,
        rating: Number(s.rating),
        onTimeRate: Number(s.on_time_rate),
        spendCents: Number(s.spend_cents),
        poCount: Number(s.po_count),
        lateOrders: Number(s.late_orders),
      };
    });

  const inventoryRows = db
    .prepare(
      `SELECT i.id AS item_id, i.sku, i.name, i.unit_cost_cents,
        ROUND(SUM(l.quantity),2) AS on_hand, MAX(l.created_at) AS last_movement
       FROM items i JOIN stock_ledger l ON l.item_id = i.id
       GROUP BY i.id HAVING on_hand > 0`
    )
    .all() as Array<{ item_id: string; sku: string; name: string; unit_cost_cents: number; on_hand: number; last_movement: string }>;
  const inventory = inventoryRows.map((r) => {
    const ageDays = Math.max(0, Math.floor((now().getTime() - new Date(r.last_movement).getTime()) / 86_400_000));
    return {
      itemId: r.item_id,
      sku: r.sku,
      name: r.name,
      onHand: Number(r.on_hand),
      valueCents: Math.round(Number(r.on_hand) * Number(r.unit_cost_cents)),
      ageDays
    };
  });

  const production = db
    .prepare(
      `SELECT i.sku, i.name, wo.quantity_planned, wo.quantity_produced, COUNT(*) AS orders
       FROM work_orders wo JOIN items i ON i.id = wo.item_id
       WHERE wo.status IN ('completed','in_progress')
       GROUP BY i.id`
    )
    .all()
    .map((raw) => {
      const p = raw as Record<string, unknown>;
      const planned = Number(p.quantity_planned);
      const produced = Number(p.quantity_produced);
      return {
        sku: p.sku,
        name: p.name,
        planned,
        produced,
        orders: Number(p.orders),
        yieldPercent: planned > 0 ? Math.round((produced / planned) * 1000) / 10 : 0
      };
    });

  const dispatch = db
    .prepare("SELECT status, COUNT(*) AS count FROM dispatch_orders GROUP BY status")
    .all() as Array<{ status: string; count: number }>;

  const downtime = db
    .prepare(
      `SELECT status, COUNT(*) AS count FROM work_orders
       WHERE status IN ('on_hold','cancelled') GROUP BY status`
    )
    .all() as Array<{ status: string; count: number }>;

  const quality = db
    .prepare(
      `SELECT status, COUNT(*) AS count FROM quality_inspections GROUP BY status`
    )
    .all() as Array<{ status: string; count: number }>;

  return { suppliers, inventory, production, dispatch, downtime, quality };
}

router.get(
  "/operations",
  asyncHandler(async (_req, res) => {
    const snapshot = operationsSnapshot();
    const result = await callPlanningService("/v1/operations/analytics", snapshot, () => {
      const totalSpend = snapshot.suppliers.reduce((sum, s) => sum + s.spendCents, 0);
      const supplierPerformance = snapshot.suppliers.map((s) => ({
        ...s,
        score: Math.round((s.rating * 10 + s.onTimeRate * 50 + Math.min(30, s.poCount * 3)) * 10) / 10,
        sharePercent: totalSpend ? Math.round((s.spendCents / totalSpend) * 1000) / 10 : 0
      }));
      const aging = [
        { bucket: "0–30 days", valueCents: 0, items: 0 },
        { bucket: "31–60 days", valueCents: 0, items: 0 },
        { bucket: "61–90 days", valueCents: 0, items: 0 },
        { bucket: "90+ days", valueCents: 0, items: 0 }
      ];
      for (const item of snapshot.inventory) {
        const idx = item.ageDays > 90 ? 3 : item.ageDays > 60 ? 2 : item.ageDays > 30 ? 1 : 0;
        aging[idx].valueCents += item.valueCents;
        aging[idx].items += 1;
      }
      const planned = snapshot.production.reduce((s, p) => s + p.planned, 0);
      const produced = snapshot.production.reduce((s, p) => s + p.produced, 0);
      const dispatchTotals = Object.fromEntries(snapshot.dispatch.map((d) => [d.status, d.count]));
      const totalDispatch = snapshot.dispatch.reduce((s, d) => s + d.count, 0);
      return {
        generatedAt: now().toISOString(),
        supplierPerformance,
        inventoryAging: aging,
        productionYield: {
          overallPercent: planned ? Math.round((produced / planned) * 1000) / 10 : 0,
          byItem: snapshot.production
        },
        fulfillment: {
          total: totalDispatch,
          byStatus: dispatchTotals,
          fulfillmentRate: totalDispatch
            ? Math.round((((dispatchTotals.delivered ?? 0) + (dispatchTotals.dispatched ?? 0)) / totalDispatch) * 1000) / 10
            : 0
        },
        downtime: {
          onHold: snapshot.downtime.find((d) => d.status === "on_hold")?.count ?? 0,
          cancelled: snapshot.downtime.find((d) => d.status === "cancelled")?.count ?? 0,
          estimatedHours: (snapshot.downtime.find((d) => d.status === "on_hold")?.count ?? 0) * 8
        },
        quality: Object.fromEntries(snapshot.quality.map((q) => [q.status, q.count]))
      };
    });
    ok(res, result.data, 200, { source: result.source, degraded: result.degraded ?? false });
  })
);

function planningPayload(demandOverride?: Array<{ itemId: string; quantity: number }>) {
  const db = getDb();
  const items = db
    .prepare(
      `SELECT i.id, i.sku, i.name, i.type, i.uom, i.unit_cost_cents AS unitCostCents,
         i.safety_stock AS safetyStock, i.reorder_point AS reorderPoint, i.lead_time_days AS leadTimeDays,
         ROUND(COALESCE((SELECT SUM(l.quantity) FROM stock_ledger l WHERE l.item_id = i.id),0),3) AS onHand
       FROM items i WHERE i.status = 'active'`
    )
    .all() as Array<Record<string, unknown>>;

  const boms = db
    .prepare("SELECT id, item_id FROM bom_headers WHERE status = 'active'")
    .all() as Array<{ id: string; item_id: string }>;
  const bomDefinitions = boms.map((bom) => {
    const version = db
      .prepare("SELECT id FROM bom_versions WHERE bom_id = ? AND status = 'active' ORDER BY version DESC LIMIT 1")
      .get(bom.id) as { id: string } | undefined;
    const components = version
      ? db
          .prepare(
            `SELECT bl.component_item_id AS itemId, bl.quantity_per AS quantityPer, bl.scrap_percent AS scrapPercent
             FROM bom_lines bl WHERE bl.bom_version_id = ?`
          )
          .all(version.id)
      : [];
    return { parentItemId: bom.item_id, components };
  });

  let demand: Array<{ itemId: string; quantity: number; dueInDays?: number }>;
  if (demandOverride && demandOverride.length) {
    demand = demandOverride.map((d, index) => ({ ...d, dueInDays: 7 + index * 3 }));
  } else {
    demand = (
      db
        .prepare(
          `SELECT item_id AS itemId, SUM(quantity_planned - quantity_produced) AS quantity
           FROM work_orders WHERE status IN ('planned','reserved','released','in_progress')
           GROUP BY item_id`
        )
        .all() as Array<{ itemId: string; quantity: number }>
    ).map((d, index) => ({ ...d, quantity: Number(d.quantity), dueInDays: 7 + index * 3 }));
  }

  return {
    horizonDays: 30,
    items: items.map((i) => ({
      ...i,
      onHand: Number(i.onHand),
      safetyStock: Number(i.safetyStock),
      reorderPoint: Number(i.reorderPoint),
      leadTimeDays: Number(i.leadTimeDays),
      unitCostCents: Number(i.unitCostCents)
    })),
    boms: bomDefinitions,
    demand
  };
}

router.get(
  "/mrp",
  asyncHandler(async (_req, res) => {
    const payload = planningPayload();
    const result = await callPlanningService("/v1/mrp/plan", payload, () => {
      const plan = payload.demand.map((d) => {
        const item = payload.items.find((i) => (i as Record<string, unknown>).id === (d as { itemId: string }).itemId) as
          | Record<string, unknown>
          | undefined;
        const gross = d.quantity;
        const onHand = Number(item?.onHand ?? 0);
        const safety = Number(item?.safetyStock ?? 0);
        const net = Math.max(0, gross + safety - onHand);
        return {
          itemId: d.itemId,
          sku: String(item?.sku ?? d.itemId),
          name: String(item?.name ?? d.itemId),
          grossRequirement: gross,
          onHand,
          safetyStock: safety,
          netRequirement: Math.round(net * 1000) / 1000,
          plannedOrderQty: Math.ceil(net),
          leadTimeDays: Number(item?.leadTimeDays ?? 0),
          shortage: net > 0,
          earliestStart: new Date(Date.now() + 7 * 86_400_000 - Number(item?.leadTimeDays ?? 0) * 86_400_000).toISOString().slice(0, 10)
        };
      });
      return {
        generatedAt: now().toISOString(),
        horizonDays: payload.horizonDays,
        plan,
        shortages: plan.filter((p) => p.shortage),
        assumptions: ["Fallback TS planning engine", "30-day horizon", "No lot-sizing beyond ceiling"],
        capacity: { loadHours: payload.demand.length * 4, availableHours: 160, utilisationPercent: (payload.demand.length * 4) / 160 * 100 }
      };
    });
    ok(res, result.data, 200, { source: result.source, degraded: result.degraded ?? false });
  })
);

router.post(
  "/mrp",
  authorize("production_planner", "procurement_officer", "admin", "finance_officer"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        demand: z
          .array(z.object({ itemId: z.string().min(1), quantity: z.number().positive().max(1_000_000) }))
          .min(1)
          .max(500)
      }),
      req.body
    );
    const payload = planningPayload(body.demand);
    const result = await callPlanningService("/v1/mrp/plan", payload, () => {
      const plan = payload.demand.map((d) => {
        const item = payload.items.find((i) => (i as Record<string, unknown>).id === d.itemId) as
          | Record<string, unknown>
          | undefined;
        const onHand = Number(item?.onHand ?? 0);
        const safety = Number(item?.safetyStock ?? 0);
        const net = Math.max(0, d.quantity + safety - onHand);
        return {
          itemId: d.itemId,
          sku: String(item?.sku ?? d.itemId),
          name: String(item?.name ?? d.itemId),
          grossRequirement: d.quantity,
          onHand,
          safetyStock: safety,
          netRequirement: Math.round(net * 1000) / 1000,
          plannedOrderQty: Math.ceil(net),
          leadTimeDays: Number(item?.leadTimeDays ?? 0),
          shortage: net > 0
        };
      });
      return {
        generatedAt: now().toISOString(),
        horizonDays: payload.horizonDays,
        plan,
        shortages: plan.filter((p) => p.shortage),
        assumptions: ["Fallback TS planning engine"],
        capacity: { loadHours: payload.demand.length * 4, availableHours: 160, utilisationPercent: (payload.demand.length * 4) / 160 * 100 }
      };
    });
    ok(res, result.data, 200, { source: result.source, degraded: result.degraded ?? false });
  })
);

export default router;
