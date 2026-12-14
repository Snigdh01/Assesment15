# SupplySphere API reference

Base URL (local): `http://localhost:4000/api/v1`
Interactive docs: `http://localhost:4000/docs`
OpenAPI JSON: `http://localhost:4000/api/openapi.json`
Route index: `GET /api/v1`

All requests and responses are JSON. Authenticated endpoints require:

```
Authorization: Bearer <accessToken>
```

Every response includes `x-request-id`.

## Response envelopes

Success:

```json
{
  "data": { },
  "meta": { "requestId": "req_ab12…", "timestamp": "2026-12-14T09:00:00.000Z" },
  "error": null
}
```

List endpoints add `meta.total`, `meta.page`, `meta.pageSize` where paginated.

Error:

```json
{
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request body is invalid",
    "details": [{ "path": "quantity", "message": "Expected number, received string" }]
  },
  "meta": { "requestId": "req_ab12…" }
}
```

### Error codes

| Code | HTTP | Meaning |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Zod validation failed |
| `UNAUTHORIZED` | 401 | Missing/invalid/expired token |
| `FORBIDDEN` | 403 | Role or resource scope denied |
| `NOT_FOUND` | 404 | Entity does not exist |
| `CONFLICT` | 409 | Duplicate/blocked operation |
| `INVALID_STATE` | 409 | Illegal lifecycle transition |
| `INSUFFICIENT_MATERIAL` | 409 | Reservation cannot be satisfied in full |
| `NEGATIVE_STOCK` | 409 | Operation would make stock negative |
| `IDEMPOTENCY_CONFLICT` | 409 | Same key, different payload |
| `INTERNAL_ERROR` | 500 | Unexpected failure |

## Authentication

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| POST | `/auth/login` | public | Email + password → access/refresh tokens and user profile |
| POST | `/auth/refresh` | public | Rotate refresh token, return a new access token |
| POST | `/auth/logout` | authenticated | Revoke the supplied refresh token |
| GET | `/auth/me` | authenticated | Current user, role and scope |
| POST | `/auth/register` | public | Supplier self-registration (creates supplier account) |
| POST | `/auth/staff` | admin | Create staff users with roles and limits |

Login body:

```json
{ "email": "planner@supplysphere.test", "password": "Planner@12345" }
```

Login response: `data.tokens.accessToken`, `data.tokens.refreshToken`, `data.user`.

## Suppliers

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/suppliers` | procurement, admin, finance | List/filter suppliers (supplier role sees only itself) |
| GET | `/suppliers/:id` | procurement, admin, finance, supplier (self) | Supplier detail with items and POs |
| POST | `/suppliers` | procurement, admin | Create a supplier |
| PATCH | `/suppliers/:id` | procurement, admin | Update profile, terms, rating or status |

Query filters: `q`, `status`, `category`.

## Catalog

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/items` | authenticated | Item master with stock context |
| POST | `/items` | procurement, admin, planner | Create item |
| GET | `/warehouses` | authenticated | Warehouses with bins |
| GET | `/warehouses/:id/bins` | authenticated | Bins for a warehouse |
| POST | `/warehouses` | admin | Create warehouse |
| POST | `/warehouses/:id/bins` | warehouse, admin | Create bin |

