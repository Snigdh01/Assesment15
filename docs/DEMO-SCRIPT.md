# 10-minute demo script

A reviewer walkthrough that touches every assessment area and ends on the capstone.

## Before you start

```bash
npm run seed
npm run dev:api      # :4000
npm run dev:py       # :8001 (optional)
npm run dev:web      # :3000
```

Open `http://localhost:3000`.

---

## 0. Landing page (45 s)

1. Scroll the landing page. Point out the hero, product pillars, workflow section, security and role cards.
2. Note the responsive layout and reduced-motion-friendly animation.
3. Click **Enter the console**.

## 1. Sign in (30 s)

1. On the login page, choose **Production planner** (one-click seeded login).
2. Alternatively use `planner@supplysphere.test` / `Planner@12345`.
3. Note the role name and scope in the sidebar/topbar.

## 2. Dashboard (45 s)

- KPI tiles: inventory value, open purchase orders, production in flight, quality queue.
- Low-stock list, recent activity, upcoming work.
- Point out that every number is derived from the ledger, not hard-coded.

## 3. Procurement (90 s)

1. **Suppliers** — filter by category, open Atlas Components, note lead time, rating and terms.
2. **Purchase orders** — open an approved PO. Show lines, tax, total and status timeline.
3. Create a draft PO with a line above the approval threshold; submit it.
4. As **Finance**, approve it; as **Procurement**, send it.
5. Mention server-side totals and approval-limit enforcement.

## 4. Receiving & inventory (90 s)

1. **Receipts** — post a goods receipt with an idempotency key.
2. Replay the same request; note the original response is returned.
3. Change the payload with the same key; show `409 IDEMPOTENCY_CONFLICT`.
4. **Inventory** — show balances (on hand / reserved / available) and the ledger tab.
5. Point out append-only history and running balances.

## 5. Production (2 min)

1. **BOMs** — open the valve BOM; show version, lines, scrap and rolled-up cost.
2. **Work orders** — open a planned order.
3. Click **Reserve materials**. Show the reservation rows and the `reserved` status.
4. **Capstone:** try a second work order that needs more steel than remains. Show `409 INSUFFICIENT_MATERIAL` with structured shortfalls and confirm the second order has **no** reservations and stock is unchanged.
5. On the first order: **Release**, **Consume**, **Output**. Show the new production batch and ledger entries.

## 6. Quality (60 s)

1. **Quality** — open the inspection queue.
2. Decide **Passed** with a sample size and zero defects.
3. Show the batch moving to `released`, which enables dispatch.

## 7. Dispatch (60 s)

1. **Dispatch** — create an order using the released batch.
2. Dispatch with a carrier and tracking number (idempotency key required).
3. Show the negative `dispatch` ledger row and batch status `dispatched`.
4. Confirm delivered to record POD.

## 8. Analytics & MRP (90 s)

1. **Analytics & MRP** — show operations analytics (fulfilment, supplier performance, yield, downtime risk).
2. Switch to **MRP planning**. Adjust horizon/demand if the UI allows.
3. Show BOM explosion, shortages and suggested purchase quantities.
4. Point out `source: python-service` in the response when FastAPI is running, and the disclosed fallback when it is not.

## 9. Integrations & admin (60 s)

1. **Integrations** — show webhook events, notifications, scans and CSV export/import.
2. Trigger a scan with a batch code; show the resolved reference.
3. **Audit** — show actor, action, entity, request ID and before/after JSON.
4. **Admin** — show users, roles and status controls.

## 10. Role scoping (45 s)

1. Sign out, sign in as **Supplier**.
2. Show the sidebar loses admin/procurement-only modules.
3. Open purchase orders: only the supplier's own POs are visible.
4. Try to create a PO (403) or open another supplier's record (403).

## 11. Engineering evidence (60 s)

Show, without leaving the terminal:

```bash
npm --prefix apps/api test      # 20 passed
npm --prefix apps/web test      # 10 passed
python -m pytest services/planning-analytics   # 7 passed
node scripts/smoke.mjs          # 16 live checks
```

Open:

- `http://localhost:4000/docs` — Swagger UI.
- `docs/ARCHITECTURE.md` — diagrams and ER model.
- `docs/INCIDENT-REPORT.md` — capstone incident and regression.
- `docker-compose.yml` and `.github/workflows/ci.yml`.

---

## Closing line

> “The core promise is simple: competing production orders can never over-allocate scarce material, the stock ledger stays truthful, and every batch is traceable from receipt to dispatch.”
