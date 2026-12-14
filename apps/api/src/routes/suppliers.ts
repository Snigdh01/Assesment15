import { Router } from "express";
import { z } from "zod";
import { findUserById, getDb } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors.js";
import { asyncHandler, ok, pageMeta, parsePagination, validate } from "../lib/http.js";
import { generateNumber, newId } from "../lib/ids.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

function supplierScope(req: RequestWithContext) {
  if (req.actor!.role === "supplier") {
    const user = findUserById(req.actor!.id);
    if (!user?.supplier_id) throw forbidden("Supplier account is not linked to a supplier");
    return user.supplier_id;
  }
  return null;
}

const supplierSchema = z.object({
  code: z.string().min(2).max(30).optional(),
  name: z.string().min(2).max(160),
  category: z.string().min(2).max(80),
  email: z.string().email(),
  phone: z.string().max(30).optional(),
  address: z.string().max(250).optional(),
  city: z.string().max(80).optional(),
  country: z.string().max(80).optional(),
  paymentTerms: z.enum(["NET15", "NET30", "NET45", "NET60", "ADVANCE"]).optional(),
  leadTimeDays: z.number().int().min(0).max(365).optional(),
  rating: z.number().min(0).max(5).optional(),
  status: z.enum(["active", "on_hold", "inactive"]).optional()
});

router.get(
  "/",
  asyncHandler(async (req: RequestWithContext, res) => {
    const scoped = supplierScope(req);
    if (req.actor!.role === "supplier") {
      const supplier = dbGetSupplier(scoped!);
      ok(res, [supplier]);
      return;
    }
    const { page, pageSize, offset } = parsePagination(req.query as Record<string, unknown>);
    const search = String(req.query.search ?? "").trim();
    const status = String(req.query.status ?? "");
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (search) {
      where.push("(s.name LIKE ? OR s.code LIKE ? OR s.category LIKE ?)");
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (status) {
      where.push("s.status = ?");
      params.push(status);
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const total = (
      getDb().prepare(`SELECT COUNT(*) AS c FROM suppliers s ${whereSql}`).get(...params) as { c: number }
    ).c;
    const rows = getDb()
      .prepare(
        `SELECT s.*,
           (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = s.id) AS po_count,
           (SELECT COALESCE(SUM(po.total_cents),0) FROM purchase_orders po
             WHERE po.supplier_id = s.id AND po.status NOT IN ('draft','cancelled')) AS spend_cents,
           (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = s.id
             AND po.status IN ('sent','approved','partially_received')) AS open_pos
         FROM suppliers s ${whereSql}
         ORDER BY s.name LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset)
      .map(mapSupplier);
    ok(res, rows, 200, pageMeta(total, page, pageSize));
  })
);

function dbGetSupplier(id: string) {
  const row = getDb()
    .prepare(
      `SELECT s.*,
         (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = s.id) AS po_count,
         (SELECT COALESCE(SUM(po.total_cents),0) FROM purchase_orders po
           WHERE po.supplier_id = s.id AND po.status NOT IN ('draft','cancelled')) AS spend_cents,
         (SELECT COUNT(*) FROM purchase_orders po WHERE po.supplier_id = s.id
           AND po.status IN ('sent','approved','partially_received')) AS open_pos
       FROM suppliers s WHERE s.id = ?`
    )
    .get(id);
  if (!row) throw notFound("Supplier");
  return mapSupplier(row);
}

function mapSupplier(row: unknown) {
  const s = row as Record<string, unknown>;
  return {
    id: s.id,
    code: s.code,
    name: s.name,
    category: s.category,
    email: s.email,
    phone: s.phone,
    address: s.address,
    city: s.city,
    country: s.country,
    paymentTerms: s.payment_terms,
    leadTimeDays: s.lead_time_days,
    rating: s.rating,
    onTimeRate: s.on_time_rate,
    status: s.status,
    poCount: Number(s.po_count ?? 0),
    spendCents: Number(s.spend_cents ?? 0),
    openPos: Number(s.open_pos ?? 0),
    createdAt: s.created_at
  };
}

router.get(
  "/:id",
  asyncHandler(async (req: RequestWithContext, res) => {
    const scoped = supplierScope(req);
    if (scoped && scoped !== req.params.id) throw forbidden("Suppliers can only view their own record");
    const supplier = dbGetSupplier(req.params.id);
    const items = getDb()
      .prepare(
        `SELECT si.*, i.sku, i.name, i.uom, i.unit_cost_cents
         FROM supplier_items si JOIN items i ON i.id = si.item_id
         WHERE si.supplier_id = ? ORDER BY i.name`
      )
      .all(req.params.id);
    ok(res, { ...supplier, items });
  })
);

router.post(
  "/",
  authorize("procurement_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(supplierSchema, req.body);
    const id = newId();
    const code = body.code ?? generateNumber("SUP");
    if (getDb().prepare("SELECT id FROM suppliers WHERE lower(code) = lower(?)").get(code)) {
      throw conflict("Supplier code already exists");
    }
    if (getDb().prepare("SELECT id FROM suppliers WHERE lower(email) = lower(?)").get(body.email)) {
      throw conflict("Supplier email already exists");
    }
    getDb()
      .prepare(
        `INSERT INTO suppliers (id,code,name,category,email,phone,address,city,country,payment_terms,lead_time_days,rating,status)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
      )
      .run(
        id,
        code,
        body.name,
        body.category,
        body.email,
        body.phone ?? null,
        body.address ?? null,
        body.city ?? null,
        body.country ?? "India",
        body.paymentTerms ?? "NET30",
        body.leadTimeDays ?? 14,
        body.rating ?? 4,
        body.status ?? "active"
      );
    auditAs(req, "supplier.created", "supplier", id, undefined, body);
    ok(res, dbGetSupplier(id), 201);
  })
);

router.patch(
  "/:id",
  authorize("procurement_officer", "finance_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const before = dbGetSupplier(req.params.id);
    const body = validate(supplierSchema.partial(), req.body);
    if (!Object.keys(body).length) throw badRequest("No fields to update");
    const fields: string[] = [];
    const values: Array<string | number | null> = [];
    const map: Record<string, string> = {
      name: "name",
      category: "category",
      email: "email",
      phone: "phone",
      address: "address",
      city: "city",
      country: "country",
      paymentTerms: "payment_terms",
      leadTimeDays: "lead_time_days",
      rating: "rating",
      status: "status"
    };
    for (const [key, column] of Object.entries(map)) {
      const value = (body as Record<string, unknown>)[key];
      if (value !== undefined) {
        fields.push(`${column} = ?`);
        values.push(value as string | number);
      }
    }
    values.push(req.params.id);
    getDb().prepare(`UPDATE suppliers SET ${fields.join(", ")} WHERE id = ?`).run(...values);
    auditAs(req, "supplier.updated", "supplier", req.params.id, before, body);
    ok(res, dbGetSupplier(req.params.id));
  })
);

export default router;
