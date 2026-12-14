import { Router } from "express";
import { z } from "zod";
import { findUserById, getDb } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { conflict, notFound, unprocessable } from "../lib/errors.js";
import { asyncHandler, ok, pageMeta, parsePagination, validate } from "../lib/http.js";
import { generateNumber, newId, requestHash, roundQty } from "../lib/ids.js";
import { postLedger } from "../services/inventory.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

const receiptSchema = z.object({
  poId: z.string().min(1),
  binId: z.string().min(1).optional(),
  notes: z.string().max(500).optional(),
  lines: z
    .array(
      z.object({
        poLineId: z.string().min(1),
        quantity: z.number().positive().max(1_000_000),
        acceptedQuantity: z.number().min(0).max(1_000_000).optional(),
        rejectedQuantity: z.number().min(0).max(1_000_000).optional(),
        batchCode: z.string().max(60).optional()
      })
    )
    .min(1)
    .max(200)
});

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const { page, pageSize, offset } = parsePagination(_req.query as Record<string, unknown>);
    const total = (getDb().prepare("SELECT COUNT(*) AS c FROM goods_receipts").get() as { c: number }).c;
    const rows = getDb()
      .prepare(
        `SELECT gr.*, po.po_number, s.name AS supplier_name, w.code AS warehouse_code,
           (SELECT COUNT(*) FROM receipt_lines rl WHERE rl.receipt_id = gr.id) AS line_count,
           (SELECT COALESCE(SUM(rl.accepted_quantity),0) FROM receipt_lines rl WHERE rl.receipt_id = gr.id) AS accepted_qty
         FROM goods_receipts gr
         JOIN purchase_orders po ON po.id = gr.po_id
         JOIN suppliers s ON s.id = po.supplier_id
         JOIN warehouses w ON w.id = gr.warehouse_id
         ORDER BY gr.created_at DESC LIMIT ? OFFSET ?`
      )
      .all(pageSize, offset)
      .map((raw) => {
        const r = raw as Record<string, unknown>;
        return {
          id: r.id,
          receiptNumber: r.receipt_number,
          poId: r.po_id,
          poNumber: r.po_number,
          supplierName: r.supplier_name,
          warehouseCode: r.warehouse_code,
          status: r.status,
          lineCount: Number(r.line_count),
          acceptedQty: Number(r.accepted_qty),
          receivedBy: r.received_by,
          notes: r.notes,
          createdAt: r.created_at
        };
      });
    ok(res, rows, 200, pageMeta(total, page, pageSize));
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const receipt = getDb()
      .prepare(
        `SELECT gr.*, po.po_number, s.name AS supplier_name, w.code AS warehouse_code
         FROM goods_receipts gr
         JOIN purchase_orders po ON po.id = gr.po_id
         JOIN suppliers s ON s.id = po.supplier_id
         JOIN warehouses w ON w.id = gr.warehouse_id
         WHERE gr.id = ?`
      )
      .get(req.params.id);
    if (!receipt) throw notFound("Goods receipt");
    const lines = getDb()
      .prepare(
        `SELECT rl.*, i.sku, i.name AS item_name, i.uom
         FROM receipt_lines rl JOIN items i ON i.id = rl.item_id
         WHERE rl.receipt_id = ?`
      )
      .all(req.params.id)
      .map((raw) => {
        const l = raw as Record<string, unknown>;
        return {
          id: l.id,
          poLineId: l.po_line_id,
          itemId: l.item_id,
          sku: l.sku,
          itemName: l.item_name,
          uom: l.uom,
          quantity: l.quantity,
          acceptedQuantity: l.accepted_quantity,
          rejectedQuantity: l.rejected_quantity,
          unitCostCents: l.unit_cost_cents,
          batchCode: l.batch_code
        };
      });
    ok(res, { ...receipt, lines });
  })
);

