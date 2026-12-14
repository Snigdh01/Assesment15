import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { conflict, notFound } from "../lib/errors.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { generateNumber, newId } from "../lib/ids.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

const itemSchema = z.object({
  sku: z.string().min(2).max(40).optional(),
  name: z.string().min(2).max(160),
  type: z.enum(["raw", "finished", "packaging", "consumable"]),
  uom: z.enum(["EA", "KG", "L", "M", "BOX"]),
  unitCostCents: z.number().int().min(0).max(1_000_000_000),
  reorderPoint: z.number().min(0).max(1_000_000).default(0),
  safetyStock: z.number().min(0).max(1_000_000).default(0),
  leadTimeDays: z.number().int().min(0).max(365).default(7)
});

const warehouseSchema = z.object({
  code: z.string().min(2).max(30).optional(),
  name: z.string().min(2).max(120),
  plant: z.string().min(2).max(100),
  address: z.string().max(200).optional(),
  type: z.enum(["raw", "finished", "mixed"]).default("raw")
});

router.get(
  "/items",
  asyncHandler(async (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT i.*, u.code AS unit_code,
           (SELECT COALESCE(SUM(l.quantity),0) FROM stock_ledger l WHERE l.item_id = i.id) AS total_on_hand
         FROM items i JOIN units u ON u.id = i.unit_id
         WHERE i.status = 'active' ORDER BY i.type, i.sku`
      )
      .all()
      .map((raw) => {
        const r = raw as Record<string, unknown>;
        return {
          id: r.id,
          sku: r.sku,
          name: r.name,
          type: r.type,
          uom: r.uom,
          unitId: r.unit_id,
          unitCostCents: r.unit_cost_cents,
          reorderPoint: r.reorder_point,
          safetyStock: r.safety_stock,
          leadTimeDays: r.lead_time_days,
          status: r.status,
          totalOnHand: Number(r.total_on_hand)
        };
      });
    ok(res, rows);
  })
);

router.post(
  "/items",
  authorize("procurement_officer", "production_planner", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(itemSchema, req.body);
    const sku = body.sku ?? generateNumber("ITEM");
    if (getDb().prepare("SELECT id FROM items WHERE sku = ?").get(sku)) throw conflict("SKU already exists");
    const unit = getDb().prepare("SELECT id FROM units WHERE code = ?").get(body.uom) as { id: string } | undefined;
    if (!unit) throw notFound("Unit");
    const id = newId();
    getDb()
      .prepare(
        `INSERT INTO items (id,sku,name,type,uom,unit_id,unit_cost_cents,reorder_point,safety_stock,lead_time_days)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        id,
        sku,
        body.name,
        body.type,
        body.uom,
        unit.id,
        body.unitCostCents,
        Number(body.reorderPoint ?? 0),
        Number(body.safetyStock ?? 0),
        Number(body.leadTimeDays ?? 7)
      );
    auditAs(req, "item.created", "item", id, undefined, body);
    ok(res, { id, sku, ...body }, 201);
  })
);

router.get(
  "/warehouses",
  asyncHandler(async (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT w.*,
           (SELECT COUNT(*) FROM bins b WHERE b.warehouse_id = w.id) AS bin_count,
           (SELECT COALESCE(SUM(l.quantity),0) FROM stock_ledger l WHERE l.warehouse_id = w.id) AS total_units
         FROM warehouses w ORDER BY w.code`
      )
      .all()
      .map((raw) => {
        const r = raw as Record<string, unknown>;
        return {
          id: r.id,
          code: r.code,
          name: r.name,
          plant: r.plant,
          address: r.address,
          type: r.type,
          status: r.status,
          binCount: Number(r.bin_count),
          totalUnits: Number(r.total_units)
        };
      });
    ok(res, rows);
  })
);

router.get(
  "/warehouses/:id/bins",
  asyncHandler(async (req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT b.*,
          (SELECT COALESCE(SUM(l.quantity),0) FROM stock_ledger l WHERE l.bin_id = b.id) AS occupancy
         FROM bins b WHERE b.warehouse_id = ? ORDER BY b.code`
      )
      .all(req.params.id);
    ok(res, rows);
  })
);

router.post(
  "/warehouses",
  authorize("admin", "warehouse_operator"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(warehouseSchema, req.body);
    const id = newId();
    const code = body.code ?? generateNumber("WH");
    getDb()
      .prepare("INSERT INTO warehouses (id,code,name,plant,address,type) VALUES (?,?,?,?,?,?)")
      .run(id, code, body.name, body.plant, body.address ?? null, body.type ?? "raw");
    const binId = newId();
    getDb()
      .prepare("INSERT INTO bins (id,warehouse_id,code,name) VALUES (?,?,?,?)")
      .run(binId, id, "RECV", "Receiving bin");
    auditAs(req, "warehouse.created", "warehouse", id, undefined, body);
    ok(res, { id, code, ...body }, 201);
  })
);

router.post(
  "/warehouses/:id/bins",
  authorize("admin", "warehouse_operator"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        code: z.string().min(1).max(20),
        name: z.string().min(1).max(120),
        capacity: z.number().positive().max(1_000_000).default(10000)
      }),
      req.body
    );
    const warehouse = getDb().prepare("SELECT id FROM warehouses WHERE id = ?").get(req.params.id);
    if (!warehouse) throw notFound("Warehouse");
    if (getDb().prepare("SELECT id FROM bins WHERE warehouse_id = ? AND code = ?").get(req.params.id, body.code)) {
      throw conflict("Bin code already exists in this warehouse");
    }
    const id = newId();
    getDb()
      .prepare("INSERT INTO bins (id,warehouse_id,code,name,capacity) VALUES (?,?,?,?,?)")
      .run(id, req.params.id, body.code, body.name, Number(body.capacity ?? 10000));
    auditAs(req, "bin.created", "bin", id, undefined, body);
    ok(res, { id, warehouseId: req.params.id, ...body }, 201);
  })
);

export default router;
