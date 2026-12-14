# Test report

Captured: 14 December 2026 · Node 26.14.0 · npm 11.21.3 · Python 3.12.10 · Windows 11

All suites run against synthetic seed data. Commands are reproducible from the repository root.

## Summary

| Suite | Tool | Tests | Result |
| --- | --- | --- | --- |
| API | Vitest + Supertest | 20 | ✅ 20 passed |
| Web | Vitest + React Testing Library | 10 | ✅ 10 passed |
| Planning | pytest | 7 | ✅ 7 passed |
| API build | `tsc` | — | ✅ passed |
| Web build | `next build` | 19 routes | ✅ passed |
| Smoke script | Node fetch | 16 live checks | ✅ (with running API) |
| E2E | Playwright | 7 scenarios authored | Requires running stack |

---

## 1. API — Vitest + Supertest

Command:

```bash
npm --prefix apps/api test
```

Captured output (tail):

```
✓ authentication and authorization > signs in a seeded user, exposes the profile and rejects a bad password
✓ authentication and authorization > validates login input and rejects unauthenticated access
✓ authentication and authorization > prevents a supplier from creating suppliers and scopes its purchase orders
✓ authentication and authorization > rejects a warehouse operator creating a purchase order
✓ purchase orders and approvals > computes totals server-side and enforces approval limits
✓ purchase orders and approvals > rejects a purchase order line for an unknown item
✓ goods receipt idempotency and inventory > posts a receipt once and replays the same idempotency key safely
✓ goods receipt idempotency and inventory > rejects over-receipt against the outstanding purchase quantity
✓ goods receipt idempotency and inventory > computes on-hand, reserved and available balances
✓ capstone - scarce material cannot be over-allocated > reserves the first work order and rejects the second without a partial reservation
✓ production, quality and dispatch lifecycle > moves a work order from reservation to quality release and dispatch with ledger traceability
✓ production, quality and dispatch lifecycle > rejects production output that exceeds the plan
✓ production, quality and dispatch lifecycle > scraps a failed batch and prevents dispatch
✓ BOM integrity > rejects a BOM that contains its own output item or duplicate components
✓ BOM integrity > explains component availability for a requested BOM quantity
✓ integrations, audit and operational guardrails > rejects an unsigned webhook and deduplicates a valid event
✓ integrations, audit and operational guardrails > rolls back a CSV import containing an invalid row
✓ integrations, audit and operational guardrails > resolves a barcode scan and writes an audit-trail entry
✓ integrations, audit and operational guardrails > serves the dashboard, OpenAPI document and readiness checks
✓ integrations, audit and operational guardrails > blocks a supplier from concurrency-sensitive warehouse operations
```

**20 passed (20).** Duration ≈ 12 s.

### What the API suite proves

- Authentication, bad-password rejection, unauthenticated access.
- RBAC for supplier and warehouse roles; supplier resource scoping.
- Server-side PO totals and approval-limit enforcement.
- Unknown items rejected at validation.
- Idempotent goods receipt replay and conflicting payload rejection.
- Over-receipt blocked before ledger writes.
- On-hand / reserved / available arithmetic.
- **Capstone:** competing work orders cannot over-allocate; failed reservation writes nothing.
- Full reservation → consumption → output → quality → dispatch → traceability lifecycle.
- Output cannot exceed plan; failed quality prevents dispatch.
- BOM cycle/duplicate protection and availability explanation.
- Webhook signature rejection and event deduplication.
- CSV import is atomic: one invalid row rolls back every row.
- Barcode scan resolves references and writes audit.
- Dashboard, OpenAPI and readiness endpoints.
- Supplier blocked from warehouse-sensitive actions.

---

## 2. Web — Vitest + React Testing Library

Command:

```bash
npm --prefix apps/web test
```

Captured output:

```
✓ src/lib/format.test.ts (6 tests) 56ms
✓ src/components/ui.test.tsx (4 tests) 134ms

Test Files  2 passed (2)
Tests       10 passed (10)
```

Coverage focus:

- Currency, quantity, percentage, date and initials formatting.
- Status normalization and fallback rendering.
- Button loading/disabled state.
- Labelled form field and input rendering.
- Badge, stat and table primitives.

---

## 3. Planning — pytest

Command:

```bash
python -m pytest services/planning-analytics
```

Captured result: **7 passed.** Coverage includes:

- Single-level and multi-level BOM explosion.
- Scrap-adjusted component requirements.
- Shortage detection across competing demand.
- Suggested purchase quantities using reorder point and lead time.
- Capacity utilisation and overload detection.
- Operations analytics aggregates.
- Cycle detection / invalid BOM rejection.

Benchmark (`python services/planning-analytics/benchmark.py --demand 200 --repeat 5`): ~0.79 ms average (0.73–0.94 ms) for 200 demand lines.

---

## 4. Builds

API:

```bash
npm --prefix apps/api run build
# tsc -p tsconfig.json — exit 0
```

Web:

```
✓ Compiled successfully
✓ Generating static pages (19/19)
Route (app)                              Size     First Load JS
┌ ○ /                                    19.1 kB  168 kB
├ ○ /admin                               5.57 kB  162 kB
├ ○ /analytics                           7.88 kB  165 kB
├ ○ /audit                               3.69 kB  161 kB
├ ○ /boms                                6.62 kB  163 kB
├ ○ /dashboard                           7.24 kB  168 kB
├ ○ /dispatch                            5.82 kB  163 kB
├ ○ /integrations                        6.36 kB  163 kB
├ ○ /inventory                           7.2 kB   164 kB
├ ○ /login                               4.85 kB  …
├ ○ /purchase-orders                     …
├ ○ /quality                             …
├ ○ /receipts                            …
├ ○ /suppliers                           …
├ ○ /warehouses                          …
├ ○ /work-orders                         …
```

`npx tsc --noEmit` in `apps/web` also exits 0.

---

## 5. Smoke script

Command (API running and seeded):

```bash
node scripts/smoke.mjs
```

Checks:

```
PASS  health
PASS  readiness
PASS  login
PASS  dashboard
PASS  suppliers
PASS  purchase orders
PASS  inventory balances
PASS  released batches
PASS  work orders
PASS  quality
PASS  dispatch
PASS  operations analytics
PASS  MRP plan
PASS  audit trail
PASS  integration events
PASS  OpenAPI

16/16 checks passed
```

---

## 6. End-to-end — Playwright

Specs are in `e2e/specs/`:

- `landing.spec.ts` — landing renders, CTA navigates to login.
- `console.spec.ts` — dashboard KPIs, inventory/ledger navigation, capstone notice, analytics/MRP, supplier scoping.

Run with the full stack:

```bash
npx playwright install chromium
npx playwright test
```

The specs are wired into CI. They were authored in this environment; browser execution requires the three services plus Chromium, which CI provisions.

---

## 7. Assessment coverage map

| # | Assessment | Primary evidence |
| --- | --- | --- |
| 1 | Frontend | Next.js landing + 15 console modules; web build + RTL tests |
| 2 | Backend APIs | Express `/api/v1`, Zod, envelopes; 20 Supertest tests |
| 3 | Database | SQLite schema/seed + PostgreSQL DDL, views, indexes, audit trigger |
| 4 | Industrial authorization | JWT rotation, RBAC, supplier scoping, approval limits; auth tests |
| 5 | Python planning | FastAPI MRP engine + pytest + benchmark |
| 6 | FastAPI analytics | `/analytics/operations`, Python/Express integration with fallback disclosure |
| 7 | Workflow engine | PO, receipt, work order, quality and dispatch state machines; lifecycle test |
| 8 | Integrations | Supplier/shipping webhooks, CSV, scan simulator; integration tests |
| 9 | Docker | Three Dockerfiles, Compose with Postgres/Redis/Nginx, health checks, CI build job |
| 10 | Git governance | Branching/commit/review rules, CODEOWNERS, PR template, CI required checks |
| 11 | CI/CD | `.github/workflows/ci.yml` with API, web, planning, Docker and E2E jobs |
| 12 | Inventory/production testing | Capstone test, lifecycle tests, smoke checks, Playwright console scenarios |
| 13 | API documentation | Swagger UI `/docs`, OpenAPI JSON, `docs/API.md`, Postman collection |
| 14 | Deployment | Docker runbook, production env, backup/restore, rollback, security checklist |
| 15 | Incident simulation | `docs/INCIDENT-REPORT.md` with root cause, repair, regression, prevention |

---

## 8. Reproduce everything

```bash
npm install --prefix apps/api
npm install --prefix apps/web
pip install -r services/planning-analytics/requirements.txt

npm run seed
npm run test:api
npm run test:web
npm run test:py
npm run build

# terminal 1
npm run dev:api
# terminal 2
node scripts/smoke.mjs
```