router.post(
  "/",
  authorize("warehouse_operator", "procurement_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const key = req.header("idempotency-key");
    if (!key || key.length < 8 || key.length > 100) {
      throw unprocessable("An Idempotency-Key header (8–100 characters) is required");
    }
    const body = validate(receiptSchema, req.body);
    const hash = requestHash(body);
    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM idempotency_keys WHERE route = ? AND idem_key = ?")
      .get("POST /goods-receipts", key) as
      | { request_hash: string; response_json: string; status_code: number }
      | undefined;
    if (existing) {
      if (existing.request_hash !== hash) {
        throw conflict("This Idempotency-Key was already used with a different payload", "IDEMPOTENCY_CONFLICT");
      }
      res.status(existing.status_code).json({ ...JSON.parse(existing.response_json), meta: { idempotentReplay: true } });
      return;
    }

    const po = db.prepare("SELECT * FROM purchase_orders WHERE id = ?").get(body.poId) as
      | { id: string; status: string; warehouse_id: string; po_number: string }
      | undefined;
    if (!po) throw notFound("Purchase order");
    if (!["approved", "sent", "partially_received"].includes(po.status)) {
      throw conflict(`Purchase order ${po.po_number} is not open for receiving (${po.status})`);
    }
    const actor = findUserById(req.actor!.id)!;
    if (actor.role === "warehouse_operator" && actor.warehouse_id && actor.warehouse_id !== po.warehouse_id) {
      throw unprocessable("You can only receive goods into your assigned warehouse");
    }

    const binId = body.binId
      ? (db.prepare("SELECT id FROM bins WHERE id = ? AND warehouse_id = ?").get(body.binId, po.warehouse_id) as { id: string } | undefined)?.id
      : (db.prepare("SELECT id FROM bins WHERE warehouse_id = ? ORDER BY code LIMIT 1").get(po.warehouse_id) as { id: string } | undefined)?.id;
    if (!binId) throw notFound("Receiving bin");

    const resolvedLines: Array<{
      poLineId: string;
      itemId: string;
      quantity: number;
      accepted: number;
      rejected: number;
      unitCost: number;
      batchCode: string | null;
      remaining: number;
    }> = [];

    for (const line of body.lines) {
      const poLine = db
        .prepare(
          `SELECT pl.*, i.unit_cost_cents AS item_cost FROM po_lines pl
           JOIN items i ON i.id = pl.item_id WHERE pl.id = ? AND pl.po_id = ?`
        )
        .get(line.poLineId, po.id) as
        | {
            id: string;
            item_id: string;
            quantity: number;
            received_quantity: number;
            unit_price_cents: number;
          }
        | undefined;
      if (!poLine) throw unprocessable(`Purchase line ${line.poLineId} does not belong to this order`);
      if (line.quantity > roundQty(poLine.quantity - poLine.received_quantity) + 0.0001) {
        throw unprocessable(
          `Receipt quantity for line ${line.poLineId} exceeds the outstanding balance of ${roundQty(
            poLine.quantity - poLine.received_quantity
          )}`
        );
      }
      const accepted = line.acceptedQuantity ?? line.quantity;
      const rejected = line.rejectedQuantity ?? 0;
      if (accepted + rejected > line.quantity + 0.0001) {
        throw unprocessable("Accepted plus rejected quantity cannot exceed received quantity");
      }
      resolvedLines.push({
        poLineId: poLine.id,
        itemId: poLine.item_id,
        quantity: line.quantity,
        accepted,
        rejected,
        unitCost: poLine.unit_price_cents,
        batchCode: line.batchCode ?? null,
        remaining: roundQty(poLine.quantity - poLine.received_quantity - line.quantity)
      });
    }

    const receiptId = newId();
    const receiptNumber = generateNumber("GRN");
    const responseBody = {
      data: { id: receiptId, receiptNumber, poNumber: po.po_number, status: "posted", lineCount: resolvedLines.length }
    };

    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `INSERT INTO goods_receipts (id,receipt_number,po_id,warehouse_id,bin_id,status,received_by,idempotency_key,notes)
         VALUES (?,?,?,?,?, 'posted', ?,?,?)`
      ).run(receiptId, receiptNumber, po.id, po.warehouse_id, binId, actor.id, key, body.notes ?? null);

      for (const line of resolvedLines) {
        db.prepare(
          `INSERT INTO receipt_lines (id,receipt_id,po_line_id,item_id,quantity,accepted_quantity,rejected_quantity,unit_cost_cents,batch_code)
           VALUES (?,?,?,?,?,?,?,?,?)`
        ).run(newId(), receiptId, line.poLineId, line.itemId, line.quantity, line.accepted, line.rejected, line.unitCost, line.batchCode);
        db.prepare("UPDATE po_lines SET received_quantity = received_quantity + ? WHERE id = ?").run(
          line.quantity,
          line.poLineId
        );
        if (line.accepted > 0) {
          postLedger(db, {
            itemId: line.itemId,
            warehouseId: po.warehouse_id,
            binId,
            movementType: "receipt",
            quantity: line.accepted,
            unitCostCents: line.unitCost,
            referenceType: "goods_receipt",
            referenceId: receiptId,
            note: `${receiptNumber} · ${po.po_number}`,
            actorId: actor.id
          });
        }
      }

      const remaining = db
        .prepare("SELECT SUM(quantity - received_quantity) AS remaining FROM po_lines WHERE po_id = ?")
        .get(po.id) as { remaining: number | null };
      const newStatus = Number(remaining.remaining ?? 0) <= 0.0001 ? "received" : "partially_received";
      db.prepare("UPDATE purchase_orders SET status = ? WHERE id = ?").run(newStatus, po.id);
      db.prepare(
        "INSERT INTO idempotency_keys (id,route,idem_key,request_hash,status_code,response_json) VALUES (?,?,?,?,?,?)"
      ).run(newId(), "POST /goods-receipts", key, hash, 201, JSON.stringify(responseBody));
      db.exec("COMMIT");

      auditAs(req, "goods_receipt.posted", "goods_receipt", receiptId, undefined, {
        receiptNumber,
        poNumber: po.po_number,
        newStatus
      });
      ok(res, responseBody.data, 201);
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
