# Git governance

SupplySphere follows a trunk-based flow with short-lived branches and protected `main`.

## Branching

| Branch | Purpose |
| --- | --- |
| `main` | Always releasable. Protected, linear history. |
| `develop` | Integration branch for the next release. |
| `feat/<scope>` | Feature work, max ~3 days. |
| `fix/<scope>` | Defect fix. |
| `chore/<scope>` | Tooling, CI, docs. |

## Commit convention

Conventional Commits, enforced by review:

```
feat(work-orders): reserve scarce materials atomically
fix(receipts): reject over-receipt before writing the ledger
test(capstone): prove competing work orders cannot over-allocate
docs(api): document idempotent dispatch replay
```

## Required checks

- API build + 20 Vitest/Supertest tests
- Web typecheck + 10 Vitest/RTL tests + production build
- Planning pytest suite
- Docker image builds and `docker compose config`
- Playwright smoke journeys
- One CODEOWNER approval, up-to-date branch, no direct pushes to `main`

## Review rules

- Security-sensitive paths (auth, middleware, deploy, workflows) require a security reviewer.
- Every PR references its assessment requirement and includes verification evidence.
- Schema changes include a production PostgreSQL migration note.
- No secrets in commits; `.env.example` only.

## Release

`vX.Y.Z` tags produce release notes. The release checklist covers migrations, backup, rollback, smoke tests and incident contacts.

> The local assessment bundle is not a hosted repository, so branch protection is documented as configuration rather than claimed as executed evidence.
