export interface Supplier {
  id: string;
  code: string;
  name: string;
  category: string;
  email: string;
  phone: string | null;
  address?: string | null;
  city: string | null;
  country: string | null;
  paymentTerms: string | null;
  leadTimeDays: number;
  rating: number;
  onTimeRate: number;
  status: string;
  poCount: number;
  spendCents: number;
  openPos: number;
  createdAt: string;
}

export interface PurchaseOrderLine {
  id: string;
  itemId: string;
  sku: string;
  itemName: string;
  uom: string;
  quantity: number;
  receivedQuantity: number;
  unitPriceCents: number;
  taxRate: number;
  lineTotalCents: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  warehouseCode: string;
  status: string;
  currency: string;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  expectedDate: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  notes: string | null;
  lineCount: number;
  receivedPct: number;
  createdAt: string;
  supplierEmail?: string;
  lines?: PurchaseOrderLine[];
  receipts?: Array<{ id: string; receiptNumber: string; acceptedQty: number; createdAt: string }>;
}

export interface Receipt {
  id: string;
  receiptNumber: string;
  poId: string;
  poNumber: string;
  supplierName: string;
  warehouseCode: string;
  status: string;
  lineCount: number;
  acceptedQty: number;
  receivedBy: string;
  notes: string | null;
  createdAt: string;
}

export interface StockBalance {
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

export interface LedgerRow {
  id: string;
  itemId: string;
  sku: string;
  itemName: string;
  uom: string;
  warehouseId: string;
  warehouseCode: string;
  movementType: string;
  quantity: number;
  unitCostCents: number;
  balanceAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  batchId: string | null;
  note: string | null;
  createdAt: string;
  actorName?: string | null;
}

export interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  plant: string;
  address: string | null;
  type: string;
  status: string;
  binCount: number;
  totalUnits: number;
  bins?: Array<{ id: string; code: string; name: string; binType: string; capacity: number; currentStock: number }>;
}

export interface Item {
  id: string;
  sku: string;
  name: string;
  type: string;
  uom: string;
  unitId: string;
  unitCostCents: number;
  reorderPoint: number;
  safetyStock: number;
  leadTimeDays: number;
  status: string;
  totalOnHand: number;
}

export interface Bom {
  id: string;
  bomNumber: string;
  itemId: string;
  itemName: string;
  sku: string;
  name: string;
  status: string;
  currentVersion: number;
  versionCount: number;
  componentCount: number;
  createdAt: string;
  versions?: Array<{
    id: string;
    version: number;
    status: string;
    yieldQuantity: number;
    effectiveFrom: string;
    totalCostCents?: number;
    lines: Array<{
      id: string;
      componentItemId: string;
      sku: string;
      itemName: string;
      uom: string;
      quantityPer: number;
      scrapPercent: number;
      effectiveQuantity: number;
      lineCostCents: number;
    }>;
  }>;
}

export interface WorkOrder {
  id: string;
  woNumber: string;
  itemId: string;
  itemName: string;
  sku: string;
  bomNumber: string;
  quantityPlanned: number;
  quantityProduced: number;
  warehouseCode: string;
  status: string;
  priority: string;
  plannedStart: string | null;
  plannedEnd: string | null;
  activeReservations: number;
  batchCount: number;
  createdAt: string;
  bomVersionId?: string;
  bomVersion?: number;
  componentWarehouseId?: string;
  plannerName?: string;
  reservations?: Array<{
    id: string;
    itemId: string;
    sku: string;
    itemName: string;
    uom: string;
    quantity: number;
    status: string;
    warehouseId: string;
  }>;
  batches?: Array<{ id: string; batchNumber: string; status: string; quantity: number; inspectionNumber?: string }>;
}

