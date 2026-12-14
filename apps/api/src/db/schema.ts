export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('procurement_officer','supplier','warehouse_operator','production_planner','quality_inspector','finance_officer','admin')),
  phone TEXT,
  plant TEXT,
  warehouse_id TEXT REFERENCES warehouses(id),
  supplier_id TEXT REFERENCES suppliers(id),
  approval_limit_cents INTEGER NOT NULL DEFAULT 0 CHECK (approval_limit_cents >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  city TEXT,
  country TEXT NOT NULL DEFAULT 'India',
  payment_terms TEXT NOT NULL DEFAULT 'NET30',
  lead_time_days INTEGER NOT NULL DEFAULT 14 CHECK (lead_time_days >= 0),
  rating REAL NOT NULL DEFAULT 4.0 CHECK (rating BETWEEN 0 AND 5),
  on_time_rate REAL NOT NULL DEFAULT 0.95,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','on_hold','inactive')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS warehouses (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  plant TEXT NOT NULL,
  address TEXT,
  type TEXT NOT NULL DEFAULT 'raw' CHECK (type IN ('raw','finished','mixed')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS bins (
  id TEXT PRIMARY KEY,
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  capacity REAL NOT NULL DEFAULT 10000,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','blocked')),
  UNIQUE (warehouse_id, code)
);

CREATE TABLE IF NOT EXISTS units (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  precision INTEGER NOT NULL DEFAULT 3
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('raw','finished','packaging','consumable')),
  uom TEXT NOT NULL,
  unit_id TEXT NOT NULL REFERENCES units(id),
  unit_cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost_cents >= 0),
  reorder_point REAL NOT NULL DEFAULT 0,
  safety_stock REAL NOT NULL DEFAULT 0,
  lead_time_days INTEGER NOT NULL DEFAULT 7,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS supplier_items (
  supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  lead_time_days INTEGER NOT NULL DEFAULT 7,
  min_order_qty REAL NOT NULL DEFAULT 1,
  PRIMARY KEY (supplier_id, item_id)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  po_number TEXT NOT NULL UNIQUE,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_approval','approved','sent','partially_received','received','cancelled')),
  currency TEXT NOT NULL DEFAULT 'INR',
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  tax_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  expected_date TEXT,
  approved_by TEXT REFERENCES users(id),
  approved_at TEXT,
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS po_lines (
  id TEXT PRIMARY KEY,
  po_id TEXT NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  received_quantity REAL NOT NULL DEFAULT 0,
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  tax_rate REAL NOT NULL DEFAULT 0.18,
  line_total_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS goods_receipts (
  id TEXT PRIMARY KEY,
  receipt_number TEXT NOT NULL UNIQUE,
  po_id TEXT NOT NULL REFERENCES purchase_orders(id),
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  bin_id TEXT REFERENCES bins(id),
  status TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','rejected')),
  received_by TEXT NOT NULL REFERENCES users(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS receipt_lines (
  id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL REFERENCES goods_receipts(id) ON DELETE CASCADE,
  po_line_id TEXT NOT NULL REFERENCES po_lines(id),
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  accepted_quantity REAL NOT NULL,
  rejected_quantity REAL NOT NULL DEFAULT 0,
  unit_cost_cents INTEGER NOT NULL,
  batch_code TEXT
);

CREATE TABLE IF NOT EXISTS stock_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id TEXT NOT NULL REFERENCES items(id),
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  bin_id TEXT REFERENCES bins(id),
  batch_id TEXT REFERENCES production_batches(id),
  movement_type TEXT NOT NULL CHECK (movement_type IN ('opening','receipt','issue','adjustment','production_output','dispatch','return','scrap')),
  quantity REAL NOT NULL,
  unit_cost_cents INTEGER NOT NULL DEFAULT 0,
  reference_type TEXT,
  reference_id TEXT,
  balance_after REAL NOT NULL,
  note TEXT,
  actor_id TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS stock_reservations (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id),
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  work_order_id TEXT NOT NULL REFERENCES work_orders(id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','consumed','released')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (work_order_id, item_id)
);

CREATE TABLE IF NOT EXISTS bom_headers (
  id TEXT PRIMARY KEY,
  bom_number TEXT NOT NULL UNIQUE,
  item_id TEXT NOT NULL REFERENCES items(id),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  current_version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS bom_versions (
  id TEXT PRIMARY KEY,
  bom_id TEXT NOT NULL REFERENCES bom_headers(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  yield_quantity REAL NOT NULL DEFAULT 1 CHECK (yield_quantity > 0),
  effective_from TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (bom_id, version)
);

CREATE TABLE IF NOT EXISTS bom_lines (
  id TEXT PRIMARY KEY,
  bom_version_id TEXT NOT NULL REFERENCES bom_versions(id) ON DELETE CASCADE,
  component_item_id TEXT NOT NULL REFERENCES items(id),
  quantity_per REAL NOT NULL CHECK (quantity_per > 0),
  scrap_percent REAL NOT NULL DEFAULT 0,
  unit_id TEXT NOT NULL REFERENCES units(id),
  UNIQUE (bom_version_id, component_item_id)
);

CREATE TABLE IF NOT EXISTS work_orders (
  id TEXT PRIMARY KEY,
  wo_number TEXT NOT NULL UNIQUE,
  bom_version_id TEXT NOT NULL REFERENCES bom_versions(id),
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity_planned REAL NOT NULL CHECK (quantity_planned > 0),
  quantity_produced REAL NOT NULL DEFAULT 0,
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  component_warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','planned','reserved','released','in_progress','completed','on_hold','cancelled')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  planned_start TEXT,
  planned_end TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS production_batches (
  id TEXT PRIMARY KEY,
  batch_number TEXT NOT NULL UNIQUE,
  work_order_id TEXT NOT NULL REFERENCES work_orders(id),
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','quality_hold','released','rejected','dispatched')),
  produced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS work_order_consumptions (
  id TEXT PRIMARY KEY,
  work_order_id TEXT NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity REAL NOT NULL,
  unit_cost_cents INTEGER NOT NULL DEFAULT 0,
  consumed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS batch_components (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES production_batches(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id),
  quantity REAL NOT NULL,
  source_batch_id TEXT REFERENCES production_batches(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS quality_inspections (
  id TEXT PRIMARY KEY,
  inspection_number TEXT NOT NULL UNIQUE,
  batch_id TEXT NOT NULL REFERENCES production_batches(id),
  work_order_id TEXT NOT NULL REFERENCES work_orders(id),
  item_id TEXT NOT NULL REFERENCES items(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','passed','failed','on_hold')),
  inspector_id TEXT REFERENCES users(id),
  sample_size INTEGER NOT NULL DEFAULT 1,
  defects INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS dispatch_orders (
  id TEXT PRIMARY KEY,
  dispatch_number TEXT NOT NULL UNIQUE,
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id),
  customer_name TEXT NOT NULL,
  destination TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','ready','dispatched','delivered','cancelled')),
  carrier TEXT,
  tracking_number TEXT,
  idempotency_key TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  dispatched_at TEXT
);

CREATE TABLE IF NOT EXISTS dispatch_lines (
  id TEXT PRIMARY KEY,
  dispatch_id TEXT NOT NULL REFERENCES dispatch_orders(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id),
  batch_id TEXT NOT NULL REFERENCES production_batches(id),
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  before_json TEXT,
  after_json TEXT,
  request_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id TEXT PRIMARY KEY,
  route TEXT NOT NULL,
  idem_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (route, idem_key)
);

CREATE TABLE IF NOT EXISTS integration_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  external_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processed' CHECK (status IN ('processed','duplicate','failed')),
  attempts INTEGER NOT NULL DEFAULT 1,
  last_error TEXT,
  payload TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (provider, external_id)
);

CREATE TABLE IF NOT EXISTS scan_events (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  scan_type TEXT NOT NULL CHECK (scan_type IN ('goods_receipt','material_issue','production_output','dispatch')),
  reference_id TEXT,
  actor_id TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  recipient TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_po_supplier ON purchase_orders(supplier_id, status);
CREATE INDEX IF NOT EXISTS idx_po_created ON purchase_orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_po_lines_po ON po_lines(po_id);
CREATE INDEX IF NOT EXISTS idx_receipts_po ON goods_receipts(po_id);
CREATE INDEX IF NOT EXISTS idx_ledger_item_wh ON stock_ledger(item_id, warehouse_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_reference ON stock_ledger(reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_reservations_wo ON stock_reservations(work_order_id, status);
CREATE INDEX IF NOT EXISTS idx_reservations_item ON stock_reservations(item_id, warehouse_id, status);
CREATE INDEX IF NOT EXISTS idx_bom_item ON bom_headers(item_id, status);
CREATE INDEX IF NOT EXISTS idx_wo_status ON work_orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_batch_wo ON production_batches(work_order_id);
CREATE INDEX IF NOT EXISTS idx_qi_status ON quality_inspections(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dispatch_status ON dispatch_orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);
`;
