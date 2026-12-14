import { Router } from "express";
import { z } from "zod";
import { getDb, withTransaction } from "../db/database.js";
import { notFound } from "../lib/errors.js";
import { asyncHandler, ok, pageMeta, parsePagination, validate } from "../lib/http.js";
import { decideQuality } from "../services/production.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req.query as Record<string, unknown>);
    const status = String(req.query.status ?? "");
    const where = status ? "WHERE qi.status = ?" : "";
    const params = status ? [status] : [];
    const total = (
      getDb().prepare(`SELECT COUNT(*) AS c FROM quality_inspections qi ${where}`).get(...params) as { c: number }
    ).c;
    const rows = getDb()
      .prepare(
        `SELECT qi.*, i.name AS item_name, i.sku, b.batch_number, b.quantity AS batch_quantity,
                b.status AS batch_status, wo.wo_number, u.full_name AS inspector_name
         FROM quality_inspections qi
         JOIN items i ON i.id = qi.item_id
         JOIN production_batches b ON b.id = qi.batch_id
         JOIN work_orders wo ON wo.id = qi.work_order_id
         LEFT JOIN users u ON u.id = qi.inspector_id
         ${where}
         ORDER BY qi.created_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset)
      .map((raw) => {
        const q = raw as Record<string, unknown>;
        return {
          id: q.id,
          inspectionNumber: q.inspection_number,
          batchId: q.batch_id,
          batchNumber: q.batch_number,
          batchQuantity: q.batch_quantity,
          batchStatus: q.batch_status,
          workOrderId: q.work_order_id,
          woNumber: q.wo_number,
          itemName: q.item_name,
          sku: q.sku,
          status: q.status,
          inspectorName: q.inspector_name,
          sampleSize: q.sample_size,
          defects: q.defects,
          notes: q.notes,
          decidedAt: q.decided_at,
          createdAt: q.created_at
        };
      });
    ok(res, rows, 200, pageMeta(total, page, pageSize));
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const row = getDb()
      .prepare(
        `SELECT qi.*, i.name AS item_name, i.sku, b.batch_number, b.quantity AS batch_quantity,
                b.status AS batch_status, b.produced_at, wo.wo_number, u.full_name AS inspector_name
         FROM quality_inspections qi
         JOIN items i ON i.id = qi.item_id
         JOIN production_batches b ON b.id = qi.batch_id
         JOIN work_orders wo ON wo.id = qi.work_order_id
         LEFT JOIN users u ON u.id = qi.inspector_id
         WHERE qi.id = ?`
      )
      .get(req.params.id);
    if (!row) throw notFound("Quality inspection");
    const components = getDb()
      .prepare(
        `SELECT bc.quantity, i.sku, i.name AS item_name FROM batch_components bc
         JOIN items i ON i.id = bc.item_id WHERE bc.batch_id = ?`
      )
      .all(String((row as Record<string, unknown>).batch_id));
    ok(res, { ...row, components });
  })
);

router.post(
  "/:id/decide",
  authorize("quality_inspector", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        result: z.enum(["passed", "failed", "on_hold"]),
        notes: z.string().max(500).optional(),
        defects: z.number().int().min(0).max(1_000_000).default(0)
      }),
      req.body
    );
    const db = getDb();
    const result = withTransaction(db, () =>
      decideQuality(db, req.params.id, body.result, req.actor!.id, body.notes, Number(body.defects ?? 0))
    );
    ok(res, result);
  })
);

export default router;
