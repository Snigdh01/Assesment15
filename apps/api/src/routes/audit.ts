import { Router } from "express";
import { getDb } from "../db/database.js";
import { asyncHandler, ok, pageMeta, parsePagination } from "../lib/http.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();
router.use(authenticate);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { page, pageSize, offset } = parsePagination(req.query as Record<string, unknown>);
    const conditions: string[] = [];
    const params: Array<string | number> = [];
    if (req.query.entityType) {
      conditions.push("a.entity_type = ?");
      params.push(String(req.query.entityType));
    }
    if (req.query.action) {
      conditions.push("a.action LIKE ?");
      params.push(`%${String(req.query.action)}%`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const total = (
      getDb().prepare(`SELECT COUNT(*) AS c FROM audit_log a ${where}`).get(...params) as { c: number }
    ).c;
    const rows = getDb()
      .prepare(
        `SELECT a.*, u.full_name AS actor_name, u.role AS actor_role
         FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
         ${where} ORDER BY a.created_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset)
      .map((raw) => {
        const a = raw as Record<string, unknown>;
        return {
          id: a.id,
          actorId: a.actor_id,
          actorName: a.actor_name ?? "System",
          actorRole: a.actor_role,
          action: a.action,
          entityType: a.entity_type,
          entityId: a.entity_id,
          before: a.before_json ? JSON.parse(String(a.before_json)) : null,
          after: a.after_json ? JSON.parse(String(a.after_json)) : null,
          requestId: a.request_id,
          createdAt: a.created_at
        };
      });
    ok(res, rows, 200, pageMeta(total, page, pageSize));
  })
);

export default router;
