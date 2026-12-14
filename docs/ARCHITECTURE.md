# SupplySphere architecture

## 1. Context

SupplySphere is a manufacturing operations platform. Six operational roles plus an administrator collaborate across procurement, warehousing, production, quality and dispatch. The system is a conventional three-tier web application with a dedicated Python planning service.

```
Browser (Next.js console)
        │ HTTPS / JSON
        ▼
     Nginx
   ├── /            → Next.js web (3000)
   ├── /api/        → Express API (4000)
   └── /planning/   → FastAPI planning service (8001)
                         │
        ┌────────────────┴─────────────────┐
        ▼                                  ▼
  PostgreSQL 16 / Redis 7        Python MRP & analytics
  (production)                   (pure computation over snapshots)
```

The assessment demo substitutes embedded SQLite for PostgreSQL so it runs with zero external services. Redis is provisioned in Compose for session/cache workloads; the demo API does not require it.

## 2. Components

| Component | Responsibility |
| --- | --- |
| `apps/web` | Landing page, login, role-aware console, typed API client, all 15 modules. TanStack Query caches and invalidates server state. |
| `apps/api` | REST API under `/api/v1`. Owns validation, authentication, authorization, business rules, transactions, audit and integration endpoints. |
| `services/planning-analytics` | FastAPI endpoints for MRP explosion, shortage detection, capacity load and operations analytics. Pure functions over an input snapshot. |
| `database/postgres` | Production DDL, derived balance views, indexes and audit append-only trigger. |
| `deploy/nginx.conf` | Reverse proxy, security headers, API/web/planning routing. |
| `.github/workflows/ci.yml` | API/web/planning test and build jobs, Docker image builds, Compose validation and Playwright smoke. |

## 3. Request lifecycle

1. Nginx forwards the request to the API.
2. `requestContextMiddleware` assigns a request ID (`x-request-id`) and starts timing.
3. `requireAuth` verifies the JWT access token and loads the user, role, plant, supplier and warehouse scope.
4. Route-level Zod schemas validate body, query and params.
5. Service functions perform authorization checks and run SQL inside a transaction where needed.
6. Mutations write an audit row and, for idempotent endpoints, an idempotency record in the same transaction.
7. The response uses a consistent envelope and the request ID header.

## 4. Module map

```
Auth ─┬─ users, refresh_tokens
      ├─ login, refresh, logout, me, register (supplier), staff (admin)

Procurement ─┬─ suppliers, supplier_items
             ├─ purchase_orders, po_lines
             └─ approvals (role + amount limits)

Warehouse ─┬─ warehouses, bins, items, units
           ├─ goods_receipts, receipt_lines
           ├─ stock_ledger (append-only)
           ├─ stock_reservations
           └─ inventory balances / batches / adjustments

Production ─┬─ bom_headers, bom_versions, bom_lines
            ├─ work_orders
            ├─ work_order_consumptions
            ├─ production_batches, batch_components
            └─ quality_inspections

Dispatch ─┬─ dispatch_orders, dispatch_lines
          └─ carrier tracking + delivered confirmation

Platform ─┬─ audit_log
          ├─ idempotency_keys
          ├─ integration_events, scan_events, notifications
          └─ analytics / mrp / dashboard
```

## 5. Data flow — procure to dispatch

```
Supplier ──PO──▶ Procurement ──approve──▶ Finance (if > threshold)
                                             │
                                             ▼
                                        PO sent / acknowledged
                                             │
                       Goods receipt ◀───────┘  (idempotency key)
                             │
                             ▼
                    stock_ledger: receipt (+)
                             │
                             ▼
Work order ──reserve atomically──▶ stock_reservations (active)
                             │
                             ▼
                        consume components
                             │
                   stock_ledger: issue (−)
                             │
                             ▼
                   production output batch
                             │
                   stock_ledger: production_output (+)
                             │
                             ▼
                    quality inspection
                       │             │
                    released      rejected
                       │
                       ▼
                 dispatch order ──▶ stock_ledger: dispatch (−)
                       │
                       ▼
                 carrier / tracking / POD
```

## 6. Data model (ER)

