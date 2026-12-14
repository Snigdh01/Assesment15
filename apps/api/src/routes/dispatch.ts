import { Router } from "express";
import { z } from "zod";
import { findUserById, getDb, withTransaction } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { conflict, notFound, unprocessable } from "../lib/errors.js";
import { asyncHandler, ok, pageMeta, parsePagination, validate } from "../lib/http.js";
import { generateNumber, newId, requestHash, roundQty } from "../lib/ids.js";
import { postLedger } from "../services/inventory.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

const createSchema = z.object({
  warehouseId: z.string().min(1),
  customerName: z.string().min(2).max(160),
  destination: z.string().min(2).max(200),
  carrier: z.string().max(80).optional(),
  lines: z
    .array(
      z.object({
        itemId: z.string().min(1),
        batchId: z.string().min(1),
        quantity: z.number().positive().max(1_000_000),
        unitPriceCents: z.number().int().min(0).max(1_000_000_000).default(0)
      })
    )
    .min(1)
    .max(200)
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req.query as Record<string, unknown>);
    const status = String(req.query.status ?? "");
    const where = status ? "WHERE d.status = ?" : "";
    const params = status ? [status] : [];
    const total = (
      getDb().prepare(`SELECT COUNT(*) AS c FROM dispatch_orders d ${where}`).get(...params) as { c: number }
    ).c;
    const rows = getDb()
      .prepare(
        `SELECT d.*, w.code AS warehouse_code,
           (SELECT COUNT(*) FROM dispatch_lines dl WHERE dl.dispatch_id = d.id) AS line_count,
           (SELECT COALESCE(SUM(dl.quantity),0) FROM dispatch_lines dl WHERE dl.dispatch_id = d.id) AS total_quantity,
           (SELECT COALESCE(SUM(dl.quantity * dl.unit_price_cents),0) FROM dispatch_lines dl WHERE dl.dispatch_id = d.id) AS value_cents
         FROM dispatch_orders d JOIN warehouses w ON w.id = d.warehouse_id
         ${where} ORDER BY d.created_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset)
      .map((raw) => {
        const d = raw as Record<string, unknown>;
        return {
          id: d.id,
          dispatchNumber: d.dispatch_number,
          warehouseCode: d.warehouse_code,
          customerName: d.customer_name,
          destination: d.destination,
          status: d.status,
          carrier: d.carrier,
          trackingNumber: d.tracking_number,
          lineCount: Number(d.line_count),
          totalQuantity: Number(d.total_quantity),
          valueCents: Number(d.value_cents),
          createdAt: d.created_at,
          dispatchedAt: d.dispatched_at
        };
      });
    ok(res, rows, 200, pageMeta(total, page, pageSize));
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const dispatch = getDb()
      .prepare(
        `SELECT d.*, w.code AS warehouse_code, u.full_name AS creator_name
         FROM dispatch_orders d JOIN warehouses w ON w.id = d.warehouse_id
         LEFT JOIN users u ON u.id = d.created_by WHERE d.id = ?`
      )
      .get(req.params.id);
    if (!dispatch) throw notFound("Dispatch order");
    const lines = getDb()
      .prepare(
        `SELECT dl.*, i.sku, i.name AS item_name, b.batch_number, b.status AS batch_status
         FROM dispatch_lines dl
         JOIN items i ON i.id = dl.item_id
         JOIN production_batches b ON b.id = dl.batch_id
         WHERE dl.dispatch_id = ?`
      )
      .all(req.params.id);
    ok(res, { ...dispatch, lines });
  })
);

router.post(
  "/",
  authorize("warehouse_operator", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(createSchema, req.body);
    const warehouse = getDb().prepare("SELECT id FROM warehouses WHERE id = ?").get(body.warehouseId);
    if (!warehouse) throw notFound("Warehouse");
    const actor = findUserById(req.actor!.id)!;
    if (actor.role === "warehouse_operator" && actor.warehouse_id && actor.warehouse_id !== body.warehouseId) {
      throw unprocessable("You can only dispatch from your assigned warehouse");
    }

    for (const line of body.lines) {
      const batch = getDb()
        .prepare(
          `SELECT b.*, COALESCE((SELECT SUM(dl.quantity) FROM dispatch_lines dl WHERE dl.batch_id = b.id),0) AS allocated
           FROM production_batches b WHERE b.id = ?`
        )
        .get(line.batchId) as
        | { id: string; item_id: string; status: string; quantity: number; allocated: number; batch_number: string }
        | undefined;
      if (!batch) throw unprocessable(`Batch ${line.batchId} does not exist`);
      if (batch.item_id !== line.itemId) throw unprocessable("Batch does not match the dispatched item");
      if (batch.status !== "released") throw unprocessable(`Batch ${batch.batch_number} is not quality-released`);
      if (line.quantity > roundQty(batch.quantity - batch.allocated) + 0.0001) {
        throw unprocessable(`Quantity exceeds available batch balance for ${batch.batch_number}`);
      }
    }

    const id = newId();
    const dispatchNumber = generateNumber("DSP");
    const db = getDb();
    withTransaction(db, () => {
      db.prepare(
        `INSERT INTO dispatch_orders (id,dispatch_number,warehouse_id,customer_name,destination,status,carrier,created_by)
         VALUES (?,?,?,?,?, 'ready', ?, ?)`
      ).run(id, dispatchNumber, body.warehouseId, body.customerName, body.destination, body.carrier ?? null, actor.id);
      for (const line of body.lines) {
        db.prepare(
          "INSERT INTO dispatch_lines (id,dispatch_id,item_id,batch_id,quantity,unit_price_cents) VALUES (?,?,?,?,?,?)"
        ).run(newId(), id, line.itemId, line.batchId, line.quantity, Number(line.unitPriceCents ?? 0));
      }
      auditAs(req, "dispatch.created", "dispatch_order", id, undefined, {
        dispatchNumber,
        lines: body.lines.length
      });
    });
    ok(res, { id, dispatchNumber, status: "ready" }, 201);
  })
);

router.post(
  "/:id/dispatch",
  authorize("warehouse_operator", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        carrier: z.string().min(2).max(80).optional(),
        trackingNumber: z.string().min(3).max(80).optional()
      }),
      req.body
    );
    const key = req.header("idempotency-key");
    if (!key || key.length < 8 || key.length > 100) {
      throw unprocessable("An Idempotency-Key header is required to dispatch");
    }
    const hash = requestHash(body);
    const db = getDb();
    const existing = db
      .prepare("SELECT * FROM idempotency_keys WHERE route = ? AND idem_key = ?")
      .get(`POST /dispatch/${req.params.id}`, key) as
      | { request_hash: string; response_json: string; status_code: number }
      | undefined;
    if (existing) {
      if (existing.request_hash !== hash) throw conflict("Idempotency key reused with a different payload", "IDEMPOTENCY_CONFLICT");
      res.status(existing.status_code).json({ ...JSON.parse(existing.response_json), meta: { idempotentReplay: true } });
      return;
    }
    const dispatch = db.prepare("SELECT * FROM dispatch_orders WHERE id = ?").get(req.params.id) as
      | { id: string; status: string; dispatch_number: string; warehouse_id: string }
      | undefined;
    if (!dispatch) throw notFound("Dispatch order");
    if (dispatch.status !== "ready") throw conflict(`Dispatch is not ready to ship (${dispatch.status})`);

    const lines = db
      .prepare(
        `SELECT dl.*, b.status AS batch_status, b.batch_number FROM dispatch_lines dl
         JOIN production_batches b ON b.id = dl.batch_id WHERE dl.dispatch_id = ?`
      )
      .all(dispatch.id) as Array<{
        id: string;
        item_id: string;
        batch_id: string;
        quantity: number;
        unit_price_cents: number;
        batch_status: string;
        batch_number: string;
      }>;
    for (const line of lines) {
      if (line.batch_status !== "released") throw conflict(`Batch ${line.batch_number} is not quality-released`);
    }

    const responseData = {
      data: {
        id: dispatch.id,
        dispatchNumber: dispatch.dispatch_number,
        status: "dispatched",
        trackingNumber: body.trackingNumber ?? null
      }
    };

    db.exec("BEGIN IMMEDIATE");
    try {
      for (const line of lines) {
        postLedger(db, {
          itemId: line.item_id,
          warehouseId: dispatch.warehouse_id,
          batchId: line.batch_id,
          movementType: "dispatch",
          quantity: -line.quantity,
          unitCostCents: line.unit_price_cents,
          referenceType: "dispatch_order",
          referenceId: dispatch.id,
          note: `Dispatched · ${dispatch.dispatch_number}`,
          actorId: req.actor!.id
        });
        const batch = db
          .prepare(
            `SELECT b.quantity,
               (SELECT COALESCE(SUM(dl2.quantity),0) FROM dispatch_lines dl2 WHERE dl2.batch_id = b.id) AS allocated
             FROM production_batches b WHERE b.id = ?`
          )
          .get(line.batch_id) as { quantity: number; allocated: number };
        if (Number(batch.allocated) + 0.0001 >= Number(batch.quantity)) {
          db.prepare("UPDATE production_batches SET status = 'dispatched' WHERE id = ?").run(line.batch_id);
        }
      }
      db.prepare(
        "UPDATE dispatch_orders SET status = 'dispatched', carrier = COALESCE(?,carrier), tracking_number = ?, dispatched_at = ? WHERE id = ?"
      ).run(body.carrier ?? null, body.trackingNumber ?? generateNumber("TRK"), new Date().toISOString(), dispatch.id);
      db.prepare(
        "INSERT INTO idempotency_keys (id,route,idem_key,request_hash,status_code,response_json) VALUES (?,?,?,?,?,?)"
      ).run(newId(), `POST /dispatch/${dispatch.id}`, key, hash, 200, JSON.stringify(responseData));
      db.exec("COMMIT");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        /* ignore */
      }
      throw err;
    }

    auditAs(req, "dispatch.dispatched", "dispatch_order", dispatch.id, { status: "ready" }, {
      status: "dispatched",
      trackingNumber: body.trackingNumber
    });
    ok(res, responseData.data);
  })
);

router.post(
  "/:id/delivered",
  authorize("warehouse_operator", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const dispatch = getDb().prepare("SELECT * FROM dispatch_orders WHERE id = ?").get(req.params.id) as
      | { id: string; status: string }
      | undefined;
    if (!dispatch) throw notFound("Dispatch order");
    if (dispatch.status !== "dispatched") throw conflict("Only dispatched orders can be marked delivered");
    getDb().prepare("UPDATE dispatch_orders SET status = 'delivered' WHERE id = ?").run(dispatch.id);
    auditAs(req, "dispatch.delivered", "dispatch_order", dispatch.id, { status: "dispatched" }, { status: "delivered" });
    ok(res, { status: "delivered" });
  })
);

export default router;
