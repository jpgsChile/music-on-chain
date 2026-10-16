# MOC-PAY-002D.2 — Arquitectura de persistencia de evidencias

| Field | Value |
|-------|-------|
| **Purpose** | Describir el modelo aislado de evidencias de compra atómica en PostgreSQL, sin reconocimiento contable. |
| **Dependencies** | [PAY-002D.1 verifier](./MOC-PAY-002D1-VERIFIER-ARCHITECTURE.md) · [PAY-002A domain](./MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Idempotency](./MOC-PAY-002D2-IDEMPOTENCY-CONCURRENCY.md) · [Risks](./MOC-PAY-002D-REMAINING-RISKS.md) |

<!-- doc-id: payments/MOC-PAY-002D2-PERSISTENCE-ARCHITECTURE.md -->

## Tablas

| Tabla | Rol |
| --- | --- |
| `AtomicPurchaseEvidence` | Observación canónica por `(chainId, transactionHash, logIndex)`. |
| `AtomicPurchaseEvidenceAttempt` | Historial append-only de intentos y conflictos. |
| `AtomicPurchaseOrderBinding` | Reclamo único de una orden aceptada (`purchaseOrderRef` y `orderId`). |

Migración local: `prisma/migrations/20261016180000_atomic_purchase_evidence/`. No se aplica a Neon, Supabase ni otras bases compartidas en este corte.

## Estados

Ejecución (`evidenceStatus`): `OBSERVED`, `EXECUTION_VALID`, `INVALID`, `INDETERMINATE`, `CONFLICTED`, `REORG_DETECTED`.

Finalidad (`finalityStatus`): `NONE`, `VALID_EXECUTION`, `FINALITY_PENDING`, `FINALITY_CONFIRMED`, `FINALITY_CONFLICT`.

Contabilidad: `accountingRecognitionStatus` (`NONE` / `PREVIEW_ONLY` / `BLOCKED`). `executionValidatedAt` marca validación de ejecución local, no `funding=verified`.

## Unicidad

1. Único `(chainId, transactionHash, logIndex)` en evidencia.
2. Único `purchaseOrderRef` y único `orderId` en binding, solo para evidencias aceptadas.
3. Intentos históricos y rechazos se conservan; un payload distinto sobre el mismo evento marca `CONFLICTED`.

## Repositorio

`createAtomicPurchaseEvidenceRepository` usa transacciones Prisma. No escribe `EconomicRevenue` ni `EconomicEntitlement`.
