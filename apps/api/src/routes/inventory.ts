import { Router } from "express";
import { z } from "zod";
import { findUserById, getDb } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { forbidden, notFound, unprocessable } from "../lib/errors.js";
import { asyncHandler, ok, pageMeta, parsePagination, validate } from "../lib/http.js";
import { newId, requestHash } from "../lib/ids.js";
import { getStockMatrix, postLedger } from "../services/inventory.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

router.get(
  "/balances",
  asyncHandler(async (req, res) => {
    const rows = getStockMatrix(getDb(), {
      warehouseId: req.query.warehouseId ? String(req.query.warehouseId) : undefined,
      itemId: req.query.itemId ? String(req.query.itemId) : undefined
    });
    ok(res, rows);
  })
);

router.get(
  "/batches",
  asyncHandler(async (req, res) => {
    const status = req.query.status ? String(req.query.status) : "released";
    const warehouseId = req.query.warehouseId ? String(req.query.warehouseId) : null;
    const rows = getDb()
      .prepare(
        `SELECT b.id, b.batch_number, b.item_id, b.quantity, b.status, b.produced_at,
           i.sku, i.name AS item_name, i.uom,
           w.id AS warehouse_id, w.code AS warehouse_code,
           COALESCE((SELECT SUM(dl.quantity) FROM dispatch_lines dl WHERE dl.batch_id = b.id),0) AS allocated
         FROM production_batches b
         JOIN items i ON i.id = b.item_id
         JOIN warehouses w ON w.id = b.warehouse_id
         WHERE b.status = ? ${warehouseId ? "AND b.warehouse_id = ?" : ""}
         ORDER BY b.produced_at DESC`
      )
      .all(...(warehouseId ? [status, warehouseId] : [status]))
      .map((raw) => {
        const b = raw as Record<string, unknown>;
        return {
          id: b.id,
          batchNumber: b.batch_number,
          itemId: b.item_id,
          sku: b.sku,
          itemName: b.item_name,
          uom: b.uom,
          quantity: Number(b.quantity),
          allocated: Number(b.allocated),
          available: Math.round((Number(b.quantity) - Number(b.allocated)) * 1000) / 1000,
          warehouseId: b.warehouse_id,
          warehouseCode: b.warehouse_code,
          status: b.status,
          producedAt: b.produced_at
        };
      });
    ok(res, rows);
  })
);

router.get(
  "/summary",
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const totals = db
      .prepare(
        `SELECT
           COUNT(DISTINCT item_id) AS sku_count,
           ROUND(COALESCE(SUM(quantity),0),2) AS total_units,
           COALESCE(SUM(quantity * unit_cost_cents),0) AS value_cents,
           COUNT(DISTINCT warehouse_id) AS warehouse_count
         FROM stock_ledger`
      )
      .get() as Record<string, number>;
    const reservations = db
      .prepare("SELECT COALESCE(SUM(quantity),0) AS qty FROM stock_reservations WHERE status = 'active'")
      .get() as { qty: number };
    const belowReorder = (
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM (
             SELECT i.id, SUM(l.quantity) AS on_hand, i.reorder_point
             FROM stock_ledger l JOIN items i ON i.id = l.item_id
             GROUP BY i.id HAVING on_hand < i.reorder_point
           )`
        )
        .get() as { c: number }
    ).c;
    ok(res, {
      skuCount: Number(totals.sku_count ?? 0),
      totalUnits: Number(totals.total_units ?? 0),
      valueCents: Number(totals.value_cents ?? 0),
      warehouseCount: Number(totals.warehouse_count ?? 0),
      activeReservedUnits: Number(reservations.qty ?? 0),
      belowReorder
    });
  })
);

router.get(
  "/ledger",
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req.query as Record<string, unknown>);
    const conditions: string[] = [];
    const params: Array<string | number> = [];
    for (const [key, column] of [
      ["itemId", "l.item_id"],
      ["warehouseId", "l.warehouse_id"],
      ["movementType", "l.movement_type"]
    ]) {
      if (req.query[key]) {
        conditions.push(`${column} = ?`);
        params.push(String(req.query[key]));
      }
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const total = (
      getDb().prepare(`SELECT COUNT(*) AS c FROM stock_ledger l ${where}`).get(...params) as { c: number }
    ).c;
    const rows = getDb()
      .prepare(
        `SELECT l.*, i.sku, i.name AS item_name, i.uom, w.code AS warehouse_code, b.code AS bin_code,
                u.full_name AS actor_name
         FROM stock_ledger l
         JOIN items i ON i.id = l.item_id
         JOIN warehouses w ON w.id = l.warehouse_id
         LEFT JOIN bins b ON b.id = l.bin_id
         LEFT JOIN users u ON u.id = l.actor_id
         ${where}
         ORDER BY l.id DESC LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset)
      .map((raw) => {
        const l = raw as Record<string, unknown>;
        return {
          id: l.id,
          itemId: l.item_id,
          sku: l.sku,
          itemName: l.item_name,
          uom: l.uom,
          warehouseCode: l.warehouse_code,
          binCode: l.bin_code,
          batchId: l.batch_id,
          movementType: l.movement_type,
          quantity: l.quantity,
          unitCostCents: l.unit_cost_cents,
          referenceType: l.reference_type,
          referenceId: l.reference_id,
          balanceAfter: l.balance_after,
          note: l.note,
          actorName: l.actor_name,
          createdAt: l.created_at
        };
      });
    ok(res, rows, 200, pageMeta(total, page, pageSize));
  })
);

