import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { badRequest, notFound, unprocessable } from "../lib/errors.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { newId } from "../lib/ids.js";
import { getStockMatrix } from "../services/inventory.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

function csvEscape(value: unknown) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function parseCsv(csv: string): Array<Record<string, string>> {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2) throw badRequest("CSV must include a header and at least one data row");
  if (lines.length > 5000) throw badRequest("CSV import is limited to 5,000 rows");
  const headers = lines[0].split(",").map((h) => h.trim());
  if (headers.length === 0 || headers.some((h) => !h)) throw badRequest("CSV header is invalid");
  return lines.slice(1).map((line, index) => {
    const values = line.split(",").map((v) => v.trim());
    if (values.length !== headers.length) {
      throw badRequest(`CSV row ${index + 2} has ${values.length} fields; expected ${headers.length}`);
    }
    return Object.fromEntries(headers.map((h, i) => [h, values[i]]));
  });
}

router.get(
  "/events",
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const events = db
      .prepare("SELECT * FROM integration_events ORDER BY created_at DESC LIMIT 50")
      .all()
      .map((raw) => {
        const e = raw as Record<string, unknown>;
        return {
          id: e.id,
          provider: e.provider,
          externalId: e.external_id,
          eventType: e.event_type,
          status: e.status,
          attempts: e.attempts,
          lastError: e.last_error,
          payload: e.payload ? JSON.parse(String(e.payload)) : null,
          createdAt: e.created_at
        };
      });
    const notifications = db
      .prepare("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50")
      .all()
      .map((raw) => {
        const n = raw as Record<string, unknown>;
        return {
          id: n.id,
          recipient: n.recipient,
          channel: n.channel,
          subject: n.subject,
          body: n.body,
          status: n.status,
          createdAt: n.created_at
        };
      });
    const scans = db
      .prepare("SELECT * FROM scan_events ORDER BY created_at DESC LIMIT 30")
      .all()
      .map((raw) => {
        const s = raw as Record<string, unknown>;
        return {
          id: s.id,
          code: s.code,
          scanType: s.scan_type,
          referenceId: s.reference_id,
          createdAt: s.created_at
        };
      });
    const counts = db
      .prepare("SELECT status, COUNT(*) AS count FROM integration_events GROUP BY status")
      .all() as Array<{ status: string; count: number }>;
    ok(res, { events, notifications, scans, counts });
  })
);

router.get(
  "/export",
  asyncHandler(async (req: RequestWithContext, res) => {
    const entity = String(req.query.entity ?? "inventory");
    if (entity === "inventory") {
      const rows = getStockMatrix(getDb());
      const header = "sku,itemName,warehouseCode,onHand,reserved,available,uom,valueCents";
      const csv = [
        header,
        ...rows.map((r) =>
          [
            r.sku,
            r.itemName,
            r.warehouseCode,
            r.onHand,
            r.reserved,
            r.available,
            r.uom,
            Math.round(Number(r.onHand) * Number(r.lastCostCents))
          ]
            .map(csvEscape)
            .join(",")
        )
      ].join("\n");
      res.type("text/csv").setHeader("content-disposition", 'attachment; filename="supplysphere-inventory.csv"');
      res.send(csv);
      return;
    }
    if (entity === "suppliers") {
      const rows = getDb().prepare("SELECT code,name,category,email,city,status FROM suppliers ORDER BY code").all();
      const csv = [
        "code,name,category,email,city,status",
        ...rows.map((raw) => {
          const r = raw as Record<string, unknown>;
          return [r.code, r.name, r.category, r.email, r.city, r.status].map(csvEscape).join(",");
        })
      ].join("\n");
      res.type("text/csv").setHeader("content-disposition", 'attachment; filename="supplysphere-suppliers.csv"');
      res.send(csv);
      return;
    }
    throw notFound("Export entity");
  })
);