## Purchase orders

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/purchase-orders` | authenticated (scoped) | List with supplier, totals and status |
| GET | `/purchase-orders/:id` | authenticated (scoped) | Detail with lines, receipts and history |
| POST | `/purchase-orders` | procurement, admin | Create draft with server-computed totals |
| POST | `/purchase-orders/:id/submit` | procurement, admin | `draft → pending_approval` |
| POST | `/purchase-orders/:id/approve` | finance, admin (within limit) | Approve and record approver |
| POST | `/purchase-orders/:id/send` | procurement, admin | `approved → sent` |
| POST | `/purchase-orders/:id/acknowledge` | supplier (own), procurement, admin | Supplier acknowledgement |
| POST | `/purchase-orders/:id/cancel` | procurement, admin | Cancel with reason |

Create body:

```json
{
  "supplierId": "sup_atlas",
  "warehouseId": "wh_rm_pune",
  "expectedDate": "2026-12-30",
  "notes": "December replenishment",
  "lines": [
    { "itemId": "it_steel", "quantity": 500, "unitPriceCents": 4250, "taxRate": 0.18 }
  ]
}
```

Totals are always computed server-side: `lineTotal = qty × unitPrice`, `tax = lineTotal × taxRate`, `total = subtotal + tax`.

Approval rule: if `total_cents > APPROVAL_THRESHOLD_CENTS` (default ₹2,500) a `finance_officer` or `admin` must approve, and `user.approval_limit_cents` must cover the total.

## Goods receipts

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/goods-receipts` | warehouse, procurement, admin, finance | List receipts |
| GET | `/goods-receipts/:id` | warehouse, procurement, admin, finance | Receipt detail |
| POST | `/goods-receipts` | warehouse, admin | Post a receipt |

Headers: `Idempotency-Key: <uuid>` **required**.

Body:

```json
{
  "poId": "po_…",
  "warehouseId": "wh_rm_pune",
  "notes": "Dock 2",
  "lines": [
    { "poLineId": "pol_…", "quantity": 200, "acceptedQuantity": 198, "rejectedQuantity": 2, "batchCode": "STEEL-2026-12" }
  ]
}
```

Rules:
- `Idempotency-Key` replay returns the original `201` response.
- Reusing the key with a different payload returns `409 IDEMPOTENCY_CONFLICT`.
- Over-receipt beyond the outstanding PO quantity is rejected.
- Accepted quantity writes a `receipt` ledger row; PO status becomes `partially_received` or `received`.

## Inventory

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/inventory/balances` | authenticated | On-hand/reserved/available by item and warehouse |
| GET | `/inventory/batches` | authenticated | Batch availability (`status`, `warehouseId`) |
| GET | `/inventory/summary` | authenticated | Valuation and low-stock KPIs |
| GET | `/inventory/ledger` | authenticated | Append-only ledger with filters |
| POST | `/inventory/adjustments` | warehouse, admin | Manual adjustment with reason |

Adjustment body:

```json
{ "itemId": "it_steel", "warehouseId": "wh_rm_pune", "quantity": -12, "reason": "Cycle count variance" }
```

Negative resulting stock returns `409 NEGATIVE_STOCK`.

## Bills of materials

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/boms` | authenticated | BOM headers with active version and cost |
| GET | `/boms/:id` | authenticated | BOM with versions and lines |
| POST | `/boms` | planner, admin | Create BOM with initial active version |
| POST | `/boms/:id/versions` | planner, admin | Add a new version |
| GET | `/boms/:id/availability` | authenticated | Component availability for a build |

Line payload: `componentItemId`, `quantityPer`, `scrapPercent`, `unitId`.

## Work orders

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/work-orders` | authenticated | List with status, priority, progress |
| GET | `/work-orders/:id` | authenticated | Detail with reservations, batches, consumption |
| POST | `/work-orders` | planner, admin | Create work order |
| POST | `/work-orders/:id/reserve` | planner, admin, warehouse | **Atomic** reservation of all components |
| POST | `/work-orders/:id/release` | planner, admin | `reserved → released` |
| POST | `/work-orders/:id/consume` | planner, warehouse, admin | Consume reserved materials into the build |
| POST | `/work-orders/:id/output` | planner, warehouse, admin | Record produced batch |
| POST | `/work-orders/:id/hold` | planner, quality, admin | Put on hold with reason |
| POST | `/work-orders/:id/cancel` | planner, admin | Cancel and release reservations |
| GET | `/work-orders/:id/traceability` | authenticated | Raw batch → finished batch → dispatch chain |

Reservation failure example:

```json
{
  "data": null,
  "error": {
    "code": "INSUFFICIENT_MATERIAL",
    "message": "Cannot reserve RM-STEEL-01: required 120, available 40",
    "details": [{ "itemId": "it_steel", "sku": "RM-STEEL-01", "required": 120, "available": 40, "shortfall": 80 }]
  }
}
```

## Quality inspections

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/quality-inspections` | authenticated | Queue with batch/work-order context |
| GET | `/quality-inspections/:id` | authenticated | Inspection detail |
| POST | `/quality-inspections/:id/decide` | quality, admin | Pass / fail / hold a batch |