router.post(
  "/adjustments",
  authorize("warehouse_operator", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        itemId: z.string().min(1),
        warehouseId: z.string().min(1),
        binId: z.string().optional(),
        quantity: z.number().refine((v) => v !== 0, "Adjustment cannot be zero").refine((v) => Math.abs(v) <= 1_000_000),
        reason: z.string().min(5).max(300)
      }),
      req.body
    );
    const actor = findUserById(req.actor!.id)!;
    if (actor.role === "warehouse_operator" && actor.warehouse_id && actor.warehouse_id !== body.warehouseId) {
      throw forbidden("You can only adjust stock in your assigned warehouse");
    }
    const item = getDb().prepare("SELECT * FROM items WHERE id = ?").get(body.itemId) as
      | { id: string; unit_cost_cents: number }
      | undefined;
    if (!item) throw notFound("Item");
    const warehouse = getDb().prepare("SELECT id FROM warehouses WHERE id = ?").get(body.warehouseId);
    if (!warehouse) throw notFound("Warehouse");
    const bin = body.binId
      ? (getDb().prepare("SELECT id FROM bins WHERE id = ? AND warehouse_id = ?").get(body.binId, body.warehouseId) as { id: string } | undefined)
      : (getDb().prepare("SELECT id FROM bins WHERE warehouse_id = ? ORDER BY code LIMIT 1").get(body.warehouseId) as { id: string } | undefined);
    if (!bin) throw unprocessable("No bin is available for this adjustment");

    const db = getDb();
    db.exec("BEGIN IMMEDIATE");
    let ledgerId = "";
    try {
      const result = db
        .prepare(
          `INSERT INTO stock_ledger
            (item_id,warehouse_id,bin_id,movement_type,quantity,unit_cost_cents,reference_type,reference_id,balance_after,note,actor_id)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`
        )
        .run(
          item.id,
          body.warehouseId,
          bin.id,
          "adjustment",
          body.quantity,
          item.unit_cost_cents,
          "stock_adjustment",
          null,
          0,
          body.reason,
          actor.id
        );
      ledgerId = String(result.lastInsertRowid);
      db.prepare(
        `UPDATE stock_ledger SET balance_after = (
           SELECT ROUND(SUM(quantity),3) FROM stock_ledger l2
           WHERE l2.item_id = stock_ledger.item_id AND l2.warehouse_id = stock_ledger.warehouse_id AND l2.id <= stock_ledger.id
         ) WHERE id = ?`
      ).run(ledgerId);
      db.prepare("UPDATE stock_ledger SET reference_id = ? WHERE id = ?").run(ledgerId, ledgerId);
      const balance = db
        .prepare("SELECT COALESCE(SUM(quantity),0) AS qty FROM stock_ledger WHERE item_id = ? AND warehouse_id = ?")
        .get(item.id, body.warehouseId) as { qty: number };
      if (Number(balance.qty) < -0.0001) throw unprocessable("Adjustment would result in negative stock");
      db.exec("COMMIT");
      auditAs(req, "stock.adjusted", "stock_ledger", ledgerId, undefined, body);
      ok(res, { ledgerId, balanceAfter: Number(balance.qty) }, 201);
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        /* ignore */
      }
      throw err;
    }
  })
);

export default router;
