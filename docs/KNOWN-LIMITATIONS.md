# Known limitations & deliberate scope boundaries

SupplySphere is an assessment build. These boundaries are intentional and are called out so reviewers can separate “not built” from “broken”.

## Runtime and data

1. **SQLite is the runnable demo database.** It uses `node:sqlite`, which requires Node 24+. PostgreSQL 16 DDL is provided and used by Compose, but the API does not yet ship a Postgres driver adapter. The schema and contracts are aligned; swapping the driver is a contained change.
2. **Redis is provisioned but not on the demo hot path.** Rate limiting and caching are in-process. Multi-replica deployments should move them to Redis.
3. **Seed data is synthetic and deterministic.** No real supplier, pricing or customer data.
4. **The demo is single-node.** `BEGIN IMMEDIATE` is a SQLite write lock; Postgres deployments would use `SELECT … FOR UPDATE` / serializable transactions.

## Product scope

5. **Single currency (INR) and single tax rate per line.** Multi-currency and GST rules are out of scope.
6. **No file uploads.** Quality evidence, invoices and POD documents are referenced by ID/URL, not stored.
7. **No email/SMS delivery.** Notifications are recorded as rows; no external provider is wired.
8. **Carrier integration is a sandbox webhook.** No live BlueDart/Delhivery credentials.
9. **Supplier portal is read/acknowledge.** Suppliers cannot upload invoices or manage their own catalog.
10. **MRP is a snapshot calculation.** It does not persist plans, run on a scheduler, or model finite-capacity scheduling beyond aggregate capacity load.
11. **No financial ledger/GL export.** Procurement spend is reported, not posted to accounting.
12. **Barcode/QR is simulated** through an API endpoint; no camera or hardware scanner integration.

## Security and operations

13. **Secrets in `.env` for local use.** Production expects a secret manager; `.env` is ignored.
14. **No SSO/MFA.** JWT + password with refresh rotation only.
15. **No external penetration test or load test.**
16. **Docker and Git were unavailable on the submission host.** Dockerfiles, Compose, Nginx and GitHub Actions are validated by configuration review and are executed in CI; they are not presented as locally executed evidence. The bundle is not a hosted Git repository, so branch protection is documented rather than demonstrated.
17. **Playwright specs are authored but were not executed locally** because the browser/stack was not provisioned on the host. CI installs Chromium and runs them.
18. **Observability is minimal.** `/health`, `/ready`, `/metrics` JSON and structured logs; no OpenTelemetry/Prometheus stack.

## UI

19. **Landing page is marketing-quality but static.** Metrics shown are illustrative, except in the console.
20. **Analytics charts are lightweight SVG/CSS**, not a charting library; they prioritise clarity and performance.
21. **No offline/PWA mode.**
22. **Accessibility is good but not formally audited.** Semantic headings, labels and focus states are used throughout.

## Assessment-specific

23. **Per-assessment PDFs are generated from repository facts.** They summarise implementation and captured test results; they are not third-party certification.
24. **Incident simulation is a facilitated exercise**, not a real production outage.

## If this were continued

1. PostgreSQL repository adapter + migrations tool (Drizzle/Prisma or node-pg).
2. Redis-backed rate limiting and session cache.
3. Scheduler for MRP runs and PO reminders.
4. Object storage for evidence and documents.
5. SSO/MFA and fine-grained permission policies.
6. OpenTelemetry traces, Prometheus metrics, Grafana dashboards.
7. Load test reservation and receipt hot paths.
8. Live carrier and supplier EDI connectors.
