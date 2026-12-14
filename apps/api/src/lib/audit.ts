import { getDb } from "../db/database.js";
import { newId } from "./ids.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

export function audit(
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  before?: unknown,
  after?: unknown,
  requestId?: string | null
) {
  getDb()
    .prepare(
      `INSERT INTO audit_log (id, actor_id, action, entity_type, entity_id, before_json, after_json, request_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      newId(),
      actorId,
      action,
      entityType,
      entityId,
      before === undefined ? null : JSON.stringify(before),
      after === undefined ? null : JSON.stringify(after),
      requestId ?? null
    );
}

export function auditAs(
  req: RequestWithContext,
  action: string,
  entityType: string,
  entityId: string | null,
  before?: unknown,
  after?: unknown
) {
  audit(req.actor?.id ?? null, action, entityType, entityId, before, after, req.requestId ?? null);
}