Body:

```json
{ "decision": "passed", "sampleSize": 10, "defects": 0, "notes": "Visual + dimensional OK" }
```

A `passed` decision releases the batch (`production_batches.status = released`), enabling dispatch.

## Dispatch

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/dispatch-orders` | authenticated | List dispatch orders |
| GET | `/dispatch-orders/:id` | authenticated | Detail with lines and tracking |
| POST | `/dispatch-orders` | warehouse, admin | Create draft using released batches |
| POST | `/dispatch-orders/:id/dispatch` | warehouse, admin | Ship (idempotency key required) |
| POST | `/dispatch-orders/:id/delivered` | warehouse, admin | Confirm proof of delivery |

Only `released` batches are accepted. Dispatch writes a negative `dispatch` ledger row and moves batches to `dispatched`.

## Dashboard, analytics and planning

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/dashboard` | authenticated | KPIs, recent activity, low stock, upcoming work |
| GET | `/analytics/operations` | authenticated | Fulfilment, suppliers, quality, inventory, downtime |
| GET | `/analytics/mrp` | planner, procurement, admin | MRP plan (proxies Python service, with fallback) |
| POST | `/analytics/mrp` | planner, procurement, admin | MRP against a supplied snapshot |

Analytics responses include `meta.source` — `python-service` or `fallback` — so the UI can disclose degradation.

### Python service

`services/planning-analytics` exposes:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Liveness |
| POST | `/mrp` | BOM explosion, shortages, capacity, suggested POs |
| POST | `/analytics/operations` | Aggregated operational metrics |

Both are protected by `X-Internal-Token: <INTERNAL_SERVICE_TOKEN>` and validated with Pydantic.

## Audit

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/audit-logs` | admin, finance, quality | Paginated audit trail (`page`, `pageSize`, `entityType`, `actorId`, `action`) |

## Admin

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/admin/users` | admin | List users and scope |
| PATCH | `/admin/users/:id/status` | admin | Activate/suspend a user |
| GET | `/admin/integrations` | admin | Integration and channel status |

## Integrations

| Method | Path | Roles | Purpose |
| --- | --- | --- | --- |
| GET | `/integrations/events` | admin, procurement, warehouse | Webhook, notification and scan feed |
| GET | `/integrations/export?entity=inventory\|purchase-orders` | admin, procurement, warehouse | CSV export |
| POST | `/integrations/import` | warehouse, admin | CSV import of item/opening balances |
| POST | `/integrations/scan` | warehouse, quality, admin | Barcode/QR scan simulator |

Webhooks:

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/webhooks/supplier` | HMAC `x-supplysphere-signature` | Supplier PO acknowledgement/ASN |
| POST | `/webhooks/shipping` | HMAC signature | Carrier tracking updates |

Webhook body is signed as `HMAC-SHA256(rawBody, SUPPLIER_WEBHOOK_SECRET)` (hex). Duplicate `provider + externalId` is recorded as `duplicate` and returns `200`.

## Idempotency

Goods receipts and dispatches require `Idempotency-Key`. The key is stored with a hash of the request body and the original status/response.

- Same key + same body → original response, `replayed: true`.
- Same key + different body → `409 IDEMPOTENCY_CONFLICT`.
- Missing key on a required endpoint → `400 VALIDATION_ERROR`.

## Rate limiting

Representative limits (per IP/user):

- Login: 10 requests / 5 minutes.
- Write endpoints: 120 requests / minute.
- Webhooks: 300 requests / minute.

Exceeding a limit returns `429 RATE_LIMITED`.

## CORS and security headers

`helmet` sets `X-Content-Type-Options`, frame protection and referrer policy. CORS allows `CORS_ORIGIN` (default `http://localhost:3000`) with credentials disabled and bearer auth.
