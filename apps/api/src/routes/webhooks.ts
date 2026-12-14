import crypto from "node:crypto";
import { Router } from "express";
import { config } from "../config.js";
import { getDb } from "../db/database.js";
import { unauthorized } from "../lib/errors.js";
import { newId } from "../lib/ids.js";
import { asyncHandler, ok } from "../lib/http.js";
import { audit } from "../lib/audit.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();

function verifySignature(raw: Buffer, body: unknown, signature: string | undefined): boolean {
  if (!signature) return false;
  const provided = signature.replace(/^sha256=/, "");
  for (const candidate of [raw, Buffer.from(JSON.stringify(body))]) {
    const expected = crypto
      .createHmac("sha256", config.supplierWebhookSecret)
      .update(candidate)
      .digest("hex");
    const a = Buffer.from(expected);
    const b = Buffer.from(provided);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  return false;
}

router.post(
  "/supplier",
  asyncHandler(async (req: RequestWithContext, res) => {
    if (!verifySignature(req.rawBody ?? Buffer.from(JSON.stringify(req.body)), req.body, req.header("x-supplysphere-signature"))) {
      throw unauthorized("Webhook signature is invalid");
    }
    const provider = "supplier_api_mock";
    const externalId = String(req.body?.eventId ?? "");
    const eventType = String(req.body?.type ?? "unknown");
    if (!externalId || externalId.length > 120) throw unauthorized("Webhook eventId is required");
    const db = getDb();
    const existing = db
      .prepare("SELECT id, status FROM integration_events WHERE provider = ? AND external_id = ?")
      .get(provider, externalId) as { id: string; status: string } | undefined;
    if (existing) {
      ok(res, { received: true, duplicate: true, eventId: externalId });
      return;
    }
    db.prepare(
      `INSERT INTO integration_events (id,provider,external_id,event_type,status,payload)
       VALUES (?,?,?,?,'processed',?)`
    ).run(newId(), provider, externalId, eventType, JSON.stringify(req.body).slice(0, 40_000));
    const poNumber = req.body?.data?.poNumber;
    if (eventType === "purchase_order.acknowledged" && poNumber) {
      const po = db.prepare("SELECT id, status FROM purchase_orders WHERE po_number = ?").get(poNumber) as
        | { id: string; status: string }
        | undefined;
      if (po && po.status === "sent") {
        audit(null, "purchase_order.supplier_acknowledged", "purchase_order", po.id, undefined, {
          source: "supplier_api_mock",
          eventId: externalId
        });
      }
    }
    ok(res, { received: true, duplicate: false, eventId: externalId }, 201);
  })
);

router.post(
  "/shipping",
  asyncHandler(async (req: RequestWithContext, res) => {
    if (!verifySignature(req.rawBody ?? Buffer.from(JSON.stringify(req.body)), req.body, req.header("x-supplysphere-signature"))) {
      throw unauthorized("Webhook signature is invalid");
    }
    const provider = "shipping_sandbox";
    const externalId = String(req.body?.eventId ?? "");
    if (!externalId) throw unauthorized("Webhook eventId is required");
    const db = getDb();
    const existing = db
      .prepare("SELECT id FROM integration_events WHERE provider = ? AND external_id = ?")
      .get(provider, externalId);
    if (existing) {
      ok(res, { received: true, duplicate: true, eventId: externalId });
      return;
    }
    const eventType = String(req.body?.type ?? "shipment.updated");
    db.prepare(
      `INSERT INTO integration_events (id,provider,external_id,event_type,status,payload)
       VALUES (?,?,?,?,'processed',?)`
    ).run(newId(), provider, externalId, eventType, JSON.stringify(req.body).slice(0, 40_000));
    const tracking = req.body?.data?.trackingNumber;
    if (eventType === "shipment.delivered" && tracking) {
      db.prepare("UPDATE dispatch_orders SET status = 'delivered' WHERE tracking_number = ? AND status = 'dispatched'").run(tracking);
    }
    ok(res, { received: true, duplicate: false, eventId: externalId }, 201);
  })
);

export default router;
