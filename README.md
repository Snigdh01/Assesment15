# SupplySphere

**The operating system for manufacturing.**

SupplySphere is an end-to-end operations platform for procurement, suppliers, warehouses, inventory, bill of materials, production, quality inspection and dispatch. It is built as a realistic multi-service system: a polished Next.js console, a typed Express API, a Python planning/analytics service, a PostgreSQL production schema, Redis-ready infrastructure, Docker Compose, CI pipelines and complete assessment evidence.

---

## Why it exists

Manufacturing teams juggle purchase orders in one tool, stock in another, and production plans on spreadsheets. The result is over-ordering, stock-outs, untraceable batches and expensive firefighting. SupplySphere puts the whole chain on one ledger:

- A purchase order flows into an idempotent goods receipt.
- A receipt writes an append-only stock ledger entry.
- A work order reserves scarce components atomically, consumes them, and produces traceable batches.
- Quality releases or rejects a batch.
- Dispatch ships only released batches, with tracking and proof of delivery.
- Every mutation is audited and attributed to a role.

---

## Feature tour

### Procurement
- Supplier master with categories, lead time, payment terms, ratings and status.
- Purchase orders with server-computed totals, tax, approval limits and a state machine: `draft → pending_approval → approved → sent → acknowledged → partially_received / received`.
- Role- and amount-aware approval: above INR 2,500 a finance approval is required; each approver has a stored `approval_limit_cents`.

### Warehouse & inventory
- Warehouses, bins and item master with units and packaging.
- Balance view derived from the ledger: on hand, reserved and available.
- Append-only ledger with movement types, references and running balances.
- Manual adjustments with reason codes and negative-stock protection.
- Batch availability endpoint for released/allocated production output.

### Production
- Multi-level BOMs with versioning, scrap percentages and cost roll-up.
- Work orders with separate output and component warehouses.
- **Atomic all-or-nothing material reservation** — the capstone guarantee.
- Consumption, production output, component batch traceability and work-order hold/cancel.
- Traceability endpoint links raw-material batches to finished batches and dispatches.

### Quality & dispatch
- Inspection queue, sampling, defect capture and pass/fail/on-hold decisions.
- Dispatch orders that only accept `released` batches, with idempotency keys, carrier/tracking and delivered confirmation.

### Analytics & integrations
- Operations analytics: fulfilment, supplier performance, quality yield, inventory health and downtime risk.
- Python MRP: BOM explosion, shortage detection, capacity load and suggested purchase quantities.
- Supplier webhook (HMAC-signed), shipping webhook, CSV import/export, barcode/QR scan simulator and integration events feed.

### Platform
- JWT access/refresh tokens, refresh rotation, RBAC and resource-level authorization (suppliers only see their own records).
- Request IDs, consistent envelopes, Zod validation, audit trail, idempotency replay and conflict detection.
- Apple-inspired landing page, animated console, responsive navigation, role-aware workspaces.

---

## Stack

| Layer | Technology |
| --- | --- |
| Web | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, TanStack Query, framer-motion, lucide-react |
| API | Node 24+, Express 4, TypeScript, Zod, JWT |
| Data (demo) | Embedded `node:sqlite` — zero-install runnable |
| Data (production) | PostgreSQL 16 schema, views and append-only audit trigger; Redis 7 |
| Planning | Python 3.12, FastAPI, Pydantic, pytest |
| Tests | Vitest, Supertest, React Testing Library, Playwright, pytest |
| Delivery | Docker multi-stage builds, Docker Compose, Nginx, GitHub Actions |

---

## Repository layout

```
SupplySphere/
├─ apps/
│  ├─ api/                 Express API, SQLite demo DB, seed, Vitest/Supertest
│  └─ web/                 Next.js landing + operations console, Vitest/RTL
├─ services/
│  └─ planning-analytics/  FastAPI MRP + analytics, pytest
├─ database/
│  └─ postgres/            Production schema, views, indexes, README
├─ deploy/                 Nginx reverse proxy configuration
├─ docs/                   Architecture, API, deployment, incident, tests, limitations
├─ e2e/                    Playwright critical journeys
├─ deliverables/           Generated assessment PDFs and project report
├─ scripts/                Smoke test and PDF generator
├─ .github/                CI workflow, CODEOWNERS, PR template
├─ docker-compose.yml      Postgres + Redis + API + web + planning + Nginx
└─ playwright.config.ts
```

