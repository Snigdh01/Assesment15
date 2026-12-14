import crypto from "node:crypto";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { resetDbForTests } from "../db/database.js";

const app = createApp();

const USERS = {
  admin: ["admin@supplysphere.test", "Admin@12345"],
  procurement: ["procurement@supplysphere.test", "Procurement@12345"],
  supplier: ["supplier@supplysphere.test", "Supplier@12345"],
  warehouse: ["warehouse@supplysphere.test", "Warehouse@12345"],
  planner: ["planner@supplysphere.test", "Planner@12345"],
  quality: ["quality@supplysphere.test", "Quality@12345"],
  finance: ["finance@supplysphere.test", "Finance@12345"]
} as const;

async function login(role: keyof typeof USERS) {
  const [email, password] = USERS[role];
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

beforeEach(() => {
  resetDbForTests();
});

describe("authentication and authorization", () => {
  it("signs in a seeded user, exposes the profile and rejects a bad password", async () => {
    const token = await login("procurement");
    const me = await request(app).get("/api/v1/auth/me").set(auth(token));
    expect(me.status).toBe(200);
    expect(me.body.data.role).toBe("procurement_officer");

    const bad = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "procurement@supplysphere.test", password: "wrong-password" });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe("UNAUTHORIZED");
  });

  it("validates login input and rejects unauthenticated access", async () => {
    const invalid = await request(app).post("/api/v1/auth/login").send({ email: "not-an-email" });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("VALIDATION_ERROR");

    const unauth = await request(app).get("/api/v1/suppliers");
    expect(unauth.status).toBe(401);
  });

  it("prevents a supplier from creating suppliers and scopes its purchase orders", async () => {
    const supplier = await login("supplier");
    const forbidden = await request(app)
      .post("/api/v1/suppliers")
      .set(auth(supplier))
      .send({ name: "Shadow Supplier", category: "Metals", email: "shadow@test.local" });
    expect(forbidden.status).toBe(403);

    const pos = await request(app).get("/api/v1/purchase-orders").set(auth(supplier));
    expect(pos.status).toBe(200);
    expect(pos.body.data).toHaveLength(1);
    expect(pos.body.data[0].supplierName).toContain("Atlas");
  });

  it("rejects a warehouse operator creating a purchase order", async () => {
    const warehouse = await login("warehouse");
    const res = await request(app).post("/api/v1/purchase-orders").set(auth(warehouse)).send({
      supplierId: "sup_atlas",
      warehouseId: "wh_rm_pune",
      lines: [{ itemId: "it_steel", quantity: 10, unitPriceCents: 100 }]
    });
    expect(res.status).toBe(403);
  });
});

describe("purchase orders and approvals", () => {
  it("computes totals server-side and enforces approval limits", async () => {
    const procurement = await login("procurement");
    const created = await request(app)
      .post("/api/v1/purchase-orders")
      .set(auth(procurement))
      .send({
        supplierId: "sup_atlas",
        warehouseId: "wh_rm_pune",
        expectedDate: "2026-12-30",
        submit: true,
        lines: [{ itemId: "it_steel", quantity: 100, unitPriceCents: 5000, taxRate: 0.18 }]
      });
    expect(created.status).toBe(201);
    expect(created.body.data.subtotalCents).toBe(500_000);
    expect(created.body.data.taxCents).toBe(90_000);
    expect(created.body.data.totalCents).toBe(590_000);

    const denied = await request(app)
      .post(`/api/v1/purchase-orders/${created.body.data.id}/approve`)
      .set(auth(procurement));
    expect(denied.status).toBe(403);
    expect(denied.body.error.message).toMatch(/approval/i);

    const finance = await login("finance");
    const approved = await request(app)
      .post(`/api/v1/purchase-orders/${created.body.data.id}/approve`)
      .set(auth(finance));
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe("approved");

    const sent = await request(app)
      .post(`/api/v1/purchase-orders/${created.body.data.id}/send`)
      .set(auth(procurement));
    expect(sent.body.data.status).toBe("sent");
  });

  it("rejects a purchase order line for an unknown item", async () => {
    const procurement = await login("procurement");
    const res = await request(app)
      .post("/api/v1/purchase-orders")
      .set(auth(procurement))
      .send({
        supplierId: "sup_atlas",
        warehouseId: "wh_rm_pune",
        lines: [{ itemId: "does-not-exist", quantity: 1, unitPriceCents: 100 }]
      });
    expect(res.status).toBe(422);
  });
});

