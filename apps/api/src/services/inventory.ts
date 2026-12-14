import type { DatabaseSync } from "node:sqlite";
import { conflict, notFound } from "../lib/errors.js";
import { roundQty } from "../lib/ids.js";

export function stockOnHand(db: DatabaseSync, itemId: string, warehouseId: string): number {
  const row = db
    .prepare(
      "SELECT COALESCE(SUM(quantity),0) AS qty FROM stock_ledger WHERE item_id = ? AND warehouse_id = ?"
    )
    .get(itemId, warehouseId) as { qty: number };
  return roundQty(Number(row.qty));
}

export function reservedQty(db: DatabaseSync, itemId: string, warehouseId: string, excludeWo?: string): number {
  const row = excludeWo
    ? (db
        .prepare(
          `SELECT COALESCE(SUM(quantity),0) AS qty FROM stock_reservations
           WHERE item_id = ? AND warehouse_id = ? AND status = 'active' AND work_order_id <> ?`
        )
        .get(itemId, warehouseId, excludeWo) as { qty: number })
    : (db
        .prepare(
          `SELECT COALESCE(SUM(quantity),0) AS qty FROM stock_reservations
           WHERE item_id = ? AND warehouse_id = ? AND status = 'active'`
        )
        .get(itemId, warehouseId) as { qty: number });
  return roundQty(Number(row.qty));
}

export function availableQty(
  db: DatabaseSync,
  itemId: string,
  warehouseId: string,
  excludeWo?: string
): number {
  return roundQty(stockOnHand(db, itemId, warehouseId) - reservedQty(db, itemId, warehouseId, excludeWo));
}

export interface LedgerInput {
  itemId: string;
  warehouseId: string;
  binId?: string | null;
  batchId?: string | null;
  movementType: string;
  quantity: number;
  unitCostCents?: number;
  referenceType?: string;
  referenceId?: string;
  note?: string;
  actorId: string;
}

/** Must be called inside a transaction. Computes balance_after from committed ledger rows. */
export function postLedger(db: DatabaseSync, input: LedgerInput) {
  const current = stockOnHand(db, input.itemId, input.warehouseId);
  const next = roundQty(current + input.quantity);
  if (next < -0.0001) {
    throw conflict(
      `Stock ledger would go negative for item ${input.itemId}. Current ${current}, requested ${input.quantity}.`,
      "NEGATIVE_STOCK"
    );
  }
  db.prepare(
    `INSERT INTO stock_ledger
      (item_id,warehouse_id,bin_id,batch_id,movement_type,quantity,unit_cost_cents,reference_type,reference_id,balance_after,note,actor_id)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    input.itemId,
    input.warehouseId,
    input.binId ?? null,
    input.batchId ?? null,
    input.movementType,
    input.quantity,
    input.unitCostCents ?? 0,
    input.referenceType ?? null,
    input.referenceId ?? null,
    next,
    input.note ?? null,
    input.actorId
  );
  return next;
}

export interface StockMatrixRow {
  itemId: string;
  sku: string;
  itemName: string;
  itemType: string;
  uom: string;
  reorderPoint: number;
  safetyStock: number;
  unitCostCents: number;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  onHand: number;
  reserved: number;
  available: number;
  lastCostCents: number;
  lastMovementAt: string;
  belowReorder: boolean;
}

export function getStockMatrix(db: DatabaseSync, filters: { warehouseId?: string; itemId?: string } = {}): StockMatrixRow[] {
  const conditions: string[] = [];
  const params: string[] = [];
  if (filters.warehouseId) {
    conditions.push("l.warehouse_id = ?");
    params.push(filters.warehouseId);
  }
  if (filters.itemId) {
    conditions.push("l.item_id = ?");
    params.push(filters.itemId);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  return db
    .prepare(
      `SELECT
         i.id AS itemId, i.sku, i.name AS itemName, i.type AS itemType, i.uom,
         i.reorder_point AS reorderPoint, i.safety_stock AS safetyStock, i.unit_cost_cents AS unitCostCents,
         w.id AS warehouseId, w.code AS warehouseCode, w.name AS warehouseName,
         COALESCE(SUM(l.quantity),0) AS onHand,
         COALESCE((SELECT SUM(r.quantity) FROM stock_reservations r
                   WHERE r.item_id = i.id AND r.warehouse_id = w.id AND r.status = 'active'),0) AS reserved,
         COALESCE(MAX(l.unit_cost_cents), i.unit_cost_cents) AS lastCostCents,
         MAX(l.created_at) AS lastMovementAt
       FROM stock_ledger l
       JOIN items i ON i.id = l.item_id
       JOIN warehouses w ON w.id = l.warehouse_id
       ${where}
       GROUP BY i.id, w.id
       ORDER BY w.code, i.sku`
    )
    .all(...params)
    .map((row) => {
      const r = row as Record<string, number | string>;
      const onHand = roundQty(Number(r.onHand));
      const reserved = roundQty(Number(r.reserved));
      return {
        ...r,
        itemId: String(r.itemId),
        sku: String(r.sku),
        itemName: String(r.itemName),
        itemType: String(r.itemType),
        uom: String(r.uom),
        warehouseId: String(r.warehouseId),
        warehouseCode: String(r.warehouseCode),
        warehouseName: String(r.warehouseName),
        unitCostCents: Number(r.unitCostCents),
        lastCostCents: Number(r.lastCostCents),
        lastMovementAt: String(r.lastMovementAt ?? ""),
        onHand,
        reserved,
        available: roundQty(onHand - reserved),
        reorderPoint: Number(r.reorderPoint),
        belowReorder: onHand < Number(r.reorderPoint)
      } as StockMatrixRow;
    });
}

export function getAvailableBin(db: DatabaseSync, warehouseId: string, preferredBinId?: string | null) {
  if (preferredBinId) {
    const bin = db
      .prepare("SELECT * FROM bins WHERE id = ? AND warehouse_id = ? AND status = 'active'")
      .get(preferredBinId, warehouseId);
    if (bin) return bin as { id: string; code: string };
    throw notFound("Bin");
  }
  const bin = db
    .prepare("SELECT * FROM bins WHERE warehouse_id = ? AND status = 'active' ORDER BY code LIMIT 1")
    .get(warehouseId) as { id: string; code: string } | undefined;
  if (!bin) throw notFound("Bin for warehouse");
  return bin;
}