---

## Quick start (no Docker required)

Requirements: **Node 24+** and **Python 3.12+**.

```bash
# 1. Install
npm --prefix apps/api install
npm --prefix apps/web install
pip install -r services/planning-analytics/requirements.txt

# 2. Seed the demo database
npm run seed

# 3. Run the three services (separate terminals)
npm run dev:api     # http://localhost:4000
npm run dev:py      # http://localhost:8001
npm run dev:web     # http://localhost:3000
```

Open http://localhost:3000 and choose **Enter the console**, or use a one-click seeded role on the login page.

> The demo database is created at `apps/api/supplysphere.db` (or `./supplysphere.db` depending on the working directory) and is seeded deterministically on first start.

---

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@supplysphere.test` | `Admin@12345` |
| Procurement officer | `procurement@supplysphere.test` | `Procurement@12345` |
| Supplier | `supplier@supplysphere.test` | `Supplier@12345` |
| Warehouse operator | `warehouse@supplysphere.test` | `Warehouse@12345` |
| Production planner | `planner@supplysphere.test` | `Planner@12345` |
| Quality inspector | `quality@supplysphere.test` | `Quality@12345` |
| Finance officer | `finance@supplysphere.test` | `Finance@12345` |

---

## Testing

```bash
npm run test:api     # Vitest + Supertest, 20 tests
npm run test:web     # Vitest + React Testing Library, 10 tests
npm run test:py      # pytest, 7 tests
npm run build        # API tsc + Next production build
node scripts/smoke.mjs   # 16 live checks against a running API
npx playwright test      # landing + console journeys (needs running stack)
```

Latest captured results are summarized in [`docs/TEST-REPORT.md`](docs/TEST-REPORT.md).

---

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — system design, data flow, ER model and diagrams.
- [`docs/API.md`](docs/API.md) — endpoint reference, envelopes, auth, idempotency, error codes.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — local, Docker, production and backup/restore runbook.
- [`docs/INCIDENT-REPORT.md`](docs/INCIDENT-REPORT.md) — production incident simulation, root cause and prevention.
- [`docs/TEST-REPORT.md`](docs/TEST-REPORT.md) — captured test output and coverage of the 15 assessments.
- [`docs/GIT-GOVERNANCE.md`](docs/GIT-GOVERNANCE.md) — branching, review and release rules.
- [`docs/KNOWN-LIMITATIONS.md`](docs/KNOWN-LIMITATIONS.md) — deliberate scope boundaries.
- [`docs/DEMO-SCRIPT.md`](docs/DEMO-SCRIPT.md) — a 10-minute reviewer walkthrough.
- [`docs/postman/SupplySphere.postman_collection.json`](docs/postman/SupplySphere.postman_collection.json) — importable Postman collection.

Swagger UI is served at `http://localhost:4000/docs`; the OpenAPI JSON is at `http://localhost:4000/api/openapi.json` and `GET /api/v1` returns a route index.

---

## The capstone guarantee

> **No work order can over-allocate limited raw material, and the stock ledger must stay accurate.**

Every reservation runs inside a `BEGIN IMMEDIATE` transaction that re-reads available stock, checks each component, and either writes **all** reservation rows or **none**. If any component is short, the whole request fails with `409 INSUFFICIENT_MATERIAL` and the shortfalls are returned. There is no partial reservation.

Tests prove that two competing work orders cannot both reserve the same scarce steel, that a failed reservation leaves stock untouched, and that consumption only happens after a successful release.

---

## Production vs demo

The runnable assessment build uses `node:sqlite` so a reviewer can start everything without external services. The production design in `database/postgres/schema.sql` mirrors the same tables, adds native `NUMERIC`/`TIMESTAMPTZ` types, derived balance views, partial indexes and an append-only audit trigger. The API is repository-shaped, so a PostgreSQL adapter can replace the SQLite driver without changing route contracts.

---

## Deliverables

Run:

```bash
python scripts/generate_deliverables.py
```

This produces 15 per-assessment PDFs plus `deliverables/SupplySphere-project-report.pdf`, generated with ReportLab from the same facts as this repository.

To create a clean submission archive (no dependencies, build output, databases or secrets):

```bash
python scripts/package_project.py   # writes ../SupplySphere.zip
```

---

## License / data

All data is synthetic. No real suppliers, customers, prices or personal information are used.
