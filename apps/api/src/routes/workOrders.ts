import { Router } from "express";
import { z } from "zod";
import { getDb, withTransaction } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { conflict, notFound, unprocessable } from "../lib/errors.js";
import { asyncHandler, ok, pageMeta, parsePagination, validate } from "../lib/http.js";
import { generateNumber, newId } from "../lib/ids.js";
import {
  consumeWorkOrder,
  getWorkOrder,
  outputWorkOrder,
  releaseWorkOrder,
  reserveWorkOrder
} from "../services/production.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

const createSchema = z.object({
  bomVersionId: z.string().min(1),
  quantityPlanned: z.number().positive().max(1_000_000),
  warehouseId: z.string().min(1),
  componentWarehouseId: z.string().min(1).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  plannedStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  plannedEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req.query as Record<string, unknown>);
    const status = String(req.query.status ?? "");
    const where = status ? "WHERE wo.status = ?" : "";
    const params = status ? [status] : [];
    const total = (
      getDb()
        .prepare(`SELECT COUNT(*) AS c FROM work_orders wo ${where}`)
        .get(...params) as { c: number }
    ).c;
    const rows = getDb()
      .prepare(
        `SELECT wo.*, i.name AS item_name, i.sku, b.bom_number, w.code AS warehouse_code,
           (SELECT COUNT(*) FROM stock_reservations r WHERE r.work_order_id = wo.id AND r.status = 'active') AS active_reservations,
           (SELECT COUNT(*) FROM production_batches b2 WHERE b2.work_order_id = wo.id) AS batch_count
         FROM work_orders wo
         JOIN items i ON i.id = wo.item_id
         JOIN bom_versions bv ON bv.id = wo.bom_version_id
         JOIN bom_headers b ON b.id = bv.bom_id
         JOIN warehouses w ON w.id = wo.warehouse_id
         ${where}
         ORDER BY wo.created_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset)
      .map((raw) => {
        const w = raw as Record<string, unknown>;
        return {
          id: w.id,
          woNumber: w.wo_number,
          itemId: w.item_id,
          itemName: w.item_name,
          sku: w.sku,
          bomNumber: w.bom_number,
          quantityPlanned: w.quantity_planned,
          quantityProduced: w.quantity_produced,
          warehouseCode: w.warehouse_code,
          status: w.status,
          priority: w.priority,
          plannedStart: w.planned_start,
          plannedEnd: w.planned_end,
          activeReservations: Number(w.active_reservations),
          batchCount: Number(w.batch_count),
          createdAt: w.created_at
        };
      });
    ok(res, rows, 200, pageMeta(total, page, pageSize));
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const wo = getDb()
      .prepare(
        `SELECT wo.*, i.name AS item_name, i.sku, b.bom_number, b.name AS bom_name, bv.version AS bom_version,
                w.code AS warehouse_code, u.full_name AS planner_name
         FROM work_orders wo
         JOIN items i ON i.id = wo.item_id
         JOIN bom_versions bv ON bv.id = wo.bom_version_id
         JOIN bom_headers b ON b.id = bv.bom_id
         JOIN warehouses w ON w.id = wo.warehouse_id
         LEFT JOIN users u ON u.id = wo.created_by
         WHERE wo.id = ?`
      )
      .get(req.params.id);
    if (!wo) throw notFound("Work order");
    const reservations = getDb()
      .prepare(
        `SELECT r.*, i.sku, i.name AS item_name, i.uom
         FROM stock_reservations r JOIN items i ON i.id = r.item_id
         WHERE r.work_order_id = ? ORDER BY i.sku`
      )
      .all(req.params.id);
    const consumptions = getDb()
      .prepare(
        `SELECT c.*, i.sku, i.name AS item_name FROM work_order_consumptions c
         JOIN items i ON i.id = c.item_id WHERE c.work_order_id = ?`
      )
      .all(req.params.id);
    const batches = getDb()
      .prepare(
        `SELECT b.*, qi.id AS inspection_id, qi.status AS inspection_status
         FROM production_batches b
         LEFT JOIN quality_inspections qi ON qi.batch_id = b.id
         WHERE b.work_order_id = ? ORDER BY b.produced_at DESC`
      )
      .all(req.params.id);
    ok(res, { ...wo, reservations, consumptions, batches });
  })
);

router.post(
  "/",
  authorize("production_planner", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(createSchema, req.body);
    const version = getDb()
      .prepare(
        `SELECT bv.*, b.status AS header_status FROM bom_versions bv
         JOIN bom_headers b ON b.id = bv.bom_id WHERE bv.id = ?`
      )
      .get(body.bomVersionId) as
      | { id: string; bom_id: string; status: string; header_status: string; item_id?: string }
      | undefined;
    if (!version) throw notFound("BOM version");
    const header = getDb().prepare("SELECT * FROM bom_headers WHERE id = ?").get(version.bom_id) as
      | { id: string; item_id: string; status: string }
      | undefined;
    if (!header || version.status !== "active" || header.status !== "active") {
      throw unprocessable("Only an active BOM version can be used for a work order");
    }
    if (!getDb().prepare("SELECT id FROM warehouses WHERE id = ?").get(body.warehouseId)) {
      throw notFound("Warehouse");
    }
    const componentWarehouseId =
      body.componentWarehouseId ??
      (getDb().prepare("SELECT id FROM warehouses WHERE type IN ('raw','mixed') ORDER BY code LIMIT 1").get() as
        | { id: string }
        | undefined)?.id;
    if (!componentWarehouseId) throw unprocessable("No raw-material warehouse is configured");
    if (!getDb().prepare("SELECT id FROM warehouses WHERE id = ?").get(componentWarehouseId)) {
      throw notFound("Component warehouse");
    }
    const id = newId();
    const woNumber = generateNumber("WO");
    getDb()
      .prepare(
        `INSERT INTO work_orders
         (id,wo_number,bom_version_id,item_id,quantity_planned,warehouse_id,component_warehouse_id,status,priority,planned_start,planned_end,created_by)
         VALUES (?,?,?,?,?,?,?, 'planned', ?,?,?,?)`
      )
      .run(
        id,
        woNumber,
        body.bomVersionId,
        header.item_id,
        body.quantityPlanned,
        body.warehouseId,
        componentWarehouseId,
        body.priority ?? "normal",
        body.plannedStart ?? null,
        body.plannedEnd ?? null,
        req.actor!.id
      );
    auditAs(req, "work_order.created", "work_order", id, undefined, {
      woNumber,
      quantity: body.quantityPlanned,
      bomVersionId: body.bomVersionId
    });
    ok(res, { id, woNumber, status: "planned" }, 201);
  })
);

router.post(
  "/:id/reserve",
  authorize("production_planner", "warehouse_operator", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const result = withTransaction(db, () => reserveWorkOrder(db, req.params.id, req.actor!.id));
    ok(res, result);
  })
);

router.post(
  "/:id/release",
  authorize("production_planner", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const result = withTransaction(db, () => releaseWorkOrder(db, req.params.id, req.actor!.id));
    ok(res, result);
  })
);

router.post(
  "/:id/consume",
  authorize("warehouse_operator", "admin", "production_planner"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const result = withTransaction(db, () => consumeWorkOrder(db, req.params.id, req.actor!.id));
    ok(res, result);
  })
);

router.post(
  "/:id/output",
  authorize("warehouse_operator", "production_planner", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(z.object({ quantity: z.number().positive().max(1_000_000) }), req.body);
    const db = getDb();
    getWorkOrder(db, req.params.id);
    const result = withTransaction(db, () =>
      outputWorkOrder(db, req.params.id, body.quantity, req.actor!.id)
    );
    ok(res, result, 201);
  })
);

router.post(
  "/:id/hold",
  authorize("quality_inspector", "production_planner", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(z.object({ reason: z.string().min(5).max(300) }), req.body);
    const wo = getWorkOrder(getDb(), req.params.id);
    if (["completed", "cancelled"].includes(wo.status)) throw conflict("Completed work orders cannot be placed on hold");
    getDb().prepare("UPDATE work_orders SET status = 'on_hold', version = version + 1 WHERE id = ?").run(wo.id);
    auditAs(req, "work_order.on_hold", "work_order", wo.id, { status: wo.status }, { status: "on_hold", reason: body.reason });
    ok(res, { status: "on_hold" });
  })
);

router.post(
  "/:id/cancel",
  authorize("production_planner", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const wo = getWorkOrder(getDb(), req.params.id);
    if (["completed", "cancelled"].includes(wo.status)) throw conflict("This work order cannot be cancelled");
    const db = getDb();
    withTransaction(db, () => {
      db.prepare("UPDATE stock_reservations SET status = 'released' WHERE work_order_id = ? AND status = 'active'").run(wo.id);
      db.prepare("UPDATE work_orders SET status = 'cancelled', version = version + 1 WHERE id = ?").run(wo.id);
      auditAs(req, "work_order.cancelled", "work_order", wo.id, { status: wo.status }, { status: "cancelled" });
    });
    ok(res, { status: "cancelled" });
  })
);

router.get(
  "/:id/traceability",
  asyncHandler(async (req, res) => {
    const wo = getWorkOrder(getDb(), req.params.id);
    const batches = getDb()
      .prepare("SELECT * FROM production_batches WHERE work_order_id = ?")
      .all(wo.id) as Array<{ id: string; batch_number: string }>;
    const trace = batches.map((batch) => {
      const components = getDb()
        .prepare(
          `SELECT bc.quantity, i.sku, i.name AS item_name FROM batch_components bc
           JOIN items i ON i.id = bc.item_id WHERE bc.batch_id = ?`
        )
        .all(batch.id);
      const ledger = getDb()
        .prepare(
          `SELECT movement_type, quantity, reference_type, reference_id, created_at, note
           FROM stock_ledger WHERE batch_id = ? ORDER BY id`
        )
        .all(batch.id);
      const dispatches = getDb()
        .prepare(
          `SELECT d.dispatch_number, d.status, dl.quantity FROM dispatch_lines dl
           JOIN dispatch_orders d ON d.id = dl.dispatch_id WHERE dl.batch_id = ?`
        )
        .all(batch.id);
      return { batch, components, ledger, dispatches };
    });
    ok(res, { workOrder: wo, batches: trace });
  })
);

export default router;
