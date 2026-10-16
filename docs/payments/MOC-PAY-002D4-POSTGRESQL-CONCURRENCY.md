# MOC-PAY-002D.4 — Concurrencia PostgreSQL

| Field | Value |
|-------|-------|
| **Purpose** | Documentar pruebas de unicidad y concurrencia sobre PostgreSQL efímero real, sin bases compartidas. |
| **Dependencies** | [Persistence](./MOC-PAY-002D2-PERSISTENCE-ARCHITECTURE.md) · [Idempotency](./MOC-PAY-002D2-IDEMPOTENCY-CONCURRENCY.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Security gate](./MOC-PAY-002D4-SECURITY-GATE.md) |

<!-- doc-id: payments/MOC-PAY-002D4-POSTGRESQL-CONCURRENCY.md -->

## Entorno

`acquireEphemeralPostgres()` levanta `postgres:16-alpine` local con trust auth en loopback. No reutiliza Neon, Supabase ni `prisma/dev.db`.

Suite: `lib/domain/payments/evidence/persistence/postgres.real.test.ts`.

## Cobertura

| Caso | Expectativa |
| --- | --- |
| Unique `(chainId, txHash, logIndex)` | Una fila |
| Replay idéntico | `IDEMPOTENT_REPLAY` |
| Payload distinto | `CONFLICT` |
| Dos conexiones concurrentes | Un winner + replay |
| Crash antes de commit | Rollback total |
| INVALID luego EXECUTION_VALID en otro log | Binding permitido |

PGlite sigue usándose en suites unitarias rápidas. El gate de release exige evidencia de PostgreSQL real; si Docker no arranca, el marcador es CONDITIONAL.
