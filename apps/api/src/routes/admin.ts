import { Router } from "express";
import { z } from "zod";
import { findUserById, getDb, publicUser, type DbUser } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { conflict, notFound } from "../lib/errors.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate, authorize("admin"));

router.get(
  "/users",
  asyncHandler(async (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT u.*, w.code AS warehouse_code, s.name AS supplier_name
         FROM users u LEFT JOIN warehouses w ON w.id = u.warehouse_id
         LEFT JOIN suppliers s ON s.id = u.supplier_id
         ORDER BY u.role, u.full_name`
      )
      .all()
      .map((raw) => {
        const u = raw as Record<string, unknown>;
        return {
          ...publicUser(u as unknown as DbUser),
          warehouseCode: u.warehouse_code,
          supplierName: u.supplier_name
        };
      });
    ok(res, rows);
  })
);

router.patch(
  "/users/:id/status",
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(z.object({ status: z.enum(["active", "suspended"]) }), req.body);
    const user = findUserById(req.params.id);
    if (!user) throw notFound("User");
    if (user.id === req.actor!.id && body.status === "suspended") {
      throw conflict("You cannot suspend your own account");
    }
    getDb().prepare("UPDATE users SET status = ? WHERE id = ?").run(body.status, user.id);
    auditAs(req, "user.status_changed", "user", user.id, { status: user.status }, { status: body.status });
    ok(res, publicUser(findUserById(user.id)!));
  })
);

router.get(
  "/integrations",
  asyncHandler(async (_req, res) => {
    const events = getDb()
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
    const notifications = getDb()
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
    const scans = getDb()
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
    ok(res, { events, notifications, scans });
  })
);

export default router;
