import type { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../lib/auth.js";

function insertUser(
  db: DatabaseSync,
  u: {
    id: string;
    email: string;
    name: string;
    role: string;
    password: string;
    plant?: string;
    warehouseId?: string;
    supplierId?: string;
    limit?: number;
  }
) {
  db.prepare(
    `INSERT INTO users (id,email,password_hash,full_name,role,phone,plant,warehouse_id,supplier_id,approval_limit_cents)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(
    u.id,
    u.email,
    hashPassword(u.password),
    u.name,
    u.role,
    "+91 80 4000 1200",
    u.plant ?? "Pune Plant 01",
    u.warehouseId ?? null,
    u.supplierId ?? null,
    u.limit ?? 0
  );
}

function balance(db: DatabaseSync, itemId: string, warehouseId: string): number {
  const row = db
    .prepare(
      "SELECT COALESCE(SUM(quantity),0) AS qty FROM stock_ledger WHERE item_id = ? AND warehouse_id = ?"
    )
    .get(itemId, warehouseId) as { qty: number };
  return Number(row.qty);
}

function addLedger(
  db: DatabaseSync,
  input: {
    itemId: string;
    warehouseId: string;
    binId: string;
    quantity: number;
    type: string;
    actorId: string;
    note: string;
    createdAt?: string;
    referenceType?: string;
    referenceId?: string;
    batchId?: string;
    unitCostCents?: number;
  }
) {
  const next = Math.round((balance(db, input.itemId, input.warehouseId) + input.quantity) * 1000) / 1000;
  const itemCost =
    input.unitCostCents ??
    (db.prepare("SELECT unit_cost_cents AS c FROM items WHERE id = ?").get(input.itemId) as { c: number } | undefined)?.c ??
    0;
  db.prepare(
    `INSERT INTO stock_ledger
      (item_id,warehouse_id,bin_id,batch_id,movement_type,quantity,unit_cost_cents,reference_type,reference_id,balance_after,note,actor_id,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    input.itemId,
    input.warehouseId,
    input.binId,
    input.batchId ?? null,
    input.type,
    input.quantity,
    itemCost,
    input.referenceType ?? null,
    input.referenceId ?? null,
    next,
    input.note,
    input.actorId,
    input.createdAt ?? new Date().toISOString()
  );
}

function addAudit(
  db: DatabaseSync,
  actorId: string,
  action: string,
  type: string,
  id: string,
  after: unknown,
  createdAt: string
) {
  db.prepare(
    `INSERT INTO audit_log (id,actor_id,action,entity_type,entity_id,after_json,request_id,created_at)
     VALUES (?,?,?,?,?,?,?,?)`
  ).run(
    `aud_${Math.random().toString(36).slice(2, 12)}`,
    actorId,
    action,
    type,
    id,
    JSON.stringify(after),
    "seed",
    createdAt
  );
}

export function seedDatabase(db: DatabaseSync): void {
  const existing = db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number };
  if (existing.c > 0) return;

  db.exec("BEGIN");

  try {
    // ---------- Units ----------
    for (const [id, code, name, precision] of [
      ["unit_ea", "EA", "Each", 0],
      ["unit_kg", "KG", "Kilogram", 3],
      ["unit_l", "L", "Litre", 3],
      ["unit_m", "M", "Metre", 2],
      ["unit_box", "BOX", "Box", 0]
    ]) {
      db.prepare("INSERT INTO units (id,code,name,precision) VALUES (?,?,?,?)").run(
        id,
        code,
        name,
        precision
      );
    }

    // ---------- Warehouses and bins ----------
    const warehouses = [
      ["wh_rm_pune", "WH-RM-01", "Raw Materials — Pune", "Pune Plant 01", "raw"],
      ["wh_fg_pune", "WH-FG-01", "Finished Goods — Pune", "Pune Plant 01", "finished"],
      ["wh_rm_chennai", "WH-RM-02", "Raw Materials — Chennai", "Chennai Plant 02", "raw"]
    ];
    for (const [id, code, name, plant, type] of warehouses) {
      db.prepare(
        "INSERT INTO warehouses (id,code,name,plant,address,type) VALUES (?,?,?,?,?,?)"
      ).run(id, code, name, plant, `${plant}, Industrial Estate`, type);
    }

    const bins = [
      ["bin_a1", "wh_rm_pune", "A1", "Aisle A · Rack 1", 5000],
      ["bin_a2", "wh_rm_pune", "A2", "Aisle A · Rack 2", 5000],
      ["bin_b1", "wh_rm_pune", "B1", "Aisle B · Rack 1", 3000],
      ["bin_p1", "wh_rm_pune", "P1", "Packaging Bay", 8000],
      ["bin_f1", "wh_fg_pune", "F1", "Finished Goods Floor", 4000],
      ["bin_f2", "wh_fg_pune", "F2", "Dispatch Staging", 4000],
      ["bin_c1", "wh_rm_chennai", "C1", "Chennai Rack 1", 6000]
    ];
    for (const [id, wh, code, name, cap] of bins) {
      db.prepare(
        "INSERT INTO bins (id,warehouse_id,code,name,capacity) VALUES (?,?,?,?,?)"
      ).run(id, wh, code, name, cap);
    }

    // ---------- Items ----------
    const items: Array<[string, string, string, string, string, string, number, number, number, number]> = [
      ["it_steel", "RM-STEEL-01", "Cold Rolled Steel Sheet", "raw", "KG", "unit_kg", 4250, 400, 250, 10],
      ["it_alu", "RM-ALU-02", "Aluminium Coil 5052", "raw", "KG", "unit_kg", 6800, 250, 150, 14],
      ["it_plastic", "RM-PLASTIC-03", "ABS Polymer Pellets", "raw", "KG", "unit_kg", 2100, 200, 120, 7],
      ["it_bearing", "RM-BEARING-04", "Sealed Bearing 6204", "raw", "EA", "unit_ea", 18500, 150, 100, 12],
      ["it_seal", "RM-SEAL-05", "Nitrile Seal Kit", "raw", "EA", "unit_ea", 6400, 180, 120, 9],
      ["it_copper", "RM-COPPER-06", "Copper Winding Wire", "raw", "KG", "unit_kg", 8900, 120, 80, 16],
      ["it_pcb", "RM-ELEC-07", "Control PCB Rev C", "raw", "EA", "unit_ea", 42000, 80, 50, 21],
      ["it_carton", "PK-CARTON-01", "Corrugated Carton", "packaging", "EA", "unit_ea", 3200, 800, 500, 5],
      ["it_foam", "PK-FOAM-02", "Protective Foam Insert", "packaging", "EA", "unit_ea", 1450, 400, 250, 5],
      ["it_label", "PK-LABEL-03", "Product Identification Label", "packaging", "EA", "unit_ea", 250, 1500, 1000, 4],
      ["it_pump", "FG-PUMP-01", "HydraFlow P-100 Pump", "finished", "EA", "unit_ea", 185000, 20, 10, 0],
      ["it_valve", "FG-VALVE-02", "PrecisionFlow V-20 Valve", "finished", "EA", "unit_ea", 92000, 15, 8, 0],
      ["it_motor", "FG-MOTOR-03", "AeroDrive M-7 Servo Motor", "finished", "EA", "unit_ea", 220000, 10, 5, 0]
    ];
    for (const [id, sku, name, type, uom, unitId, cost, reorder, safety, lead] of items) {
      db.prepare(
        `INSERT INTO items (id,sku,name,type,uom,unit_id,unit_cost_cents,reorder_point,safety_stock,lead_time_days)
         VALUES (?,?,?,?,?,?,?,?,?,?)`
      ).run(id, sku, name, type, uom, unitId, cost, reorder, safety, lead);
    }

    // ---------- Suppliers ----------
    const suppliers = [
      ["sup_atlas", "SUP-ATLAS", "Atlas Metals & Alloys", "Metals", "orders@atlasmetals.test", "Pune", 0.97, 4.8, 12],
      ["sup_polymer", "SUP-POLY", "Polymer Works India", "Polymers", "sales@polymerworks.test", "Chennai", 0.93, 4.4, 8],
      ["sup_pack", "SUP-PACK", "PackRight Solutions", "Packaging", "hello@packright.test", "Bengaluru", 0.99, 4.9, 5],
      ["sup_precision", "SUP-PREC", "Precision Components Co.", "Precision parts", "supply@precisioncomponents.test", "Coimbatore", 0.91, 4.2, 14],
      ["sup_electro", "SUP-ELEC", "ElectroNova Systems", "Electronics", "accounts@electronova.test", "Hyderabad", 0.95, 4.6, 18]
    ];
    for (const [id, code, name, category, email, city, onTime, rating, lead] of suppliers) {
      db.prepare(
        `INSERT INTO suppliers (id,code,name,category,email,phone,address,city,payment_terms,lead_time_days,rating,on_time_rate)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        id,
        code,
        name,
        category,
        email,
        "+91 44 2233 8899",
        `${city} Industrial Park`,
        city,
        "NET30",
        lead,
        rating,
        onTime
      );
    }

    const supplierItems: Array<[string, string, number, number]> = [
      ["sup_atlas", "it_steel", 4250, 12],
      ["sup_atlas", "it_alu", 6800, 14],
      ["sup_atlas", "it_copper", 8900, 16],
      ["sup_polymer", "it_plastic", 2100, 7],
      ["sup_pack", "it_carton", 3200, 5],
      ["sup_pack", "it_foam", 1450, 5],
      ["sup_pack", "it_label", 250, 4],
      ["sup_precision", "it_bearing", 18500, 12],
      ["sup_precision", "it_seal", 6400, 9],
      ["sup_electro", "it_pcb", 42000, 21]
    ];
    for (const [s, i, price, lead] of supplierItems) {
      db.prepare(
        "INSERT INTO supplier_items (supplier_id,item_id,unit_price_cents,lead_time_days) VALUES (?,?,?,?)"
      ).run(s, i, price, lead);
    }

    // ---------- Users ----------
    insertUser(db, { id: "usr_admin", email: "admin@supplysphere.test", name: "Aarav Mehta", role: "admin", password: "Admin@12345", limit: 100_000_000 });
    insertUser(db, { id: "usr_proc", email: "procurement@supplysphere.test", name: "Nisha Rao", role: "procurement_officer", password: "Procurement@12345", limit: 250_000 });
    insertUser(db, { id: "usr_supplier", email: "supplier@supplysphere.test", name: "Atlas Metals Portal", role: "supplier", password: "Supplier@12345", supplierId: "sup_atlas" });
    insertUser(db, { id: "usr_wh", email: "warehouse@supplysphere.test", name: "Rohan Kulkarni", role: "warehouse_operator", password: "Warehouse@12345", warehouseId: "wh_rm_pune", limit: 100_000 });
    insertUser(db, { id: "usr_planner", email: "planner@supplysphere.test", name: "Meera Iyer", role: "production_planner", password: "Planner@12345", limit: 50_000 });
    insertUser(db, { id: "usr_quality", email: "quality@supplysphere.test", name: "Kabir Shah", role: "quality_inspector", password: "Quality@12345" });
    insertUser(db, { id: "usr_finance", email: "finance@supplysphere.test", name: "Ananya Sen", role: "finance_officer", password: "Finance@12345", limit: 100_000_000 });

    // ---------- Opening stock ----------
    const openings: Array<[string, string, string, number, string]> = [
      ["it_steel", "wh_rm_pune", "bin_a1", 1200, "Opening balance · FY26"],
      ["it_alu", "wh_rm_pune", "bin_a1", 850, "Opening balance · FY26"],
      ["it_plastic", "wh_rm_pune", "bin_a2", 640, "Opening balance · FY26"],
      ["it_bearing", "wh_rm_pune", "bin_a2", 480, "Opening balance · FY26"],
      ["it_seal", "wh_rm_pune", "bin_a2", 500, "Opening balance · FY26"],
      ["it_copper", "wh_rm_pune", "bin_b1", 300, "Opening balance · FY26"],
      ["it_pcb", "wh_rm_pune", "bin_b1", 110, "Opening balance · FY26"],
      ["it_carton", "wh_rm_pune", "bin_p1", 2000, "Opening balance · FY26"],
      ["it_foam", "wh_rm_pune", "bin_p1", 800, "Opening balance · FY26"],
      ["it_label", "wh_rm_pune", "bin_p1", 5000, "Opening balance · FY26"],
      ["it_steel", "wh_rm_chennai", "bin_c1", 500, "Opening balance · Chennai"],
      ["it_alu", "wh_rm_chennai", "bin_c1", 320, "Opening balance · Chennai"],
      ["it_pump", "wh_fg_pune", "bin_f1", 45, "Finished goods opening"],
      ["it_valve", "wh_fg_pune", "bin_f1", 30, "Finished goods opening"],
      ["it_motor", "wh_fg_pune", "bin_f1", 12, "Finished goods opening"]
    ];
    for (const [item, wh, bin, qty, note] of openings) {
      addLedger(db, {
        itemId: item,
        warehouseId: wh,
        binId: bin,
        quantity: qty,
        type: "opening",
        actorId: "usr_admin",
        note,
        createdAt: "2026-10-01T08:00:00.000Z"
      });
    }

    // ---------- Purchase orders ----------
    const pos = [
      {
        id: "po_1", number: "PO-2026-0001", supplier: "sup_atlas", status: "sent",
        subtotal: 4_250_000, tax: 765_000, expected: "2026-12-20",
        created: "2026-12-04T09:15:00.000Z", lines: [["it_steel", 1000, 4250]]
      },
      {
        id: "po_2", number: "PO-2026-0002", supplier: "sup_precision", status: "pending_approval",
        subtotal: 2_312_500, tax: 416_250, expected: "2026-12-28",
        created: "2026-12-09T11:40:00.000Z", lines: [["it_bearing", 100, 18500], ["it_seal", 75, 6400]]
      },
      {
        id: "po_3", number: "PO-2026-0003", supplier: "sup_pack", status: "received",
        subtotal: 960_000, tax: 172_800, expected: "2026-12-10",
        created: "2026-11-28T07:30:00.000Z", lines: [["it_carton", 300, 3200]]
      },
      {
        id: "po_4", number: "PO-2026-0004", supplier: "sup_electro", status: "approved",
        subtotal: 2_100_000, tax: 378_000, expected: "2027-01-06",
        created: "2026-12-11T14:10:00.000Z", lines: [["it_pcb", 50, 42000]]
      }
    ];
    for (const po of pos) {
      db.prepare(
        `INSERT INTO purchase_orders
         (id,po_number,supplier_id,warehouse_id,status,subtotal_cents,tax_cents,total_cents,expected_date,approved_by,approved_at,notes,created_by,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        po.id, po.number, po.supplier, "wh_rm_pune", po.status, po.subtotal, po.tax,
        po.subtotal + po.tax, po.expected,
        po.status === "draft" || po.status === "pending_approval" ? null : "usr_finance",
        po.status === "draft" || po.status === "pending_approval" ? null : po.created,
        "Synthetic demo purchase order", "usr_proc", po.created
      );
      for (const [item, qty, price] of po.lines) {
        const lineId = `pol_${po.id}_${item}`;
        db.prepare(
          `INSERT INTO po_lines (id,po_id,item_id,quantity,received_quantity,unit_price_cents,tax_rate,line_total_cents)
           VALUES (?,?,?,?,?,?,?,?)`
        ).run(
          lineId,
          po.id,
          item,
          Number(qty),
          po.status === "received" ? Number(qty) : 0,
          Number(price),
          0.18,
          Number(qty) * Number(price)
        );
      }
    }

    // ---------- Goods receipt for PO-0003 ----------
    db.prepare(
      `INSERT INTO goods_receipts (id,receipt_number,po_id,warehouse_id,bin_id,status,received_by,idempotency_key,notes,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    ).run("grn_1", "GRN-2026-0104", "po_3", "wh_rm_pune", "bin_p1", "posted", "usr_wh", "seed-grn-1", "Received in full, cartons intact", "2026-12-10T10:20:00.000Z");
    db.prepare(
      `INSERT INTO receipt_lines (id,receipt_id,po_line_id,item_id,quantity,accepted_quantity,rejected_quantity,unit_cost_cents,batch_code)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run("grl_1", "grn_1", "pol_po_3_it_carton", "it_carton", 300, 300, 0, 3200, "CARTON-DEC-26");
    addLedger(db, {
      itemId: "it_carton", warehouseId: "wh_rm_pune", binId: "bin_p1", quantity: 300,
      type: "receipt", actorId: "usr_wh", note: "GRN-2026-0104 · PO-2026-0003",
      referenceType: "goods_receipt", referenceId: "grn_1", createdAt: "2026-12-10T10:20:00.000Z",
      unitCostCents: 3200
    });

    // ---------- BOMs ----------
    const boms = [
      {
        id: "bom_pump", number: "BOM-PUMP-100", item: "it_pump", name: "HydraFlow P-100 · Standard",
        version: "bomv_pump_1", lines: [
          ["it_steel", 2.4, 2], ["it_plastic", 0.8, 1], ["it_bearing", 2, 0],
          ["it_seal", 1, 0], ["it_pcb", 1, 0], ["it_carton", 1, 0], ["it_label", 2, 0]
        ]
      },
      {
        id: "bom_valve", number: "BOM-VALVE-020", item: "it_valve", name: "PrecisionFlow V-20 · Standard",
        version: "bomv_valve_1", lines: [
          ["it_alu", 1.2, 2], ["it_copper", 0.3, 1], ["it_seal", 2, 0],
          ["it_carton", 1, 0], ["it_label", 1, 0]
        ]
      },
      {
        id: "bom_motor", number: "BOM-MOTOR-007", item: "it_motor", name: "AeroDrive M-7 · Servo",
        version: "bomv_motor_1", lines: [
          ["it_copper", 2.5, 3], ["it_steel", 1.8, 2], ["it_pcb", 2, 0],
          ["it_bearing", 2, 0], ["it_carton", 1, 0], ["it_label", 1, 0]
        ]
      }
    ];
    for (const b of boms) {
      db.prepare(
        "INSERT INTO bom_headers (id,bom_number,item_id,name,status,current_version,created_by) VALUES (?,?,?,?,?,?,?)"
      ).run(b.id, b.number, b.item, b.name, "active", 1, "usr_planner");
      db.prepare(
        "INSERT INTO bom_versions (id,bom_id,version,status,yield_quantity,effective_from) VALUES (?,?,?,?,?,?)"
      ).run(b.version, b.id, 1, "active", 1, "2026-10-01");
      for (const [item, qty, scrap] of b.lines) {
        db.prepare(
          "INSERT INTO bom_lines (id,bom_version_id,component_item_id,quantity_per,scrap_percent,unit_id) VALUES (?,?,?,?,?,?)"
        ).run(`boml_${b.id}_${item}`, b.version, item, qty, scrap, "unit_ea");
      }
    }

    // ---------- Work orders, batches, reservations ----------
    const workOrders = [
      ["wo_1", "WO-2026-0101", "bomv_pump_1", "it_pump", 20, 20, "completed", "high"],
      ["wo_2", "WO-2026-0102", "bomv_pump_1", "it_pump", 40, 0, "reserved", "normal"],
      ["wo_3", "WO-2026-0103", "bomv_valve_1", "it_valve", 30, 0, "planned", "normal"],
      ["wo_4", "WO-2026-0104", "bomv_motor_1", "it_motor", 10, 10, "in_progress", "urgent"],
      ["wo_5", "WO-2026-0105", "bomv_valve_1", "it_valve", 15, 15, "on_hold", "low"]
    ];
    for (const [id, number, bomVersion, item, planned, produced, status, priority] of workOrders) {
      db.prepare(
        `INSERT INTO work_orders
         (id,wo_number,bom_version_id,item_id,quantity_planned,quantity_produced,warehouse_id,component_warehouse_id,status,priority,planned_start,planned_end,created_by,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        id, number, bomVersion, item, planned, produced, "wh_fg_pune", "wh_rm_pune", status, priority,
        "2026-12-15", "2026-12-22", "usr_planner",
        id === "wo_1" ? "2026-11-20T08:00:00.000Z" : "2026-12-08T08:00:00.000Z"
      );
    }

    // Completed pump batch with consumption and quality pass
    db.prepare(
      `INSERT INTO production_batches (id,batch_number,work_order_id,item_id,quantity,warehouse_id,status,produced_at)
       VALUES (?,?,?,?,?,?,?,?)`
    ).run("batch_1", "BATCH-2026-1101", "wo_1", "it_pump", 20, "wh_fg_pune", "released", "2026-11-24T16:20:00.000Z");
    const pumpComponents: Array<[string, number]> = [
      ["it_steel", 48], ["it_plastic", 16], ["it_bearing", 40], ["it_seal", 20],
      ["it_pcb", 20], ["it_carton", 20], ["it_label", 40]
    ];
    for (const [item, qty] of pumpComponents) {
      db.prepare(
        "INSERT INTO batch_components (id,batch_id,item_id,quantity) VALUES (?,?,?,?)"
      ).run(`bc_1_${item}`, "batch_1", item, qty);
      const bin = item.startsWith("it_carton") || item === "it_label" ? "bin_p1" : "bin_a1";
      addLedger(db, {
        itemId: item, warehouseId: "wh_rm_pune", binId: bin, quantity: -qty,
        type: "issue", actorId: "usr_wh", note: "Consumed for WO-2026-0101",
        referenceType: "work_order", referenceId: "wo_1", createdAt: "2026-11-24T14:00:00.000Z"
      });
    }
    addLedger(db, {
      itemId: "it_pump", warehouseId: "wh_fg_pune", binId: "bin_f1", quantity: 20,
      type: "production_output", actorId: "usr_wh", note: "Output · BATCH-2026-1101",
      referenceType: "production_batch", referenceId: "batch_1", batchId: "batch_1",
      createdAt: "2026-11-24T16:20:00.000Z"
    });
    db.prepare(
      `INSERT INTO quality_inspections (id,inspection_number,batch_id,work_order_id,item_id,status,inspector_id,sample_size,defects,notes,decided_at,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run("qi_1", "QI-2026-0311", "batch_1", "wo_1", "it_pump", "passed", "usr_quality", 20, 0, "All dimensional and pressure checks passed", "2026-11-25T09:10:00.000Z", "2026-11-24T17:00:00.000Z");

    // Reserved pump WO (active reservations)
    const pumpBomLines: Array<[string, number, number]> = [
      ["it_steel", 2.4, 2], ["it_plastic", 0.8, 1], ["it_bearing", 2, 0],
      ["it_seal", 1, 0], ["it_pcb", 1, 0], ["it_carton", 1, 0], ["it_label", 2, 0]
    ];
    for (const [item, per, scrap] of pumpBomLines) {
      const qty = Math.round(40 * per * (1 + scrap / 100) * 1000) / 1000;
      db.prepare(
        "INSERT INTO stock_reservations (id,item_id,warehouse_id,work_order_id,quantity,status) VALUES (?,?,?,?,?,?)"
      ).run(`res_wo2_${item}`, item, "wh_rm_pune", "wo_2", qty, "active");
    }

    // In-progress motor batch: consumed components + quality hold
    db.prepare(
      `INSERT INTO production_batches (id,batch_number,work_order_id,item_id,quantity,warehouse_id,status,produced_at)
       VALUES (?,?,?,?,?,?,?,?)`
    ).run("batch_2", "BATCH-2026-1204", "wo_4", "it_motor", 10, "wh_fg_pune", "quality_hold", "2026-12-12T13:45:00.000Z");
    const motorConsumption: Array<[string, number]> = [
      ["it_copper", 25], ["it_steel", 18], ["it_pcb", 20], ["it_bearing", 20], ["it_carton", 10], ["it_label", 10]
    ];
    for (const [item, qty] of motorConsumption) {
      db.prepare(
        "INSERT INTO batch_components (id,batch_id,item_id,quantity) VALUES (?,?,?,?)"
      ).run(`bc_2_${item}`, "batch_2", item, qty);
      const bin = item === "it_carton" || item === "it_label" ? "bin_p1" : "bin_b1";
      addLedger(db, {
        itemId: item, warehouseId: "wh_rm_pune", binId: bin, quantity: -qty,
        type: "issue", actorId: "usr_wh", note: "Consumed for WO-2026-0104",
        referenceType: "work_order", referenceId: "wo_4", createdAt: "2026-12-12T11:30:00.000Z"
      });
    }
    addLedger(db, {
      itemId: "it_motor", warehouseId: "wh_fg_pune", binId: "bin_f1", quantity: 10,
      type: "production_output", actorId: "usr_wh", note: "Output · BATCH-2026-1204",
      referenceType: "production_batch", referenceId: "batch_2", batchId: "batch_2",
      createdAt: "2026-12-12T13:45:00.000Z"
    });
    db.prepare(
      `INSERT INTO quality_inspections (id,inspection_number,batch_id,work_order_id,item_id,status,inspector_id,sample_size,defects,notes,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`
    ).run("qi_2", "QI-2026-0320", "batch_2", "wo_4", "it_motor", "pending", null, 10, 0, "Awaiting final torque and thermal test", "2026-12-12T14:10:00.000Z");

    // On-hold rejected batch
    db.prepare(
      `INSERT INTO production_batches (id,batch_number,work_order_id,item_id,quantity,warehouse_id,status,produced_at)
       VALUES (?,?,?,?,?,?,?,?)`
    ).run("batch_3", "BATCH-2026-1118", "wo_5", "it_valve", 15, "wh_fg_pune", "rejected", "2026-11-18T10:00:00.000Z");
    db.prepare(
      `INSERT INTO quality_inspections (id,inspection_number,batch_id,work_order_id,item_id,status,inspector_id,sample_size,defects,notes,decided_at,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run("qi_3", "QI-2026-0298", "batch_3", "wo_5", "it_valve", "failed", "usr_quality", 15, 3, "Seal seating defect on sample set; batch quarantined", "2026-11-19T09:00:00.000Z", "2026-11-18T11:00:00.000Z");

    // ---------- Dispatch ----------
    db.prepare(
      `INSERT INTO dispatch_orders (id,dispatch_number,warehouse_id,customer_name,destination,status,carrier,tracking_number,idempotency_key,created_by,created_at,dispatched_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run("dsp_1", "DSP-2026-0201", "wh_fg_pune", "Vertex Industrial Systems", "Bengaluru, KA", "dispatched", "BlueDart Surface", "BD-8891-4410", "seed-dsp-1", "usr_wh", "2026-11-26T10:00:00.000Z", "2026-11-26T15:30:00.000Z");
    db.prepare(
      "INSERT INTO dispatch_lines (id,dispatch_id,item_id,batch_id,quantity,unit_price_cents) VALUES (?,?,?,?,?,?)"
    ).run("dsl_1", "dsp_1", "it_pump", "batch_1", 5, 189_000);
    addLedger(db, {
      itemId: "it_pump", warehouseId: "wh_fg_pune", binId: "bin_f2", quantity: -5,
      type: "dispatch", actorId: "usr_wh", note: "Dispatched · DSP-2026-0201",
      referenceType: "dispatch_order", referenceId: "dsp_1", batchId: "batch_1",
      createdAt: "2026-11-26T15:30:00.000Z"
    });

    db.prepare(
      `INSERT INTO dispatch_orders (id,dispatch_number,warehouse_id,customer_name,destination,status,carrier,tracking_number,idempotency_key,created_by,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`
    ).run("dsp_2", "DSP-2026-0214", "wh_fg_pune", "Northstar Automation", "Pune, MH", "ready", "VRL Logistics", null, "seed-dsp-2", "usr_wh", "2026-12-13T09:20:00.000Z");
    db.prepare(
      "INSERT INTO dispatch_lines (id,dispatch_id,item_id,batch_id,quantity,unit_price_cents) VALUES (?,?,?,?,?,?)"
    ).run("dsl_2", "dsp_2", "it_pump", "batch_1", 8, 189_000);

    // ---------- Integration + notifications + scan ----------
    db.prepare(
      `INSERT INTO integration_events (id,provider,external_id,event_type,status,payload,created_at)
       VALUES (?,?,?,?,?,?,?)`
    ).run("evt_1", "supplier_portal", "atlas-ack-8891", "purchase_order.acknowledged", "processed", JSON.stringify({ po: "PO-2026-0001" }), "2026-12-05T08:20:00.000Z");
    db.prepare(
      `INSERT INTO integration_events (id,provider,external_id,event_type,status,payload,created_at)
       VALUES (?,?,?,?,?,?,?)`
    ).run("evt_2", "shipping_sandbox", "ship-77812", "shipment.in_transit", "processed", JSON.stringify({ dispatch: "DSP-2026-0201" }), "2026-11-27T06:40:00.000Z");
    db.prepare(
      "INSERT INTO notifications (id,recipient,channel,subject,body,created_at) VALUES (?,?,?,?,?,?)"
    ).run("ntf_1", "procurement@supplysphere.test", "email", "PO-2026-0002 awaiting approval", "Precision Components purchase order is above the procurement approval limit.", "2026-12-09T11:41:00.000Z");
    db.prepare(
      "INSERT INTO notifications (id,recipient,channel,subject,body,created_at) VALUES (?,?,?,?,?,?)"
    ).run("ntf_2", "quality@supplysphere.test", "email", "Inspection QI-2026-0320 pending", "AeroDrive M-7 batch BATCH-2026-1204 is in quality hold.", "2026-12-12T14:11:00.000Z");
    db.prepare(
      "INSERT INTO scan_events (id,code,scan_type,reference_id,actor_id,created_at) VALUES (?,?,?,?,?,?)"
    ).run("scan_1", "BATCH-2026-1101", "production_output", "batch_1", "usr_wh", "2026-11-24T16:20:00.000Z");

    // ---------- Audit trail ----------
    addAudit(db, "usr_proc", "purchase_order.created", "purchase_order", "po_1", { poNumber: "PO-2026-0001", totalCents: 5_015_000 }, "2026-12-04T09:15:00.000Z");
    addAudit(db, "usr_finance", "purchase_order.approved", "purchase_order", "po_1", { status: "sent" }, "2026-12-04T10:00:00.000Z");
    addAudit(db, "usr_wh", "goods_receipt.posted", "goods_receipt", "grn_1", { receiptNumber: "GRN-2026-0104", quantity: 300 }, "2026-12-10T10:20:00.000Z");
    addAudit(db, "usr_planner", "work_order.created", "work_order", "wo_2", { woNumber: "WO-2026-0102", quantity: 40 }, "2026-12-08T08:00:00.000Z");
    addAudit(db, "usr_wh", "work_order.material_reserved", "work_order", "wo_2", { status: "reserved" }, "2026-12-08T08:30:00.000Z");
    addAudit(db, "usr_quality", "quality_inspection.passed", "quality_inspection", "qi_1", { batch: "BATCH-2026-1101", result: "passed" }, "2026-11-25T09:10:00.000Z");
    addAudit(db, "usr_wh", "dispatch.dispatched", "dispatch_order", "dsp_1", { dispatchNumber: "DSP-2026-0201", quantity: 5 }, "2026-11-26T15:30:00.000Z");

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
