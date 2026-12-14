import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { findUserById, getDb } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { badRequest, conflict, forbidden, notFound, unprocessable } from "../lib/errors.js";
import { asyncHandler, ok, pageMeta, parsePagination, validate } from "../lib/http.js";
import { generateNumber, newId, roundQty } from "../lib/ids.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

const lineSchema = z.object({
  itemId: z.string().min(1),
  quantity: z.number().positive().max(1_000_000),
  unitPriceCents: z.number().int().positive().max(1_000_000_000),
  taxRate: z.number().min(0).max(0.5).default(0.18)
});

const createSchema = z.object({
  supplierId: z.string().min(1),
  warehouseId: z.string().min(1),
  expectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().max(500).optional(),
  lines: z.array(lineSchema).min(1).max(200),
  submit: z.boolean().optional()
});

export function poScope(req: RequestWithContext) {
  if (req.actor!.role === "supplier") {
    const user = findUserById(req.actor!.id);
    return { supplierId: user?.supplier_id ?? "__none__" };
  }
  if (req.actor!.role === "warehouse_operator") {
    const user = findUserById(req.actor!.id);
    return { warehouseId: user?.warehouse_id ?? "__none__" };
  }
  return {};
}

function mapPo(row: unknown) {
  const r = row as Record<string, unknown>;
  return {
    id: r.id,
    poNumber: r.po_number,
    supplierId: r.supplier_id,
    supplierName: r.supplier_name,
    warehouseId: r.warehouse_id,
    warehouseCode: r.warehouse_code,
    status: r.status,
    currency: r.currency,
    subtotalCents: Number(r.subtotal_cents),
    taxCents: Number(r.tax_cents),
    totalCents: Number(r.total_cents),
    expectedDate: r.expected_date,
    approvedBy: r.approved_by,
    approvedAt: r.approved_at,
    notes: r.notes,
    lineCount: Number(r.line_count ?? 0),
    receivedPct: Number(r.received_pct ?? 0),
    createdAt: r.created_at
  };
}

