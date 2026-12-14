import type { DatabaseSync } from "node:sqlite";
import { conflict, notFound, unprocessable } from "../lib/errors.js";
import { generateNumber, newId, roundQty } from "../lib/ids.js";
import { audit } from "../lib/audit.js";
import { availableQty, getAvailableBin, postLedger } from "./inventory.js";

interface WorkOrderRow {
  id: string;
  wo_number: string;
  bom_version_id: string;
  item_id: string;
  quantity_planned: number;
  quantity_produced: number;
  warehouse_id: string;
  component_warehouse_id: string;
  status: string;
  priority: string;
  version: number;
}

interface ComponentLine {
  component_item_id: string;
  quantity_per: number;
  scrap_percent: number;
  item_name: string;
  sku: string;
  uom: string;
  unit_cost_cents: number;
  yield_quantity: number;
}

export function getWorkOrder(db: DatabaseSync, id: string): WorkOrderRow {
  const wo = db.prepare("SELECT * FROM work_orders WHERE id = ?").get(id) as WorkOrderRow | undefined;
  if (!wo) throw notFound("Work order");
  return wo;
}

export function workOrderComponents(db: DatabaseSync, wo: WorkOrderRow) {
  const lines = db
    .prepare(
      `SELECT bl.component_item_id, bl.quantity_per, bl.scrap_percent,
              i.name AS item_name, i.sku, i.uom, i.unit_cost_cents,
              bv.yield_quantity
       FROM bom_lines bl
       JOIN bom_versions bv ON bv.id = bl.bom_version_id
       JOIN items i ON i.id = bl.component_item_id
       WHERE bl.bom_version_id = ?
       ORDER BY i.sku`
    )
    .all(wo.bom_version_id) as unknown as ComponentLine[];
  if (lines.length === 0) throw unprocessable("The BOM for this work order has no components");
  return lines.map((line) => ({
    ...line,
    requiredQuantity: roundQty(
      (wo.quantity_planned * Number(line.quantity_per) * (1 + Number(line.scrap_percent) / 100)) /
        Number(line.yield_quantity)
    )
  }));
}

export function reserveWorkOrder(
  db: DatabaseSync,
  workOrderId: string,
  actorId: string
): { reservations: Array<{ itemId: string; sku: string; quantity: number }> } {
  const wo = getWorkOrder(db, workOrderId);
  if (!["draft", "planned"].includes(wo.status)) {
    throw conflict(`Work order cannot be reserved from status ${wo.status}`, "INVALID_STATE");
  }

  const components = workOrderComponents(db, wo);
  const shortages: Array<{ itemId: string; sku: string; required: number; available: number }> = [];

  for (const component of components) {
    const available = availableQty(db, component.component_item_id, wo.component_warehouse_id, wo.id);
    if (available + 0.0001 < component.requiredQuantity) {
      shortages.push({
        itemId: component.component_item_id,
        sku: component.sku,
        required: component.requiredQuantity,
        available
      });
    }
  }

  if (shortages.length > 0) {
    throw conflict(
      "Insufficient raw material to reserve this work order. No partial reservation was made.",
      "INSUFFICIENT_MATERIAL",
      { shortages }
    );
  }

  const created: Array<{ itemId: string; sku: string; quantity: number }> = [];
  for (const component of components) {
    const existing = db
      .prepare("SELECT id, quantity FROM stock_reservations WHERE work_order_id = ? AND item_id = ?")
      .get(wo.id, component.component_item_id) as { id: string; quantity: number } | undefined;
    if (existing) {
      db.prepare(
        "UPDATE stock_reservations SET quantity = ?, status = 'active' WHERE id = ?"
      ).run(component.requiredQuantity, existing.id);
    } else {
      db.prepare(
        `INSERT INTO stock_reservations (id,item_id,warehouse_id,work_order_id,quantity,status)
         VALUES (?,?,?,?,?, 'active')`
      ).run(newId(), component.component_item_id, wo.component_warehouse_id, wo.id, component.requiredQuantity);
    }
    created.push({
      itemId: component.component_item_id,
      sku: component.sku,
      quantity: component.requiredQuantity
    });
  }

  db.prepare("UPDATE work_orders SET status = 'reserved', version = version + 1 WHERE id = ?").run(wo.id);
  audit(actorId, "work_order.material_reserved", "work_order", wo.id, { status: wo.status }, {
    status: "reserved",
    reservations: created
  });
  return { reservations: created };
}

