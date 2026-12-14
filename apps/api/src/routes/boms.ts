import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { conflict, notFound, unprocessable } from "../lib/errors.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { generateNumber, newId, roundQty } from "../lib/ids.js";
import { availableQty } from "../services/inventory.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

const bomLineSchema = z.object({
  componentItemId: z.string().min(1),
  quantityPer: z.number().positive().max(1_000_000),
  scrapPercent: z.number().min(0).max(100).default(0),
  unitId: z.string().min(1)
});

const bomSchema = z.object({
  itemId: z.string().min(1),
  name: z.string().min(2).max(160),
  bomNumber: z.string().min(2).max(40).optional(),
  yieldQuantity: z.number().positive().max(1_000_000).default(1),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  lines: z.array(bomLineSchema).min(1).max(200)
});

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT b.*, i.name AS item_name, i.sku,
           (SELECT COUNT(*) FROM bom_versions bv WHERE bv.bom_id = b.id) AS version_count,
           (SELECT COUNT(*) FROM bom_lines bl
              JOIN bom_versions bv ON bv.id = bl.bom_version_id
              WHERE bv.bom_id = b.id AND bv.status = 'active') AS component_count
         FROM bom_headers b JOIN items i ON i.id = b.item_id
         ORDER BY b.created_at DESC`
      )
      .all()
      .map((raw) => {
        const b = raw as Record<string, unknown>;
        return {
          id: b.id,
          bomNumber: b.bom_number,
          itemId: b.item_id,
          itemName: b.item_name,
          sku: b.sku,
          name: b.name,
          status: b.status,
          currentVersion: b.current_version,
          versionCount: Number(b.version_count),
          componentCount: Number(b.component_count),
          createdAt: b.created_at
        };
      });
    ok(res, rows);
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const header = getDb()
      .prepare(
        `SELECT b.*, i.name AS item_name, i.sku, i.uom
         FROM bom_headers b JOIN items i ON i.id = b.item_id WHERE b.id = ?`
      )
      .get(req.params.id);
    if (!header) throw notFound("BOM");
    const versions = getDb()
      .prepare("SELECT * FROM bom_versions WHERE bom_id = ? ORDER BY version DESC")
      .all(req.params.id)
      .map((raw) => {
        const v = raw as Record<string, unknown>;
        const lines = getDb()
          .prepare(
            `SELECT bl.*, i.sku, i.name AS item_name, i.uom, i.unit_cost_cents,
               ROUND(bl.quantity_per * (1 + bl.scrap_percent / 100), 4) AS effective_quantity,
               ROUND(bl.quantity_per * (1 + bl.scrap_percent / 100) * i.unit_cost_cents, 2) AS line_cost_cents
             FROM bom_lines bl JOIN items i ON i.id = bl.component_item_id
             WHERE bl.bom_version_id = ? ORDER BY i.sku`
          )
          .all(String(v.id))
          .map((lraw) => {
            const l = lraw as Record<string, unknown>;
            return {
              id: l.id,
              componentItemId: l.component_item_id,
              sku: l.sku,
              itemName: l.item_name,
              uom: l.uom,
              quantityPer: l.quantity_per,
              scrapPercent: l.scrap_percent,
              effectiveQuantity: l.effective_quantity,
              unitCostCents: l.unit_cost_cents,
              lineCostCents: l.line_cost_cents,
              unitId: l.unit_id
            };
          });
        const totalCost = lines.reduce((sum, line) => sum + Number(line.lineCostCents ?? 0), 0);
        return {
          id: v.id,
          version: v.version,
          status: v.status,
          yieldQuantity: v.yield_quantity,
          effectiveFrom: v.effective_from,
          createdAt: v.created_at,
          lines,
          totalCostCents: Math.round(totalCost)
        };
      });
    ok(res, { ...header, versions });
  })
);

router.post(
  "/",
  authorize("production_planner", "admin", "procurement_officer"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(bomSchema, req.body);
    const item = getDb().prepare("SELECT id, type FROM items WHERE id = ?").get(body.itemId) as
      | { id: string; type: string }
      | undefined;
    if (!item) throw notFound("Finished item");
    if (item.type !== "finished") throw unprocessable("A BOM must target a finished item");

    for (const line of body.lines) {
      if (line.componentItemId === body.itemId) throw unprocessable("A BOM cannot contain its own output item");
      const component = getDb().prepare("SELECT id FROM items WHERE id = ?").get(line.componentItemId);
      if (!component) throw unprocessable(`Component ${line.componentItemId} does not exist`);
      if (!getDb().prepare("SELECT id FROM units WHERE id = ?").get(line.unitId)) {
        throw unprocessable(`Unit ${line.unitId} does not exist`);
      }
    }
    const duplicates = new Set<string>();
    for (const line of body.lines) {
      if (duplicates.has(line.componentItemId)) throw unprocessable("A component can only appear once per BOM version");
      duplicates.add(line.componentItemId);
    }

    const id = newId();
    const versionId = newId();
    const bomNumber = body.bomNumber ?? generateNumber("BOM");
    const db = getDb();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        "INSERT INTO bom_headers (id,bom_number,item_id,name,status,current_version,created_by) VALUES (?,?,?,?,?,'1',?)"
      ).run(id, bomNumber, body.itemId, body.name, "active", req.actor!.id);
      db.prepare(
        "INSERT INTO bom_versions (id,bom_id,version,status,yield_quantity,effective_from) VALUES (?,?,1,'active',?,?)"
      ).run(versionId, id, Number(body.yieldQuantity ?? 1), body.effectiveFrom ?? new Date().toISOString().slice(0, 10));
      for (const line of body.lines) {
        db.prepare(
          "INSERT INTO bom_lines (id,bom_version_id,component_item_id,quantity_per,scrap_percent,unit_id) VALUES (?,?,?,?,?,?)"
        ).run(newId(), versionId, line.componentItemId, line.quantityPer, Number(line.scrapPercent ?? 0), line.unitId);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    auditAs(req, "bom.created", "bom", id, undefined, { bomNumber, lines: body.lines.length });
    ok(res, { id, versionId, bomNumber, status: "active" }, 201);
  })
);

router.post(
  "/:id/versions",
  authorize("production_planner", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const header = getDb().prepare("SELECT * FROM bom_headers WHERE id = ?").get(req.params.id) as
      | { id: string; current_version: number; bom_number: string }
      | undefined;
    if (!header) throw notFound("BOM");
    const body = validate(
      z.object({
        yieldQuantity: z.number().positive().max(1_000_000).default(1),
        effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        lines: z.array(bomLineSchema).min(1).max(200)
      }),
      req.body
    );
    const version = Number(header.current_version) + 1;
    const versionId = newId();
    const db = getDb();
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("UPDATE bom_versions SET status = 'archived' WHERE bom_id = ?").run(header.id);
      db.prepare(
        "INSERT INTO bom_versions (id,bom_id,version,status,yield_quantity,effective_from) VALUES (?,?,?, 'active', ?,?)"
      ).run(versionId, header.id, version, Number(body.yieldQuantity ?? 1), body.effectiveFrom ?? new Date().toISOString().slice(0, 10));
      for (const line of body.lines) {
        db.prepare(
          "INSERT INTO bom_lines (id,bom_version_id,component_item_id,quantity_per,scrap_percent,unit_id) VALUES (?,?,?,?,?,?)"
        ).run(newId(), versionId, line.componentItemId, line.quantityPer, Number(line.scrapPercent ?? 0), line.unitId);
      }
      db.prepare("UPDATE bom_headers SET current_version = ? WHERE id = ?").run(version, header.id);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
    auditAs(req, "bom.version_created", "bom", header.id, undefined, { version });
    ok(res, { id: header.id, versionId, version }, 201);
  })
);

router.get(
  "/:id/availability",
  asyncHandler(async (req, res) => {
    const quantity = Math.max(0.001, Number(req.query.quantity ?? 1) || 1);
    const version = getDb()
      .prepare(
        `SELECT bv.* FROM bom_versions bv WHERE bv.bom_id = ? AND bv.status = 'active' ORDER BY bv.version DESC LIMIT 1`
      )
      .get(req.params.id) as { id: string; yield_quantity: number } | undefined;
    if (!version) throw notFound("Active BOM version");
    const lines = getDb()
      .prepare(
        `SELECT bl.*, i.sku, i.name AS item_name, i.uom, i.unit_cost_cents
         FROM bom_lines bl JOIN items i ON i.id = bl.component_item_id
         WHERE bl.bom_version_id = ?`
      )
      .all(version.id) as Array<{
        component_item_id: string;
        quantity_per: number;
        scrap_percent: number;
        sku: string;
        item_name: string;
        uom: string;
        unit_cost_cents: number;
      }>;
    const components = lines.map((line) => {
      const required = roundQty((quantity * line.quantity_per * (1 + line.scrap_percent / 100)) / version.yield_quantity);
      const available = availableQty(getDb(), line.component_item_id, "wh_rm_pune");
      return {
        itemId: line.component_item_id,
        sku: line.sku,
        itemName: line.item_name,
        uom: line.uom,
        required,
        available,
        shortfall: Math.max(0, roundQty(required - available)),
        unitCostCents: line.unit_cost_cents,
        lineCostCents: Math.round(required * line.unit_cost_cents)
      };
    });
    ok(res, {
      quantity,
      available: components.every((c) => c.shortfall === 0),
      totalMaterialCostCents: components.reduce((sum, c) => sum + c.lineCostCents, 0),
      components
    });
  })
);

export default router;