describe("goods receipt idempotency and inventory", () => {
  it("posts a receipt once and replays the same idempotency key safely", async () => {
    const warehouse = await login("warehouse");
    const body = {
      poId: "po_1",
      binId: "bin_a1",
      lines: [{ poLineId: "pol_po_1_it_steel", quantity: 100, acceptedQuantity: 98, rejectedQuantity: 2 }]
    };
    const first = await request(app)
      .post("/api/v1/goods-receipts")
      .set(auth(warehouse))
      .set("Idempotency-Key", "test-receipt-key-0001")
      .send(body);
    expect(first.status).toBe(201);

    const replay = await request(app)
      .post("/api/v1/goods-receipts")
      .set(auth(warehouse))
      .set("Idempotency-Key", "test-receipt-key-0001")
      .send(body);
    expect(replay.status).toBe(201);
    expect(replay.body.meta.idempotentReplay).toBe(true);

    const conflict = await request(app)
      .post("/api/v1/goods-receipts")
      .set(auth(warehouse))
      .set("Idempotency-Key", "test-receipt-key-0001")
      .send({ ...body, notes: "different payload" });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");

    const ledger = await request(app)
      .get("/api/v1/inventory/ledger?itemId=it_steel")
      .set(auth(warehouse));
    expect(ledger.status).toBe(200);
    const receiptRows = ledger.body.data.filter((r: { referenceType: string }) => r.referenceType === "goods_receipt");
    expect(receiptRows).toHaveLength(1);
    expect(receiptRows[0].quantity).toBe(98);
  });

  it("rejects over-receipt against the outstanding purchase quantity", async () => {
    const warehouse = await login("warehouse");
    const res = await request(app)
      .post("/api/v1/goods-receipts")
      .set(auth(warehouse))
      .set("Idempotency-Key", "over-receipt-key-0001")
      .send({
        poId: "po_1",
        lines: [{ poLineId: "pol_po_1_it_steel", quantity: 5000 }]
      });
    expect(res.status).toBe(422);
  });

  it("computes on-hand, reserved and available balances", async () => {
    const warehouse = await login("warehouse");
    const res = await request(app).get("/api/v1/inventory/balances").set(auth(warehouse));
    expect(res.status).toBe(200);
    const steel = res.body.data.find(
      (r: { sku: string; warehouseId: string }) => r.sku === "RM-STEEL-01" && r.warehouseId === "wh_rm_pune"
    );
    expect(steel.onHand).toBe(1134);
    expect(steel.reserved).toBe(97.92);
    expect(steel.available).toBe(1036.08);
  });
});

describe("capstone — scarce material cannot be over-allocated", () => {
  it("reserves the first work order and rejects the second without a partial reservation", async () => {
    const planner = await login("planner");
    async function createWo(quantity: number) {
      const res = await request(app).post("/api/v1/work-orders").set(auth(planner)).send({
        bomVersionId: "bomv_valve_1",
        quantityPlanned: quantity,
        warehouseId: "wh_fg_pune",
        componentWarehouseId: "wh_rm_pune"
      });
      expect(res.status).toBe(201);
      return res.body.data.id as string;
    }
    const first = await createWo(200);
    const second = await createWo(60);

    const reserved = await request(app).post(`/api/v1/work-orders/${first}/reserve`).set(auth(planner));
    expect(reserved.status).toBe(200);

    const rejected = await request(app).post(`/api/v1/work-orders/${second}/reserve`).set(auth(planner));
    expect(rejected.status).toBe(409);
    expect(rejected.body.error.code).toBe("INSUFFICIENT_MATERIAL");
    expect(rejected.body.error.details.shortages.length).toBeGreaterThan(0);

    const detail = await request(app).get(`/api/v1/work-orders/${second}`).set(auth(planner));
    expect(detail.body.data.status).toBe("planned");
    expect(detail.body.data.reservations).toHaveLength(0);

    const balances = await request(app).get("/api/v1/inventory/balances").set(auth(planner));
    const alu = balances.body.data.find(
      (r: { sku: string; warehouseId: string }) => r.sku === "RM-ALU-02" && r.warehouseId === "wh_rm_pune"
    );
    expect(alu.reserved).toBe(244.8);
    expect(alu.available).toBeGreaterThan(0);
  });
});