router.get(
  "/",
  asyncHandler(async (req: RequestWithContext, res) => {
    const scope = poScope(req);
    const { page, pageSize, offset } = parsePagination(req.query as Record<string, unknown>);
    const status = String(req.query.status ?? "");
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (scope.supplierId) {
      where.push("po.supplier_id = ?");
      params.push(scope.supplierId);
    }
    if (scope.warehouseId) {
      where.push("po.warehouse_id = ?");
      params.push(scope.warehouseId);
    }
    if (status) {
      where.push("po.status = ?");
      params.push(status);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = (
      getDb().prepare(`SELECT COUNT(*) AS c FROM purchase_orders po ${whereSql}`).get(...params) as { c: number }
    ).c;
    const rows = getDb()
      .prepare(
        `SELECT po.*, s.name AS supplier_name, w.code AS warehouse_code,
           (SELECT COUNT(*) FROM po_lines pl WHERE pl.po_id = po.id) AS line_count,
           (SELECT CASE WHEN SUM(pl.quantity) = 0 THEN 0
                        ELSE ROUND(SUM(pl.received_quantity) * 100.0 / SUM(pl.quantity),1) END
             FROM po_lines pl WHERE pl.po_id = po.id) AS received_pct
         FROM purchase_orders po
         JOIN suppliers s ON s.id = po.supplier_id
         JOIN warehouses w ON w.id = po.warehouse_id
         ${whereSql}
         ORDER BY po.created_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset)
      .map(mapPo);
    ok(res, rows, 200, pageMeta(total, page, pageSize));
  })
);

router.get(
  "/:id",
  asyncHandler(async (req: RequestWithContext, res) => {
    const scope = poScope(req);
    const row = getDb()
      .prepare(
        `SELECT po.*, s.name AS supplier_name, s.email AS supplier_email, s.code AS supplier_code,
                w.code AS warehouse_code, w.name AS warehouse_name,
                u.full_name AS approver_name
         FROM purchase_orders po
         JOIN suppliers s ON s.id = po.supplier_id
         JOIN warehouses w ON w.id = po.warehouse_id
         LEFT JOIN users u ON u.id = po.approved_by
         WHERE po.id = ?`
      )
      .get(req.params.id);
    if (!row) throw notFound("Purchase order");
    const po = mapPo(row);
    if (scope.supplierId && po.supplierId !== scope.supplierId) throw forbidden();
    if (scope.warehouseId && po.warehouseId !== scope.warehouseId) throw forbidden();
    const lines = getDb()
      .prepare(
        `SELECT pl.*, i.sku, i.name AS item_name, i.uom
         FROM po_lines pl JOIN items i ON i.id = pl.item_id
         WHERE pl.po_id = ? ORDER BY i.name`
      )
      .all(req.params.id)
      .map((raw) => {
        const l = raw as Record<string, unknown>;
        return {
          id: l.id,
          itemId: l.item_id,
          sku: l.sku,
          itemName: l.item_name,
          uom: l.uom,
          quantity: Number(l.quantity),
          receivedQuantity: Number(l.received_quantity),
          unitPriceCents: Number(l.unit_price_cents),
          taxRate: Number(l.tax_rate),
          lineTotalCents: Number(l.line_total_cents)
        };
      });
    const receipts = getDb()
      .prepare("SELECT id, receipt_number, status, created_at FROM goods_receipts WHERE po_id = ? ORDER BY created_at DESC")
      .all(req.params.id);
    ok(res, { ...po, supplierEmail: (row as Record<string, unknown>).supplier_email, lines, receipts });
  })
);

router.post(
  "/",
  authorize("procurement_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(createSchema, req.body);
    if (!getDb().prepare("SELECT id FROM suppliers WHERE id = ?").get(body.supplierId)) throw notFound("Supplier");
    if (!getDb().prepare("SELECT id FROM warehouses WHERE id = ?").get(body.warehouseId)) throw notFound("Warehouse");

    for (const line of body.lines) {
      const item = getDb().prepare("SELECT id, status FROM items WHERE id = ?").get(line.itemId) as
        | { id: string; status: string }
        | undefined;
      if (!item || item.status !== "active") throw unprocessable(`Item ${line.itemId} is unavailable`);
    }

    const id = newId();
    const poNumber = generateNumber("PO");
    let subtotal = 0;
    let tax = 0;
    const computed = body.lines.map((line) => {
      const lineTotal = Math.round(line.quantity * line.unitPriceCents);
      const taxRate = Number(line.taxRate ?? 0.18);
      subtotal += lineTotal;
      tax += Math.round(lineTotal * taxRate);
      return { ...line, taxRate, lineTotal };
    });
    const status = body.submit ? "pending_approval" : "draft";
    const db = getDb();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        `INSERT INTO purchase_orders
         (id,po_number,supplier_id,warehouse_id,status,subtotal_cents,tax_cents,total_cents,expected_date,notes,created_by)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        id, poNumber, body.supplierId, body.warehouseId, status, subtotal, tax, subtotal + tax,
        body.expectedDate ?? null, body.notes ?? null, req.actor!.id
      );
      for (const line of computed) {
        db.prepare(
          `INSERT INTO po_lines (id,po_id,item_id,quantity,unit_price_cents,tax_rate,line_total_cents)
           VALUES (?,?,?,?,?,?,?)`
        ).run(newId(), id, line.itemId, roundQty(line.quantity), line.unitPriceCents, line.taxRate, line.lineTotal);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    auditAs(req, "purchase_order.created", "purchase_order", id, undefined, {
      poNumber,
      totalCents: subtotal + tax,
      status
    });
    ok(res, { id, poNumber, status, subtotalCents: subtotal, taxCents: tax, totalCents: subtotal + tax }, 201);
  })
);

router.post(
  "/:id/submit",
  authorize("procurement_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const po = getDb().prepare("SELECT * FROM purchase_orders WHERE id = ?").get(req.params.id) as
      | { id: string; status: string }
      | undefined;
    if (!po) throw notFound("Purchase order");
    if (po.status !== "draft") throw conflict("Only draft purchase orders can be submitted");
    getDb().prepare("UPDATE purchase_orders SET status = 'pending_approval' WHERE id = ?").run(po.id);
    auditAs(req, "purchase_order.submitted", "purchase_order", po.id, { status: "draft" }, { status: "pending_approval" });
    ok(res, { status: "pending_approval" });
  })
);

router.post(
  "/:id/approve",
  authorize("procurement_officer", "finance_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const po = getDb().prepare("SELECT * FROM purchase_orders WHERE id = ?").get(req.params.id) as
      | { id: string; status: string; total_cents: number; po_number: string }
      | undefined;
    if (!po) throw notFound("Purchase order");
    if (!["draft", "pending_approval"].includes(po.status)) throw conflict("Purchase order is not awaiting approval");

    const actor = findUserById(req.actor!.id)!;
    if (po.total_cents > config.approvalThresholdCents && !["finance_officer", "admin"].includes(actor.role)) {
      throw forbidden("This purchase order exceeds your role's approval authority; finance approval is required");
    }
    if (po.total_cents > actor.approval_limit_cents) {
      throw forbidden("This purchase order exceeds your personal approval limit");
    }

    getDb()
      .prepare("UPDATE purchase_orders SET status = 'approved', approved_by = ?, approved_at = ?, version = version + 1 WHERE id = ? AND status = ?")
      .run(actor.id, new Date().toISOString(), po.id, po.status);
    auditAs(req, "purchase_order.approved", "purchase_order", po.id, { status: po.status }, {
      status: "approved",
      totalCents: po.total_cents
    });
    ok(res, { status: "approved", approvedBy: actor.full_name });
  })
);