export interface QualityInspection {
  id: string;
  inspectionNumber: string;
  batchId: string;
  batchNumber: string;
  batchQuantity: number;
  batchStatus: string;
  workOrderId: string;
  woNumber: string;
  itemName: string;
  sku: string;
  status: string;
  inspectorName: string | null;
  sampleSize: number;
  defects: number;
  notes: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface DispatchOrder {
  id: string;
  dispatchNumber: string;
  warehouseCode: string;
  customerName: string;
  destination: string;
  status: string;
  carrier: string | null;
  trackingNumber: string | null;
  lineCount: number;
  totalQuantity: number;
  valueCents: number;
  createdAt: string;
  dispatchedAt: string | null;
  lines?: Array<{
    id: string;
    itemId: string;
    sku: string;
    itemName: string;
    batchId: string;
    batchNumber: string;
    quantity: number;
    unitPriceCents: number;
  }>;
}

export interface DashboardData {
  kpis: {
    openPurchaseOrders: number;
    pendingPurchaseOrders: number;
    activeWorkOrders: number;
    pendingInspections: number;
    readyDispatches: number;
    batchesOnHold: number;
    activeItems: number;
    activeSuppliers: number;
    inventoryValueCents: number;
    inventoryUnits: number;
    activeReservations: number;
  };
  lowStock: Array<{ id: string; sku: string; name: string; uom: string; reorder_point: number; on_hand: number; reserved: number }>;
  pipeline: Array<{ status: string; count: number }>;
  warehouseMix: Array<{ code: string; name: string; units: number; value_cents: number }>;
  spendTrend: Array<{ month: string; spend_cents: number; orders: number }>;
  recentActivity: Array<{ id: string; action: string; entity_type: string; entity_id: string; created_at: string; actor_name: string }>;
  topSuppliers: Array<{ id: string; name: string; category: string; rating: number; on_time_rate: number; spend_cents: number }>;
  workOrders: Array<{ id: string; wo_number: string; status: string; quantity_planned: number; quantity_produced: number; item_name: string }>;
}

export interface OperationsAnalytics {
  generatedAt: string;
  supplierPerformance: Array<{
    supplierId: string;
    name: string;
    rating: number;
    onTimeRate: number;
    spendCents: number;
    poCount: number;
    lateOrders: number;
    score: number;
    sharePercent: number;
    riskLevel: string;
  }>;
  inventoryAging: Array<{ bucket: string; valueCents: number; items: number }>;
  productionYield: { overallPercent: number; byItem: Array<{ sku: string; name: string; planned: number; produced: number; orders: number; yieldPercent: number }> };
  fulfillment: { total: number; byStatus: Record<string, number>; fulfillmentRate: number };
  downtime: { onHold: number; cancelled: number; estimatedHours: number };
  quality: Record<string, number>;
}

export interface MrpPlan {
  generatedAt: string;
  horizonDays: number;
  plan: Array<{
    itemId: string;
    sku: string;
    name: string;
    grossRequirement: number;
    onHand: number;
    safetyStock: number;
    netRequirement: number;
    plannedOrderQty: number;
    leadTimeDays: number;
    earliestStart: string;
    shortage: boolean;
    level?: number;
  }>;
  shortages: MrpPlan["plan"];
  assumptions: string[];
  capacity: { loadHours: number; availableHours: number; utilisationPercent: number; feasible?: boolean };
}

export interface AuditRow {
  id: string;
  actorId: string | null;
  actorName: string;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  requestId: string | null;
  createdAt: string;
}

export interface IntegrationData {
  events: Array<{
    id: string;
    provider: string;
    externalId: string;
    eventType: string;
    status: string;
    attempts: number;
    lastError: string | null;
    payload: unknown;
    createdAt: string;
  }>;
  notifications: Array<{ id: string; recipient: string; channel: string; subject: string; body: string; status: string; createdAt: string }>;
  scans: Array<{ id: string; code: string; scanType: string; referenceId: string | null; createdAt: string }>;
}

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  phone: string | null;
  plant: string | null;
  warehouseId: string | null;
  supplierId: string | null;
  approvalLimitCents: number;
  status: string;
  createdAt: string;
  warehouseCode: string | null;
  supplierName: string | null;
}