```mermaid
erDiagram
  SUPPLIERS ||--o{ SUPPLIER_ITEMS : offers
  SUPPLIERS ||--o{ PURCHASE_ORDERS : receives
  SUPPLIERS ||--o{ USERS : scopes
  WAREHOUSES ||--o{ BINS : contains
  WAREHOUSES ||--o{ PURCHASE_ORDERS : delivers_to
  WAREHOUSES ||--o{ WORK_ORDERS : output
  WAREHOUSES ||--o{ WORK_ORDERS : components
  WAREHOUSES ||--o{ STOCK_LEDGER : records
  WAREHOUSES ||--o{ STOCK_RESERVATIONS : holds
  WAREHOUSES ||--o{ DISPATCH_ORDERS : ships_from
  ITEMS ||--o{ SUPPLIER_ITEMS : sourced
  ITEMS ||--o{ PO_LINES : ordered
  ITEMS ||--o{ BOM_LINES : component
  ITEMS ||--o{ STOCK_LEDGER : moves
  ITEMS ||--o{ STOCK_RESERVATIONS : reserved
  ITEMS ||--o{ PRODUCTION_BATCHES : produced
  UNITS ||--o{ ITEMS : unit
  UNITS ||--o{ BOM_LINES : unit
  PURCHASE_ORDERS ||--o{ PO_LINES : has
  PURCHASE_ORDERS ||--o{ GOODS_RECEIPTS : fulfilled_by
  GOODS_RECEIPTS ||--o{ RECEIPT_LINES : has
  PO_LINES ||--o{ RECEIPT_LINES : received
  BOM_HEADERS ||--o{ BOM_VERSIONS : versions
  BOM_VERSIONS ||--o{ BOM_LINES : contains
  BOM_VERSIONS ||--o{ WORK_ORDERS : builds
  WORK_ORDERS ||--o{ STOCK_RESERVATIONS : reserves
  WORK_ORDERS ||--o{ WORK_ORDER_CONSUMPTIONS : consumes
  WORK_ORDERS ||--o{ PRODUCTION_BATCHES : outputs
  PRODUCTION_BATCHES ||--o{ BATCH_COMPONENTS : composed_of
  PRODUCTION_BATCHES ||--o{ QUALITY_INSPECTIONS : inspected
  PRODUCTION_BATCHES ||--o{ DISPATCH_LINES : shipped
  DISPATCH_ORDERS ||--o{ DISPATCH_LINES : contains
  USERS ||--o{ REFRESH_TOKENS : owns
  USERS ||--o{ AUDIT_LOG : acts
```

### Integrity rules

- Quantities are `NUMERIC(18,3)`; money is integer paise (`BIGINT`).
- `stock_ledger` is the single source of truth; on-hand is `SUM(quantity)`.
- `stock_reservations` with status `active` are subtracted to get available.
- `production_batches.status` gates dispatch; only `released` batches are dispatchable.
- `audit_log` rejects `UPDATE`/`DELETE` through a trigger.
- Idempotency keys are unique per route; replayed requests return the original response, conflicting payloads return `409`.

## 7. Concurrency and the capstone

The capstone is **multiple production orders competing for limited raw material without over-allocation or ledger corruption**.

Implementation:

1. `reserveMaterials` opens `BEGIN IMMEDIATE` (SQLite write lock).
2. It loads the BOM version and each component requirement including scrap.
3. For each component it computes `on_hand − active_reservations` in the component warehouse.
4. If any line is short, it collects every shortfall and throws `INSUFFICIENT_MATERIAL` before writing anything.
5. Otherwise it inserts all reservations, sets the work order to `reserved`, bumps `version`, writes audit, and commits.

The same transaction discipline is used for receipts, consumption, output and dispatch. Every ledger write happens with the stock mutation that justified it.

## 8. Authentication & authorization

- Access JWT (15 min) + rotating refresh token (30 days) stored hashed.
- Roles: `admin`, `procurement_officer`, `supplier`, `warehouse_operator`, `production_planner`, `quality_inspector`, `finance_officer`.
- Coarse route guards (`requireRole`) plus resource checks:
  - Suppliers can only read their own supplier record and purchase orders.
  - Warehouse operators are scoped to their warehouse for receipts/dispatch.
  - Finance approval is required above `APPROVAL_THRESHOLD_CENTS` and within `approval_limit_cents`.
  - Quality decisions require `quality_inspector` or `admin`.
- Audit rows capture actor, action, entity, before/after JSON and request ID.

## 9. Error contract

```json
{
  "data": null,
  "error": { "code": "INSUFFICIENT_MATERIAL", "message": "Shortage on RM-STEEL-01", "details": [...] },
  "meta": { "requestId": "req_...", "timestamp": "..." }
}
```

Common codes: `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INVALID_STATE`, `INSUFFICIENT_MATERIAL`, `NEGATIVE_STOCK`, `IDEMPOTENCY_CONFLICT`, `RATE_LIMITED`, `INTERNAL_ERROR`.

## 10. Observability

- `/health` — liveness with uptime.
- `/ready` — database connectivity.
- `/metrics` — lightweight JSON counters (POs, work orders, ledger rows, memory, uptime).
- Every response carries `x-request-id`; logs correlate on it.
- Integration events, audit log and webhook attempts are queryable.

## 11. Deployment topology

Compose runs `postgres`, `redis`, `planning`, `api`, `web` and `nginx`. Nginx is the only published port. The API uses a named volume for SQLite in demo mode and receives `DATABASE_URL`/`REDIS_URL` for production parity. Health checks gate startup ordering.