router.post(
  "/:id/send",
  authorize("procurement_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const po = getDb().prepare("SELECT * FROM purchase_orders WHERE id = ?").get(req.params.id) as
      | { id: string; status: string; po_number: string; supplier_id: string }
      | undefined;
    if (!po) throw notFound("Purchase order");
    if (po.status !== "approved") throw conflict("Only approved purchase orders can be sent to a supplier");
    getDb().prepare("UPDATE purchase_orders SET status = 'sent' WHERE id = ?").run(po.id);
    const supplier = getDb().prepare("SELECT email FROM suppliers WHERE id = ?").get(po.supplier_id) as { email: string };
    getDb()
      .prepare("INSERT INTO notifications (id,recipient,channel,subject,body) VALUES (?,?,?,?,?)")
      .run(newId(), supplier.email, "email", `${po.po_number} issued`, `A purchase order ${po.po_number} has been issued to you in SupplySphere.`);
    auditAs(req, "purchase_order.sent", "purchase_order", po.id, { status: "approved" }, { status: "sent" });
    ok(res, { status: "sent" });
  })
);

router.post(
  "/:id/acknowledge",
  authorize("supplier"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const user = findUserById(req.actor!.id)!;
    const po = getDb().prepare("SELECT * FROM purchase_orders WHERE id = ?").get(req.params.id) as
      | { id: string; status: string; supplier_id: string; po_number: string }
      | undefined;
    if (!po) throw notFound("Purchase order");
    if (po.supplier_id !== user.supplier_id) throw forbidden();
    if (po.status !== "sent") throw conflict("Only sent purchase orders can be acknowledged");
    getDb()
      .prepare("INSERT INTO integration_events (id,provider,external_id,event_type,status,payload) VALUES (?,?,?,?,?,?)")
      .run(newId(), "supplier_portal", `ack-${po.id}-${Date.now()}`, "purchase_order.acknowledged", "processed", JSON.stringify({ po: po.po_number, supplierId: user.supplier_id }));
    auditAs(req, "purchase_order.acknowledged", "purchase_order", po.id);
    ok(res, { acknowledged: true, poNumber: po.po_number });
  })
);

router.post(
  "/:id/cancel",
  authorize("procurement_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const po = getDb().prepare("SELECT * FROM purchase_orders WHERE id = ?").get(req.params.id) as
      | { id: string; status: string }
      | undefined;
    if (!po) throw notFound("Purchase order");
    if (["received", "partially_received", "cancelled"].includes(po.status)) {
      throw conflict("This purchase order can no longer be cancelled");
    }
    getDb().prepare("UPDATE purchase_orders SET status = 'cancelled' WHERE id = ?").run(po.id);
    auditAs(req, "purchase_order.cancelled", "purchase_order", po.id, { status: po.status }, { status: "cancelled" });
    ok(res, { status: "cancelled" });
  })
);

export default router;
