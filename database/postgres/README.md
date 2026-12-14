# PostgreSQL 16 production schema

`database/postgres/schema.sql` is the production relational design for SupplySphere.

- Quantities are `NUMERIC(18,3)`; all money is stored as integer paise (`BIGINT`).
- Timestamps are `TIMESTAMPTZ` with `now()` defaults.
- Foreign keys and `CHECK` constraints enforce the same rules the API validates.
- `stock_ledger` is the source of truth; `v_stock_balances` derives on-hand, reserved and available.
- `audit_log` has a trigger that rejects `UPDATE` and `DELETE`, making it append-only.
- Partial-unique and compound indexes support the hot read paths (status boards, ledger history, reservation lookups).

## Apply locally

```bash
docker compose up -d postgres
psql "$DATABASE_URL" -f database/postgres/schema.sql
```

The Compose stack auto-applies the file through `/docker-entrypoint-initdb.d`.

## Demo vs production

The runnable assessment demo uses `node:sqlite` so it can start with no external services. The API layer is repository-shaped (`db/database.ts` plus services), so a PostgreSQL adapter can replace the SQLite driver without changing route contracts. Both schemas expose the same tables, columns and invariants.
