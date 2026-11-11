# MOC-PILOT-002C — D6-G4-B6 readiness evidence

| Field | Value |
|-------|-------|
| **Purpose** | Record DEV PostgreSQL readiness, additive B5 migration, live publish concurrency, and commercial isolation while HTTP publish stays fail-closed. |
| **Dependencies** | [G4-B5](./MOC-PILOT-002C-D6-G4-B5-EVIDENCE.md) · [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_B6_READINESS_PASS`** |
| **Owner** | Architecture / PostgreSQL / Application Security |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [G4-B4](./MOC-PILOT-002C-D6-G4-B4-EVIDENCE.md) · [UX-001](./MOC-PILOT-002C-UX001-CONTAINMENT.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B6-READINESS-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_B6_READINESS_PASS`**

HTTP publish remains **inactive** (`HTTP_PUBLISH_DEV_ACTIVATION = false`). **G4 PASS is not declared.**

**STOP:** no HTTP activation, no B7, no commit/push/merge/deploy.

Baseline: `feature/moc-pilot-002a` @ `71b49d5` + local worktree.

## 1. PostgreSQL DEV

| Check | Result |
| --- | --- |
| Host | `127.0.0.1:5434` accepting connections |
| Engine | PostgreSQL 16.15 |
| Process | Local container `moc-pilot-postgres` (`127.0.0.1:5434->5432`) |
| Database | `moc_pilot_identity` (DEV; not `mpp-postgres` / `entupuerta-postgres`) |
| Pre-migration counts | 11 actors, **0** releases |
| Secrets | Not printed |

## 2. Migration B5

`20261105180000_g4_b5_participation_consent` is additive (`CREATE TABLE IF NOT EXISTS`, unique index, FKs, `down.sql`).

Applied on DEV with `prisma migrate deploy`. Post-check: migration row finished; synthetic live rows cleaned (`releases=0`, `consents=0`, leftover B6 actors=0). Historical releases were already empty; no rewrite of Actor rows.

## 3. Publish matrix

| Control | Evidence |
| --- | --- |
| DRAFT → PUBLISHED via `publishRelease` only | Live test |
| MASTER + PREVIEW READY, consent VERIFIED, 10_000 bps | Domain policy + live happy path |
| Actor/Profile match | Service AuthZ |
| Transactional revalidation | `publishService` `FOR UPDATE` |
| Double publish | Two clients, one `PUBLISHED`, replay `idempotent: true` |
| PUBLISHED immutable | `updateMany` where `status=DRAFT` count 0 |
| MASTER private | Response JSON has no `storageKey` |
| HTTP endpoint | `isHttpPublishEndpointEnabled() === false`; client bypass audited and ignored |

## 4. Concurrency

`lib/domain/release/publishReadiness.live.postgres.test.ts` with `MOC_B6_LIVE_PG=1` on real PostgreSQL (two Prisma clients). **1 passed.**

PGlite packs remain the regression baseline and are **not** cited as live lock proof.

## 5. Commercial isolation

Live assertion: deposits disabled (Base Sepolia and policy default). `evaluateSepoliaActivation` stays `checkoutStatus=BLOCKED` and `accessGranted=false` even if a declarative checkout flag is set. Publish path does not mint.

## 6. Tests

| Pack | Result |
| --- | --- |
| PGlite / unit G1–B5 | **97 passed** (24 files) |
| Live PostgreSQL B6 | **1 passed** |
| Browser | Not executed |
| `tsc` / `prisma validate` / `docs:validate` / `git diff --check` | Pass |

## 7. Residual risks

1. HTTP activation is a later explicit code change, still forbidden in `NODE_ENV=production`.
2. `pg` logged a concurrent-query deprecation during the dual-client race; the committed state was still a single PUBLISHED row.
3. No browser E2E.

## 8. Worktree

No commit / push / merge / deploy.
