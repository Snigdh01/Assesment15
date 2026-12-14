# Deployment & operations runbook

## 1. Environments

| Environment | Purpose | Data |
| --- | --- | --- |
| Local demo | Reviewer walkthrough; SQLite + optional FastAPI | Seeded synthetic |
| Docker Compose | Full-stack parity: Postgres, Redis, API, web, planning, Nginx | Synthetic |
| Production | Managed Postgres/Redis, container runtime, HTTPS ingress | Customer data |

## 2. Local demo (no Docker)

```bash
npm --prefix apps/api install
npm --prefix apps/web install
pip install -r services/planning-analytics/requirements.txt

npm run seed
npm run dev:api   # :4000
npm run dev:py    # :8001 (optional; API falls back)
npm run dev:web   # :3000
```

Health checks:

```bash
curl http://localhost:4000/health
curl http://localhost:4000/ready
curl http://localhost:8001/health
```

Environment variables are documented in `.env.example`. Never commit a real `.env`.

## 3. Docker Compose

```bash
cp .env.example .env
# edit secrets: JWT_SECRET, INTERNAL_SERVICE_TOKEN, SUPPLIER_WEBHOOK_SECRET, POSTGRES_PASSWORD
docker compose up -d --build
docker compose ps
docker compose logs -f api
```

Services and published ports:

| Service | Port | Exposed |
| --- | --- | --- |
| Nginx | 8080 → 80 | Public entry |
| web | 3000 | Internal |
| api | 4000 | Internal |
| planning | 8001 | Internal |
| postgres | 5432 | Internal |
| redis | 6379 | Internal |

Open `http://localhost:8080`.

Compose mounts `database/postgres/schema.sql` into `/docker-entrypoint-initdb.d`, so a fresh Postgres volume is initialised automatically.

### Validate configuration without starting

```bash
docker compose config --quiet && echo "compose OK"
```

> The submission host did not have Docker installed, so the Compose stack and image builds were validated by configuration review and are executed by CI (`docker` job). This is documented, not presented as local runtime evidence.

## 4. Production deployment

### 4.1 Build images

```bash
docker build -t registry.example.com/supplysphere/api:1.0.0 apps/api
docker build -t registry.example.com/supplysphere/web:1.0.0 --build-arg NEXT_PUBLIC_API_URL=/api/v1 apps/web
docker build -t registry.example.com/supplysphere/planning:1.0.0 services/planning-analytics
docker push registry.example.com/supplysphere/api:1.0.0
docker push registry.example.com/supplysphere/web:1.0.0
docker push registry.example.com/supplysphere/planning:1.0.0
```

The API and web Dockerfiles are multi-stage, run as a non-root user and expose health checks.

### 4.2 Database migration

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/postgres/schema.sql
```

The schema is idempotent (`CREATE TABLE IF NOT EXISTS`). For destructive changes use a numbered migration and a maintenance window.

### 4.3 Runtime environment

Required:

```
NODE_ENV=production
PORT=4000
JWT_SECRET=<32+ random chars>
CORS_ORIGIN=https://supplysphere.example.com
DATABASE_URL=postgres://…
REDIS_URL=redis://…
PLANNING_SERVICE_URL=http://planning:8001
INTERNAL_SERVICE_TOKEN=<secret>
SUPPLIER_WEBHOOK_SECRET=<secret>
NEXT_PUBLIC_API_URL=/api/v1
```

### 4.4 Ingress

Nginx terminates routing and adds security headers. TLS terminates at the managed load balancer or Nginx with certbot. Only Nginx publishes a port.

### 4.5 Release procedure

1. Merge to protected `main`; CI must be green.
2. Tag `vX.Y.Z`.
3. Back up the database (below).
4. Run forward-compatible migration.
5. Deploy API, then planning, then web (rolling).
6. Verify `/health`, `/ready`, `/docs`, and a login.
7. Run `node scripts/smoke.mjs https://api.example.com`.
8. Watch errors and latency for 30 minutes.

### 4.6 Rollback

- Redeploy the previous image tag.
- Apply the documented down-migration if the schema changed.
- Restore from backup only when data corruption requires it.

## 5. Backup & restore

### PostgreSQL

```bash
# Nightly logical backup (retain 30 days)
pg_dump "$DATABASE_URL" --format=custom --file=/backups/supplysphere-$(date +%F).dump

# Verify integrity
pg_restore --list /backups/supplysphere-2026-12-14.dump | head

# Restore into a fresh database
createdb supplysphere_restore
pg_restore --dbname=supplysphere_restore --clean --if-exists /backups/supplysphere-2026-12-14.dump
```

Retention: 7 daily, 4 weekly, 12 monthly. Store off-site with encryption. Test restore quarterly.

### SQLite (demo)

```bash
sqlite3 supplysphere.db ".backup '/backups/supplysphere-$(date +%F).db'"
```

### Redis

Redis holds cache/session-adjacent data and is configured with AOF. Loss is tolerable; warm caches on restart.

## 6. Health, metrics and logs

| Endpoint | Use |
| --- | --- |
| `/health` | Liveness probe |
| `/ready` | Readiness (DB connectivity) |
| `/metrics` | JSON counters for dashboards |

Logs are structured by request ID. Ship to the platform log sink. Alert on:

- `/ready` failures > 2 minutes.
- 5xx rate > 2%.
- p95 latency > 800 ms.
- Failed webhook signatures.
- Reservation `INSUFFICIENT_MATERIAL` spikes (may indicate planning error).

## 7. Scaling

- API and web are stateless; scale horizontally behind Nginx.
- Use a shared Postgres connection pool (PgBouncer).
- Redis for rate limiting and cache once multiple API replicas are used.
- Planning is CPU-bound per request; scale independently.

## 8. Incident response

See [`INCIDENT-REPORT.md`](INCIDENT-REPORT.md). Severity levels:

| Severity | Definition | Response |
| --- | --- | --- |
| SEV-1 | Data integrity or full outage | Page on-call, incident channel, 15 min response |
| SEV-2 | Major feature degraded | 1 hour response |
| SEV-3 | Minor degradation | Next business day |

Every SEV-1/2 requires a blameless postmortem within 48 hours.

## 9. Security checklist

- [x] Secrets only via environment/secret manager.
- [x] Non-root containers.
- [x] Helmet security headers and Nginx headers.
- [x] JWT access tokens short-lived; refresh tokens hashed and rotated.
- [x] RBAC plus resource-level scoping.
- [x] Zod/Pydantic validation on every write.
- [x] HMAC webhook verification.
- [x] Append-only audit trail.
- [x] Idempotency for receipts and dispatch.
- [ ] External penetration test (out of scope for this assessment).
