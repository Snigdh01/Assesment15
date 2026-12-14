import { Router } from "express";
import { getDb } from "../db/database.js";
import { asyncHandler, ok } from "../lib/http.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();
router.use(authenticate);

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const counts = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM purchase_orders WHERE status IN ('sent','approved','partially_received')) AS open_pos,
          (SELECT COUNT(*) FROM purchase_orders WHERE status IN ('draft','pending_approval')) AS pending_pos,
          (SELECT COUNT(*) FROM work_orders WHERE status IN ('planned','reserved','released','in_progress')) AS active_wos,
          (SELECT COUNT(*) FROM quality_inspections WHERE status = 'pending') AS pending_qc,
          (SELECT COUNT(*) FROM dispatch_orders WHERE status = 'ready') AS ready_dispatches,
          (SELECT COUNT(*) FROM production_batches WHERE status = 'quality_hold') AS batches_on_hold,
          (SELECT COUNT(*) FROM items WHERE status = 'active') AS active_items,
          (SELECT COUNT(*) FROM suppliers WHERE status = 'active') AS active_suppliers`
      )
      .get() as Record<string, number>;

    const value = db
      .prepare(
        `SELECT COALESCE(SUM(quantity * unit_cost_cents),0) AS value_cents,
                ROUND(COALESCE(SUM(quantity),0),2) AS units
         FROM stock_ledger`
      )
      .get() as { value_cents: number; units: number };

    const lowStock = db
      .prepare(
        `SELECT i.id, i.sku, i.name, i.uom, i.reorder_point,
                ROUND(SUM(l.quantity),2) AS on_hand,
                COALESCE((SELECT SUM(r.quantity) FROM stock_reservations r
                  WHERE r.item_id = i.id AND r.status = 'active'),0) AS reserved
         FROM items i JOIN stock_ledger l ON l.item_id = i.id
         WHERE i.type IN ('raw','packaging')
         GROUP BY i.id
         HAVING on_hand < i.reorder_point
         ORDER BY (i.reorder_point - on_hand) DESC LIMIT 6`
      )
      .all();

    const pipeline = db
      .prepare(
        `SELECT status, COUNT(*) AS count FROM work_orders GROUP BY status`
      )
      .all();

    const warehouseMix = db
      .prepare(
        `SELECT w.code, w.name, ROUND(COALESCE(SUM(l.quantity),0),1) AS units,
                COALESCE(SUM(l.quantity * l.unit_cost_cents),0) AS value_cents
         FROM warehouses w LEFT JOIN stock_ledger l ON l.warehouse_id = w.id
         GROUP BY w.id ORDER BY w.code`
      )
      .all();

    const spendTrend = db
      .prepare(
        `SELECT substr(created_at,1,7) AS month, COALESCE(SUM(total_cents),0) AS spend_cents,
                COUNT(*) AS orders
         FROM purchase_orders WHERE status NOT IN ('draft','cancelled')
         GROUP BY month ORDER BY month`
      )
      .all();

    const recentActivity = db
      .prepare(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.created_at, u.full_name AS actor_name
         FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
         ORDER BY a.created_at DESC LIMIT 10`
      )
      .all();

    const topSuppliers = db
      .prepare(
        `SELECT s.id, s.name, s.rating, s.on_time_rate,
                COALESCE(SUM(CASE WHEN po.status NOT IN ('draft','cancelled') THEN po.total_cents ELSE 0 END),0) AS spend_cents,
                COUNT(CASE WHEN po.status NOT IN ('draft','cancelled') THEN 1 END) AS po_count
         FROM suppliers s LEFT JOIN purchase_orders po ON po.supplier_id = s.id
         GROUP BY s.id ORDER BY s.rating DESC, spend_cents DESC LIMIT 5`
      )
      .all();

    const workOrders = db
      .prepare(
        `SELECT wo.id, wo.wo_number, wo.status, wo.priority, wo.quantity_planned, wo.quantity_produced,
                i.name AS item_name, i.sku
         FROM work_orders wo JOIN items i ON i.id = wo.item_id
         WHERE wo.status NOT IN ('completed','cancelled') ORDER BY
           CASE wo.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END,
           wo.created_at DESC LIMIT 5`
      )
      .all();

    const blockedReservations = db
      .prepare("SELECT COUNT(*) AS c FROM stock_reservations WHERE status = 'active'")
      .get() as { c: number };

    ok(res, {
      kpis: {
        openPurchaseOrders: Number(counts.open_pos),
        pendingPurchaseOrders: Number(counts.pending_pos),
        activeWorkOrders: Number(counts.active_wos),
        pendingInspections: Number(counts.pending_qc),
        readyDispatches: Number(counts.ready_dispatches),
        batchesOnHold: Number(counts.batches_on_hold),
        activeItems: Number(counts.active_items),
        activeSuppliers: Number(counts.active_suppliers),
        inventoryValueCents: Number(value.value_cents),
        inventoryUnits: Number(value.units),
        activeReservations: Number(blockedReservations.c)
      },
      lowStock,
      pipeline,
      warehouseMix,
      spendTrend,
      recentActivity,
      topSuppliers,
      workOrders
    });
  })
);

export default router;