describe("production, quality and dispatch lifecycle", () => {
  it("moves a work order from reservation to quality release and dispatch with ledger traceability", async () => {
    const planner = await login("planner");
    const warehouse = await login("warehouse");
    const quality = await login("quality");
    const admin = await login("admin");

    const created = await request(app).post("/api/v1/work-orders").set(auth(planner)).send({
      bomVersionId: "bomv_valve_1",
      quantityPlanned: 30,
      warehouseId: "wh_fg_pune",
      componentWarehouseId: "wh_rm_pune",
      priority: "high"
    });
    const woId = created.body.data.id;

    expect((await request(app).post(`/api/v1/work-orders/${woId}/reserve`).set(auth(planner))).status).toBe(200);
    expect((await request(app).post(`/api/v1/work-orders/${woId}/release`).set(auth(planner))).status).toBe(200);
    expect((await request(app).post(`/api/v1/work-orders/${woId}/consume`).set(auth(warehouse))).status).toBe(200);

    const output = await request(app)
      .post(`/api/v1/work-orders/${woId}/output`)
      .set(auth(warehouse))
      .send({ quantity: 30 });
    expect(output.status).toBe(201);
    expect(output.body.data.status).toBe("quality_hold");
    const batchId = output.body.data.batchId;
    const inspectionId = output.body.data.inspectionId;

    const blocked = await request(app).post("/api/v1/dispatch-orders").set(auth(admin)).send({
      warehouseId: "wh_fg_pune",
      customerName: "Test Customer",
      destination: "Pune",
      lines: [{ itemId: "it_valve", batchId, quantity: 5, unitPriceCents: 129000 }]
    });
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.message).toMatch(/quality-released/i);

    const passed = await request(app)
      .post(`/api/v1/quality-inspections/${inspectionId}/decide`)
      .set(auth(quality))
      .send({ result: "passed", defects: 0, notes: "Dimensional checks passed" });
    expect(passed.status).toBe(200);
    expect(passed.body.data.batchStatus).toBe("released");

    const dispatch = await request(app).post("/api/v1/dispatch-orders").set(auth(admin)).send({
      warehouseId: "wh_fg_pune",
      customerName: "Test Customer",
      destination: "Pune",
      carrier: "BlueDart Surface",
      lines: [{ itemId: "it_valve", batchId, quantity: 5, unitPriceCents: 129000 }]
    });
    expect(dispatch.status).toBe(201);
    const dispatchId = dispatch.body.data.id;

    const shipped = await request(app)
      .post(`/api/v1/dispatch-orders/${dispatchId}/dispatch`)
      .set(auth(admin))
      .set("Idempotency-Key", "dispatch-test-key-0001")
      .send({ carrier: "BlueDart Surface", trackingNumber: "BD-TEST-9911" });
    expect(shipped.status).toBe(200);
    expect(shipped.body.data.status).toBe("dispatched");

    const replay = await request(app)
      .post(`/api/v1/dispatch-orders/${dispatchId}/dispatch`)
      .set(auth(admin))
      .set("Idempotency-Key", "dispatch-test-key-0001")
      .send({ carrier: "BlueDart Surface", trackingNumber: "BD-TEST-9911" });
    expect(replay.status).toBe(200);
    expect(replay.body.meta.idempotentReplay).toBe(true);

    const trace = await request(app).get(`/api/v1/work-orders/${woId}/traceability`).set(auth(planner));
    expect(trace.status).toBe(200);
    expect(trace.body.data.batches[0].ledger.length).toBeGreaterThanOrEqual(2);
    expect(trace.body.data.batches[0].dispatches[0].quantity).toBe(5);
  });

  it("rejects production output that exceeds the plan", async () => {
    const planner = await login("planner");
    const warehouse = await login("warehouse");
    const created = await request(app).post("/api/v1/work-orders").set(auth(planner)).send({
      bomVersionId: "bomv_pump_1",
      quantityPlanned: 5,
      warehouseId: "wh_fg_pune"
    });
    const woId = created.body.data.id;
    await request(app).post(`/api/v1/work-orders/${woId}/reserve`).set(auth(planner));
    await request(app).post(`/api/v1/work-orders/${woId}/release`).set(auth(planner));
    await request(app).post(`/api/v1/work-orders/${woId}/consume`).set(auth(warehouse));
    const res = await request(app)
      .post(`/api/v1/work-orders/${woId}/output`)
      .set(auth(warehouse))
      .send({ quantity: 99 });
    expect(res.status).toBe(422);
  });

  it("scraps a failed batch and prevents dispatch", async () => {
    const quality = await login("quality");
    const warehouse = await login("warehouse");
    const failed = await request(app)
      .post("/api/v1/quality-inspections/qi_2/decide")
      .set(auth(quality))
      .send({ result: "failed", defects: 3, notes: "Thermal test failed" });
    expect(failed.status).toBe(200);
    expect(failed.body.data.batchStatus).toBe("rejected");

    const ledger = await request(app).get("/api/v1/inventory/ledger?movementType=scrap").set(auth(warehouse));
    expect(ledger.status).toBe(200);
    expect(ledger.body.data[0].quantity).toBe(-10);
  });
});