export function releaseWorkOrder(db: DatabaseSync, workOrderId: string, actorId: string) {
  const wo = getWorkOrder(db, workOrderId);
  if (wo.status !== "reserved") {
    throw conflict(`Only reserved work orders can be released (current: ${wo.status})`, "INVALID_STATE");
  }
  const reservations = db
    .prepare(
      "SELECT item_id, quantity FROM stock_reservations WHERE work_order_id = ? AND status = 'active'"
    )
    .all(wo.id) as Array<{ item_id: string; quantity: number }>;
  if (reservations.length === 0) {
    throw unprocessable("Work order has no active material reservations");
  }
  db.prepare("UPDATE work_orders SET status = 'released', version = version + 1 WHERE id = ?").run(wo.id);
  audit(actorId, "work_order.released", "work_order", wo.id, { status: wo.status }, { status: "released" });
  return { status: "released" };
}

export function consumeWorkOrder(db: DatabaseSync, workOrderId: string, actorId: string) {
  const wo = getWorkOrder(db, workOrderId);
  if (!["released", "in_progress"].includes(wo.status)) {
    throw conflict(`Material can only be consumed for a released work order (current: ${wo.status})`, "INVALID_STATE");
  }
  const reservations = db
    .prepare(
      `SELECT r.id, r.item_id, r.quantity, i.unit_cost_cents, i.sku
       FROM stock_reservations r JOIN items i ON i.id = r.item_id
       WHERE r.work_order_id = ? AND r.status = 'active'`
    )
    .all(wo.id) as Array<{
      id: string;
      item_id: string;
      quantity: number;
      unit_cost_cents: number;
      sku: string;
    }>;

  if (reservations.length === 0) {
    throw conflict("Material has already been consumed for this work order", "ALREADY_CONSUMED");
  }

  for (const reservation of reservations) {
    const available = availableQty(db, reservation.item_id, wo.component_warehouse_id) + reservation.quantity;
    if (available + 0.0001 < reservation.quantity) {
      throw conflict(`Reserved stock for ${reservation.sku} is no longer available`, "STOCK_MISMATCH");
    }
    postLedger(db, {
      itemId: reservation.item_id,
      warehouseId: wo.component_warehouse_id,
      movementType: "issue",
      quantity: -reservation.quantity,
      unitCostCents: reservation.unit_cost_cents,
      referenceType: "work_order",
      referenceId: wo.id,
      note: `Material issue · ${wo.wo_number}`,
      actorId
    });
    db.prepare("UPDATE stock_reservations SET status = 'consumed' WHERE id = ?").run(reservation.id);
    db.prepare(
      "INSERT INTO work_order_consumptions (id,work_order_id,item_id,quantity,unit_cost_cents) VALUES (?,?,?,?,?)"
    ).run(newId(), wo.id, reservation.item_id, reservation.quantity, reservation.unit_cost_cents);
  }

  db.prepare("UPDATE work_orders SET status = 'in_progress', version = version + 1 WHERE id = ?").run(wo.id);
  audit(actorId, "work_order.material_consumed", "work_order", wo.id, { status: wo.status }, {
    status: "in_progress",
    lines: reservations.length
  });
  return { consumed: reservations.map((r) => ({ sku: r.sku, quantity: r.quantity })) };
}

