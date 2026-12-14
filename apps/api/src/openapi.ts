const errorResponse = {
  description: "Error",
  content: {
    "application/json": {
      schema: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: { code: { type: "string" }, message: { type: "string" }, details: {} }
          },
          requestId: { type: "string" }
        }
      }
    }
  }
};

const listResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: { type: "object", properties: { data: { type: "array", items: { type: "object" } }, meta: { type: "object" } } } } }
});

const path = (summary: string, tag: string, extra: Record<string, unknown> = {}) => ({
  get: {
    summary,
    tags: [tag],
    security: [{ bearerAuth: [] }],
    responses: { "200": listResponse("Successful response"), "401": errorResponse, "403": errorResponse },
    ...extra
  }
});

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "SupplySphere Operations API",
    version: "1.0.0",
    description:
      "Procurement, warehouse, production planning, quality and dispatch API. All business rules are enforced server-side. Authentication: JWT bearer tokens obtained from /api/v1/auth/login."
  },
  servers: [{ url: "http://localhost:4000/api/v1", description: "Local development" }],
  tags: [
    { name: "Auth" }, { name: "Suppliers" }, { name: "Purchase orders" }, { name: "Goods receipts" },
    { name: "Inventory" }, { name: "Warehouses & items" }, { name: "BOM" }, { name: "Work orders" },
    { name: "Quality" }, { name: "Dispatch" }, { name: "Analytics" }, { name: "Dashboard" },
    { name: "Audit" }, { name: "Integrations" }, { name: "Webhooks" }, { name: "Admin" }
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" }
    },
    schemas: {
      Error: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: { code: { type: "string" }, message: { type: "string" }, details: {} }
          },
          requestId: { type: "string" }
        }
      }
    }
  },
  paths: {
    "/auth/login": {
      post: {
        summary: "Sign in and receive access and refresh tokens",
        tags: ["Auth"],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: { email: { type: "string", format: "email" }, password: { type: "string" } }
              }
            }
          }
        },
        responses: { "200": { description: "Authenticated" }, "401": errorResponse }
      }
    },
    "/auth/me": { get: { summary: "Current user profile", tags: ["Auth"], security: [{ bearerAuth: [] }], responses: { "200": { description: "Profile" }, "401": errorResponse } } },
    "/suppliers": {
      get: path("List suppliers with spend and open order metrics", "Suppliers", {
        parameters: [{ name: "search", in: "query", schema: { type: "string" } }, { name: "status", in: "query", schema: { type: "string" } }]
      }),
      post: {
        summary: "Create a supplier",
        tags: ["Suppliers"],
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/SupplierInput" } } } },
        responses: { "201": { description: "Created" }, "400": errorResponse, "409": errorResponse }
      }
    },
    "/purchase-orders": {
      get: path("List purchase orders (supplier and warehouse scoped)", "Purchase orders", {
        parameters: [
          { name: "status", in: "query", schema: { type: "string" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "pageSize", in: "query", schema: { type: "integer", maximum: 100 } }
        ]
      }),
      post: {
        summary: "Create a purchase order with server-computed totals",
        tags: ["Purchase orders"],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["supplierId", "warehouseId", "lines"],
                properties: {
                  supplierId: { type: "string" }, warehouseId: { type: "string" },
                  expectedDate: { type: "string", format: "date" }, notes: { type: "string" },
                  submit: { type: "boolean" },
                  lines: { type: "array", items: { type: "object", required: ["itemId", "quantity", "unitPriceCents"], properties: { itemId: { type: "string" }, quantity: { type: "number" }, unitPriceCents: { type: "integer" }, taxRate: { type: "number" } } } }
                }
              }
            }
          }
        },
        responses: { "201": { description: "Created" }, "400": errorResponse, "403": errorResponse }
      }
    },
    "/purchase-orders/{id}/approve": {
      post: {
        summary: "Approve a purchase order within the actor's approval limit",
        tags: ["Purchase orders"],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Approved" }, "403": errorResponse, "409": errorResponse }
      }
    },
    "/goods-receipts": {
      get: path("List goods receipts", "Goods receipts"),
      post: {
        summary: "Post a goods receipt (requires Idempotency-Key)",
        tags: ["Goods receipts"],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", minLength: 8, maxLength: 100 } }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["poId", "lines"], properties: { poId: { type: "string" }, binId: { type: "string" }, notes: { type: "string" }, lines: { type: "array", items: { type: "object", required: ["poLineId", "quantity"], properties: { poLineId: { type: "string" }, quantity: { type: "number" }, acceptedQuantity: { type: "number" }, rejectedQuantity: { type: "number" } } } } } } } } },
        responses: { "201": { description: "Posted" }, "409": errorResponse, "422": errorResponse }
      }
    },
    "/inventory/balances": { get: { summary: "Stock on hand, reservations and availability by item and warehouse", tags: ["Inventory"], security: [{ bearerAuth: [] }], responses: { "200": { description: "Balances" } } } },
    "/inventory/ledger": { get: path("Immutable stock ledger with running balance", "Inventory", { parameters: [{ name: "itemId", in: "query", schema: { type: "string" } }, { name: "movementType", in: "query", schema: { type: "string" } }] }) },
    "/inventory/adjustments": {
      post: {
        summary: "Post an audited stock adjustment",
        tags: ["Inventory"],
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["itemId", "warehouseId", "quantity", "reason"], properties: { itemId: { type: "string" }, warehouseId: { type: "string" }, binId: { type: "string" }, quantity: { type: "number" }, reason: { type: "string" } } } } } },
        responses: { "201": { description: "Adjusted" }, "403": errorResponse, "422": errorResponse }
      }
    },
    "/items": { get: path("List items and units of measure", "Warehouses & items"), post: { summary: "Create item", tags: ["Warehouses & items"], security: [{ bearerAuth: [] }], responses: { "201": { description: "Created" } } } },
    "/warehouses": { get: path("List warehouses with bin and stock counts", "Warehouses & items") },
    "/boms": {
      get: path("List bills of materials", "BOM"),
      post: {
        summary: "Create a BOM with an active version",
        tags: ["BOM"],
        security: [{ bearerAuth: [] }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["itemId", "name", "lines"], properties: { itemId: { type: "string" }, name: { type: "string" }, yieldQuantity: { type: "number" }, lines: { type: "array", items: { type: "object", required: ["componentItemId", "quantityPer", "unitId"], properties: { componentItemId: { type: "string" }, quantityPer: { type: "number" }, scrapPercent: { type: "number" }, unitId: { type: "string" } } } } } } } } },
        responses: { "201": { description: "Created" }, "422": errorResponse }
      }
    },
    "/work-orders": {
      get: path("List work orders", "Work orders", { parameters: [{ name: "status", in: "query", schema: { type: "string" } }] }),
      post: { summary: "Plan a work order from an active BOM version", tags: ["Work orders"], security: [{ bearerAuth: [] }], responses: { "201": { description: "Created" }, "422": errorResponse } }
    },
    "/work-orders/{id}/reserve": {
      post: {
        summary: "Reserve all materials atomically; fails without partial reservations",
        tags: ["Work orders"],
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Reserved" }, "409": { description: "INSUFFICIENT_MATERIAL with shortages", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } } }
      }
    },
    "/work-orders/{id}/consume": { post: { summary: "Consume reserved material into the stock ledger", tags: ["Work orders"], security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Consumed" }, "409": errorResponse } } },
    "/work-orders/{id}/output": { post: { summary: "Receive output into a quality-held production batch", tags: ["Work orders"], security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "201": { description: "Batch created" }, "409": errorResponse } } },
    "/quality-inspections": { get: path("List quality inspections", "Quality", { parameters: [{ name: "status", in: "query", schema: { type: "string" } }] }) },
    "/quality-inspections/{id}/decide": { post: { summary: "Pass, fail or hold a production batch", tags: ["Quality"], security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Decided" }, "403": errorResponse, "409": errorResponse } } },
    "/dispatch-orders": { get: path("List dispatch orders", "Dispatch"), post: { summary: "Create a dispatch from quality-released batches", tags: ["Dispatch"], security: [{ bearerAuth: [] }], responses: { "201": { description: "Ready" }, "422": errorResponse } } },
    "/dispatch-orders/{id}/dispatch": { post: { summary: "Dispatch batches with stock ledger traceability (Idempotency-Key)", tags: ["Dispatch"], security: [{ bearerAuth: [] }], parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }, { name: "Idempotency-Key", in: "header", required: true, schema: { type: "string" } }], responses: { "200": { description: "Dispatched" }, "409": errorResponse } } },
    "/analytics/operations": { get: { summary: "Supplier performance, inventory aging, yield, fulfillment and downtime", tags: ["Analytics"], security: [{ bearerAuth: [] }], responses: { "200": { description: "Analytics with source metadata" } } } },
    "/analytics/mrp": { get: { summary: "Material requirement plan for open work orders", tags: ["Analytics"], security: [{ bearerAuth: [] }], responses: { "200": { description: "MRP plan" } } } },
    "/dashboard": { get: { summary: "Executive dashboard aggregates", tags: ["Dashboard"], security: [{ bearerAuth: [] }], responses: { "200": { description: "Dashboard" } } } },
    "/audit-logs": { get: path("Append-only audit trail", "Audit") },
    "/integrations/export": { get: { summary: "Export inventory or suppliers as CSV", tags: ["Integrations"], security: [{ bearerAuth: [] }], parameters: [{ name: "entity", in: "query", schema: { type: "string", enum: ["inventory", "suppliers"] } }], responses: { "200": { description: "CSV" } } } },
    "/integrations/import": { post: { summary: "Validated CSV import", tags: ["Integrations"], security: [{ bearerAuth: [] }], responses: { "201": { description: "Imported" }, "400": errorResponse } } },
    "/integrations/scan": { post: { summary: "Resolve barcode/QR scan to a domain record", tags: ["Integrations"], security: [{ bearerAuth: [] }], responses: { "201": { description: "Scanned" }, "404": errorResponse } } },
    "/webhooks/supplier": { post: { summary: "Signed supplier event webhook", tags: ["Webhooks"], parameters: [{ name: "x-supplysphere-signature", in: "header", required: true, schema: { type: "string" } }], responses: { "201": { description: "Processed" }, "200": { description: "Duplicate" }, "401": errorResponse } } },
    "/webhooks/shipping": { post: { summary: "Signed shipping sandbox webhook", tags: ["Webhooks"], parameters: [{ name: "x-supplysphere-signature", in: "header", required: true, schema: { type: "string" } }], responses: { "201": { description: "Processed" }, "401": errorResponse } } },
    "/admin/users": { get: { summary: "List users (admin only)", tags: ["Admin"], security: [{ bearerAuth: [] }], responses: { "200": { description: "Users" }, "403": errorResponse } } }
  }
} as const;