describe("BOM integrity", () => {
  it("rejects a BOM that contains its own output item or duplicate components", async () => {
    const planner = await login("planner");
    const self = await request(app).post("/api/v1/boms").set(auth(planner)).send({
      itemId: "it_pump",
      name: "Recursive pump",
      lines: [{ componentItemId: "it_pump", quantityPer: 1, unitId: "unit_ea" }]
    });
    expect(self.status).toBe(422);

    const duplicate = await request(app).post("/api/v1/boms").set(auth(planner)).send({
      itemId: "it_pump",
      name: "Duplicate components",
      lines: [
        { componentItemId: "it_steel", quantityPer: 1, unitId: "unit_kg" },
        { componentItemId: "it_steel", quantityPer: 2, unitId: "unit_kg" }
      ]
    });
    expect(duplicate.status).toBe(422);
  });

  it("explains component availability for a requested BOM quantity", async () => {
    const planner = await login("planner");
    const res = await request(app).get("/api/v1/boms/bom_pump/availability?quantity=10").set(auth(planner));
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(true);
    expect(res.body.data.components.find((c: { sku: string }) => c.sku === "RM-STEEL-01").required).toBe(24.48);
  });
});

describe("integrations, audit and operational guardrails", () => {
  it("rejects an unsigned webhook and deduplicates a valid event", async () => {
    const payload = { eventId: "atlas-ack-test-1", type: "purchase_order.acknowledged", data: { poNumber: "PO-2026-0001" } };
    const unsigned = await request(app).post("/api/v1/webhooks/supplier").send(payload);
    expect(unsigned.status).toBe(401);

    const raw = JSON.stringify(payload);
    const signature = crypto.createHmac("sha256", "dev-webhook-secret").update(raw).digest("hex");
    const signed = await request(app)
      .post("/api/v1/webhooks/supplier")
      .set("x-supplysphere-signature", signature)
      .send(payload);
    expect(signed.status).toBe(201);
    expect(signed.body.data.duplicate).toBe(false);

    const replay = await request(app)
      .post("/api/v1/webhooks/supplier")
      .set("x-supplysphere-signature", signature)
      .send(payload);
    expect(replay.status).toBe(200);
    expect(replay.body.data.duplicate).toBe(true);
  });

  it("rolls back a CSV import containing an invalid row", async () => {
    const procurement = await login("procurement");
    const res = await request(app)
      .post("/api/v1/integrations/import")
      .set(auth(procurement))
      .send({
        entity: "suppliers",
        csv: "code,name,category,email\nSUP-CSV-1,CSV One,Metals,csv1@test.local\nSUP-CSV-2,Broken Row,Polymers,not-an-email"
      });
    expect(res.status).toBe(400);
    const suppliers = await request(app).get("/api/v1/suppliers").set(auth(procurement));
    expect(suppliers.body.data.find((s: { code: string }) => s.code === "SUP-CSV-1")).toBeUndefined();
  });

  it("resolves a barcode scan and writes an audit-trail entry", async () => {
    const warehouse = await login("warehouse");
    const scan = await request(app)
      .post("/api/v1/integrations/scan")
      .set(auth(warehouse))
      .send({ code: "BATCH-2026-1101", scanType: "production_output" });
    expect(scan.status).toBe(201);
    expect(scan.body.data.resolvedType).toBe("batch");

    const admin = await login("admin");
    const audit = await request(app).get("/api/v1/audit-logs").set(auth(admin));
    expect(audit.status).toBe(200);
    expect(audit.body.data.length).toBeGreaterThan(5);
  });

  it("serves the dashboard, OpenAPI document and readiness checks", async () => {
    const finance = await login("finance");
    const dashboard = await request(app).get("/api/v1/dashboard").set(auth(finance));
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.kpis.activeSuppliers).toBe(5);

    const openapi = await request(app).get("/api/openapi.json");
    expect(openapi.status).toBe(200);
    expect(openapi.body.openapi).toBe("3.1.0");
    expect(openapi.body.paths["/work-orders/{id}/reserve"]).toBeDefined();

    const ready = await request(app).get("/ready");
    expect(ready.status).toBe(200);
  });

  it("blocks a supplier from concurrency-sensitive warehouse operations", async () => {
    const supplier = await login("supplier");
    const res = await request(app)
      .post("/api/v1/inventory/adjustments")
      .set(auth(supplier))
      .send({ itemId: "it_steel", warehouseId: "wh_rm_pune", quantity: 5, reason: "should be forbidden" });
    expect(res.status).toBe(403);
  });
});