router.post(
  "/import",
  authorize("procurement_officer", "production_planner", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        entity: z.enum(["suppliers", "items"]),
        csv: z.string().min(10).max(2_000_000)
      }),
      req.body
    );
    const rows = parseCsv(body.csv);
    const db = getDb();
    const inserted: string[] = [];
    db.exec("BEGIN IMMEDIATE");
    try {
      if (body.entity === "suppliers") {
        for (const [index, row] of rows.entries()) {
          if (!row.code || !row.name || !row.category || !row.email) {
            throw badRequest(`Row ${index + 2}: code, name, category and email are required`);
          }
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) throw badRequest(`Row ${index + 2}: email is invalid`);
          if (db.prepare("SELECT id FROM suppliers WHERE lower(code) = lower(?)").get(row.code)) {
            throw unprocessable(`Row ${index + 2}: supplier code ${row.code} already exists`);
          }
          db.prepare(
            `INSERT INTO suppliers (id,code,name,category,email,city,lead_time_days,status)
             VALUES (?,?,?,?,?,?,?,?)`
          ).run(newId(), row.code, row.name, row.category, row.email, row.city ?? null, Number(row.lead_time_days ?? 14), "active");
          inserted.push(row.code);
        }
      } else {
        for (const [index, row] of rows.entries()) {
          if (!row.sku || !row.name || !row.type || !row.uom || row.unit_cost_cents === undefined) {
            throw badRequest(`Row ${index + 2}: sku, name, type, uom and unit_cost_cents are required`);
          }
          if (db.prepare("SELECT id FROM items WHERE sku = ?").get(row.sku)) {
            throw unprocessable(`Row ${index + 2}: SKU ${row.sku} already exists`);
          }
          const unit = db.prepare("SELECT id FROM units WHERE code = ?").get(row.uom) as { id: string } | undefined;
          if (!unit) throw badRequest(`Row ${index + 2}: uom ${row.uom} is not recognised`);
          const cost = Number(row.unit_cost_cents);
          if (!Number.isInteger(cost) || cost < 0) throw badRequest(`Row ${index + 2}: unit_cost_cents must be an integer`);
          db.prepare(
            `INSERT INTO items (id,sku,name,type,uom,unit_id,unit_cost_cents,reorder_point,safety_stock,lead_time_days)
             VALUES (?,?,?,?,?,?,?,?,?,?)`
          ).run(
            newId(), row.sku, row.name, row.type, row.uom, unit.id, cost,
            Number(row.reorder_point ?? 0), Number(row.safety_stock ?? 0), Number(row.lead_time_days ?? 7)
          );
          inserted.push(row.sku);
        }
      }
      db.exec("COMMIT");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {
        /* ignore */
      }
      throw err;
    }
    auditAs(req, `integration.csv_${body.entity}_imported`, "integration", null, undefined, { count: inserted.length });
    ok(res, { entity: body.entity, imported: inserted.length, keys: inserted }, 201);
  })
);

router.post(
  "/scan",
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        code: z.string().min(2).max(100),
        scanType: z.enum(["goods_receipt", "material_issue", "production_output", "dispatch"]).default("goods_receipt")
      }),
      req.body
    );
    const db = getDb();
    let referenceId: string | null = null;
    let resolvedType = "";
    let label = "";
    const item = db.prepare("SELECT id, sku, name FROM items WHERE sku = ?").get(body.code) as
      | { id: string; sku: string; name: string }
      | undefined;
    if (item) {
      referenceId = item.id;
      resolvedType = "item";
      label = item.name;
    } else {
      const batch = db.prepare("SELECT id, batch_number FROM production_batches WHERE batch_number = ?").get(body.code) as
        | { id: string; batch_number: string }
        | undefined;
      if (batch) {
        referenceId = batch.id;
        resolvedType = "batch";
        label = batch.batch_number;
      } else {
        const po = db.prepare("SELECT id, po_number FROM purchase_orders WHERE po_number = ?").get(body.code) as
          | { id: string; po_number: string }
          | undefined;
        if (po) {
          referenceId = po.id;
          resolvedType = "purchase_order";
          label = po.po_number;
        } else {
          const dispatch = db.prepare("SELECT id, dispatch_number FROM dispatch_orders WHERE dispatch_number = ?").get(body.code) as
            | { id: string; dispatch_number: string }
            | undefined;
          if (dispatch) {
            referenceId = dispatch.id;
            resolvedType = "dispatch_order";
            label = dispatch.dispatch_number;
          }
        }
      }
    }
    if (!referenceId) throw notFound("Barcode or QR code");
    const id = newId();
    db.prepare(
      "INSERT INTO scan_events (id,code,scan_type,reference_id,actor_id) VALUES (?,?,?,?,?)"
    ).run(id, body.code, body.scanType ?? "goods_receipt", referenceId, req.actor!.id);
    ok(res, { id, code: body.code, resolvedType, referenceId, label, scanType: body.scanType }, 201);
  })
);

export default router;
