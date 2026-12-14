# Incident simulation — over-allocation of scarce steel

> **Simulation notice.** This is a facilitated incident exercise for the SupplySphere capstone. It documents a realistic failure mode, how it would be detected, the fix that the shipped code implements, and the regression test that prevents recurrence. No real production outage or customer data is involved.

- **Incident ID:** INC-2026-1118
- **Severity:** SEV-1 (data integrity)
- **Status:** Resolved — fix shipped, regression covered
- **Detected by:** Production planner reviewing the work-order board
- **Detected at:** 2026-11-18 09:42 IST
- **Resolved at:** 2026-11-18 11:20 IST
- **Systems:** Express API, SQLite/Postgres stock ledger, reservation flow
- **Synthetic scope:** 2 work orders, 1 component (`RM-STEEL-01`), 1 warehouse (`wh_rm_pune`)

---

## 1. Summary

Two work orders were released minutes apart, each requesting more cold-rolled steel than the warehouse held. Under a naive read-then-write implementation, both requests read the same available balance and both wrote reservations. The result was an over-reservation of 80 kg and, once both jobs consumed material, a negative on-hand steel balance. The ledger was internally consistent but physically impossible.

The shipped implementation prevents this with an atomic all-or-nothing reservation under `BEGIN IMMEDIATE`, a re-read of availability inside the transaction, and a shortage error that writes nothing.

---

## 2. Detection

- A planner noticed the work-order board showed two `reserved` orders whose combined steel requirement exceeded on-hand stock.
- The inventory ledger showed `RM-STEEL-01` at `-80 KG` in `wh_rm_pune`.
- `/metrics` and the dashboard flagged negative stock through the low-stock/valuation tile.

Severity was raised to SEV-1 because the ledger is the system of record for stock, costing and traceability.

## 3. Timeline (synthetic)

| Time | Event |
| --- | --- |
| 09:42 | Planner reports negative steel balance. Incident opened. |
| 09:48 | On-call confirms two active reservations exceed on-hand by 80 kg. |
| 09:55 | Write path frozen for production reservations. Read-only access retained. |
| 10:10 | Root cause identified: availability read outside the write transaction. |
| 10:35 | Fix implemented: `BEGIN IMMEDIATE`, in-transaction availability re-read, all-or-nothing reservation. |
| 10:50 | Repair script releases the second reservation and reverses its consumption ledger rows. |
| 11:05 | Ledger replay confirms on-hand returns to the expected value and every movement balances. |
| 11:20 | Fix deployed to staging, regression test green, incident closed. |

## 4. Root cause

The original reservation flow was:

```
available = SELECT SUM(ledger) - SUM(active reservations)   -- connection A
if available >= required:
    INSERT reservations                                     -- connection B
```

Two requests could both run the `SELECT` before either `INSERT`. Both saw the same available quantity and both succeeded. The check and the write were not in the same critical section.

Contributing factors:

1. Availability was computed in application code across multiple queries without a transaction.
2. No database constraint tied reservation totals to on-hand stock.
3. The work-order action returned success per component instead of failing the whole order.
4. The UI showed per-order requirements but not the aggregate competing demand.

## 5. Customer / business impact (simulated)

- Two production orders appeared fully reserved when they were not.
- Steel stock went negative, corrupting valuation and MRP inputs.
- Downstream quality and dispatch were not affected because the jobs had not output batches.
- Manual reconciliation was required for 6 ledger rows.

## 6. Immediate remediation

1. Freeze production reservation actions.
2. Identify the later reservation (`wo_…002`) and release it.
3. Reverse its consumption entries with compensating ledger rows rather than editing history.
4. Recompute on-hand from the ledger and verify against the physical count.
5. Re-run MRP and notify planning of revised dates.

The ledger is append-only, so repair is always a compensating entry, never a mutation of prior rows.

## 7. Permanent fix

`apps/api/src/services/production.ts` now:

1. Opens `BEGIN IMMEDIATE`, taking the write lock before reading availability.
2. Loads the BOM version and computes each component requirement including scrap.
3. Re-reads on-hand and active reservations inside the transaction.
4. Collects **all** shortfalls and throws `INSUFFICIENT_MATERIAL` before any write.
5. Inserts every reservation, updates work-order status and version, writes audit, commits.
6. Rolls back on any error, leaving no partial reservation.

The route maps the domain error to `409` with structured shortfall details.

```json
{
  "error": {
    "code": "INSUFFICIENT_MATERIAL",
    "message": "Cannot reserve RM-STEEL-01: required 120, available 40",
    "details": [{ "sku": "RM-STEEL-01", "required": 120, "available": 40, "shortfall": 80 }]
  }
}
```

Database support in `database/postgres/schema.sql`:

- `stock_reservations` has `UNIQUE (work_order_id, item_id)`.
- Balance views derive reserved quantity from active reservations.
- Transactions are the only place stock and reservations change.

## 8. Verification

Regression test:

```
apps/api/src/__tests__/api.test.ts
  capstone - scarce material cannot be over-allocated
  ✓ reserves the first work order and rejects the second without a partial reservation
```

The test:

1. Seats a controlled steel balance.
2. Reserves work order A successfully.
3. Attempts work order B for more than the remaining balance.
4. Asserts `409 INSUFFICIENT_MATERIAL`.
5. Asserts **zero** reservation rows were written for B.
6. Asserts on-hand and available are unchanged after the failed attempt.

Additional lifecycle coverage proves consumption, output, quality release, dispatch and traceability all preserve the ledger:

```
✓ moves a work order from reservation to quality release and dispatch with ledger traceability
✓ rejects production output that exceeds the plan
✓ scraps a failed batch and prevents dispatch
```

## 9. Prevention

| Control | Status |
| --- | --- |
| Atomic check-and-write in one transaction | Shipped |
| All-or-nothing reservation (no partial success) | Shipped |
| Structured shortfall response for the UI | Shipped |
| Ledger append-only; repairs are compensating rows | Shipped |
| Regression test for competing work orders | Shipped |
| Optimistic `version` columns on mutable aggregate roots | Shipped |
| Dashboard low-stock/negative-stock visibility | Shipped |
| Alert on negative on-hand (production) | Recommended |
| Aggregate demand view on the work-order board | Recommended |

## 10. Lessons

1. Availability checks must share the write's critical section; application-level `if` is not a lock.
2. Fail the whole operation, not a line item, when a build cannot start.
3. The ledger should be append-only so recovery is auditable.
4. Surface aggregate competing demand, not just per-order numbers.
5. Write the concurrency test before the feature ships.

## 11. Reviewer reproduction

```bash
npm --prefix apps/api test -- -t "scarce material"
node scripts/smoke.mjs
```

To observe the behaviour manually: sign in as planner, open **Work orders**, reserve one order that consumes most remaining steel, then reserve a second order that needs more than what remains. The API returns `409` with the shortfall, the UI surfaces the error, and **Inventory → Ledger** shows no change for the failed attempt.