export function outputWorkOrder(
  db: DatabaseSync,
  workOrderId: string,
  quantity: number,
  actorId: string
) {
  const wo = getWorkOrder(db, workOrderId);
  if (wo.status !== "in_progress") {
    throw conflict(`Production output requires an in-progress work order (current: ${wo.status})`, "INVALID_STATE");
  }
  if (quantity <= 0 || quantity > wo.quantity_planned - wo.quantity_produced + 0.0001) {
    throw unprocessable("Output quantity must be positive and cannot exceed the planned quantity");
  }

  const item = db.prepare("SELECT * FROM items WHERE id = ?").get(wo.item_id) as
    | { id: string; sku: string; name: string }
    | undefined;
  if (!item) throw notFound("Finished item");

  const batchId = newId();
  const batchNumber = generateNumber("BATCH");
  const bin = getAvailableBin(db, wo.warehouse_id);
  db.prepare(
    `INSERT INTO production_batches (id,batch_number,work_order_id,item_id,quantity,warehouse_id,status)
     VALUES (?,?,?,?,?,?, 'quality_hold')`
  ).run(batchId, batchNumber, wo.id, wo.item_id, quantity, wo.warehouse_id);

  const consumption = db
    .prepare("SELECT item_id, quantity, unit_cost_cents FROM work_order_consumptions WHERE work_order_id = ?")
    .all(wo.id) as Array<{ item_id: string; quantity: number; unit_cost_cents: number }>;
  for (const line of consumption) {
    db.prepare(
      "INSERT INTO batch_components (id,batch_id,item_id,quantity) VALUES (?,?,?,?)"
    ).run(newId(), batchId, line.item_id, line.quantity);
  }

  postLedger(db, {
    itemId: wo.item_id,
    warehouseId: wo.warehouse_id,
    binId: bin.id,
    batchId,
    movementType: "production_output",
    quantity,
    unitCostCents: 0,
    referenceType: "production_batch",
    referenceId: batchId,
    note: `Output · ${batchNumber}`,
    actorId
  });

  const inspectionId = newId();
  const inspectionNumber = generateNumber("QI");
  db.prepare(
    `INSERT INTO quality_inspections (id,inspection_number,batch_id,work_order_id,item_id,status,sample_size,notes)
     VALUES (?,?,?,?,?, 'pending', ?, 'Auto-created on production output')`
  ).run(inspectionId, inspectionNumber, batchId, wo.id, wo.item_id, Math.min(quantity, 10));

  const produced = roundQty(wo.quantity_produced + quantity);
  const status = produced >= wo.quantity_planned ? "completed" : "in_progress";
  db.prepare(
    "UPDATE work_orders SET quantity_produced = ?, status = ?, version = version + 1 WHERE id = ?"
  ).run(produced, status, wo.id);

  audit(actorId, "work_order.output_received", "work_order", wo.id, undefined, {
    batchNumber,
    quantity,
    qualityStatus: "quality_hold"
  });

  return {
    batchId,
    batchNumber,
    inspectionId,
    inspectionNumber,
    quantity,
    status: "quality_hold"
  };
}

export function decideQuality(
  db: DatabaseSync,
  inspectionId: string,
  result: "passed" | "failed" | "on_hold",
  inspectorId: string,
  notes: string | undefined,
  defects: number
) {
  const inspection = db
    .prepare("SELECT * FROM quality_inspections WHERE id = ?")
    .get(inspectionId) as
    | {
        id: string;
        batch_id: string;
        work_order_id: string;
        status: string;
        item_id: string;
      }
    | undefined;
  if (!inspection) throw notFound("Quality inspection");
  if (inspection.status !== "pending") {
    throw conflict(`Inspection has already been decided (${inspection.status})`, "ALREADY_DECIDED");
  }
  const batch = db.prepare("SELECT * FROM production_batches WHERE id = ?").get(inspection.batch_id) as
    | { id: string; quantity: number; status: string; warehouse_id: string; batch_number: string }
    | undefined;
  if (!batch) throw notFound("Production batch");
  if (batch.status !== "quality_hold") {
    throw conflict(`Batch is not awaiting quality release (${batch.status})`, "INVALID_STATE");
  }

  db.prepare(
    "UPDATE quality_inspections SET status = ?, inspector_id = ?, notes = ?, defects = ?, decided_at = ? WHERE id = ?"
  ).run(result, inspectorId, notes ?? null, defects, new Date().toISOString(), inspection.id);

  const batchStatus = result === "passed" ? "released" : result === "failed" ? "rejected" : "quality_hold";
  db.prepare("UPDATE production_batches SET status = ? WHERE id = ?").run(batchStatus, batch.id);

  if (result === "failed") {
    postLedger(db, {
      itemId: inspection.item_id,
      warehouseId: batch.warehouse_id,
      batchId: batch.id,
      movementType: "scrap",
      quantity: -batch.quantity,
      referenceType: "quality_inspection",
      referenceId: inspection.id,
      note: `Batch rejected · ${batch.batch_number}`,
      actorId: inspectorId
    });
  }

  audit(inspectorId, `quality_inspection.${result}`, "quality_inspection", inspection.id, {
    status: "pending"
  }, { status: result, batchStatus });

  return { status: result, batchStatus };
}

export function batchDispatchable(db: DatabaseSync, batchId: string) {
  const row = db
    .prepare(
      `SELECT b.*, i.name AS itemName, i.sku,
        COALESCE((SELECT SUM(dl.quantity) FROM dispatch_lines dl WHERE dl.batch_id = b.id),0) AS dispatchedQty
       FROM production_batches b JOIN items i ON i.id = b.item_id
       WHERE b.id = ?`
    )
    .get(batchId) as Record<string, unknown> | undefined;
  if (!row) throw notFound("Production batch");
  return {
    ...row,
    remainingQty: roundQty(Number(row.quantity) - Number(row.dispatchedQty))
  };
}
