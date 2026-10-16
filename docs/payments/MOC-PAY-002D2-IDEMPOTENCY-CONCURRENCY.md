# MOC-PAY-002D.2 — Idempotencia y concurrencia

| Field | Value |
|-------|-------|
| **Purpose** | Fijar la política de reintentos, conflictos de payload y carreras sobre evidencias de compra atómica. |
| **Dependencies** | [Persistence](./MOC-PAY-002D2-PERSISTENCE-ARCHITECTURE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Test evidence](./MOC-PAY-002D-INTEGRATION-TEST-EVIDENCE.md) · [Risks](./MOC-PAY-002D-REMAINING-RISKS.md) |

<!-- doc-id: payments/MOC-PAY-002D2-IDEMPOTENCY-CONCURRENCY.md -->

## Reglas

| Caso | Resultado |
| --- | --- |
| Primera observación | `CREATED` |
| Reintento idéntico (mismo `canonicalEvidenceHash`) | `IDEMPOTENT_REPLAY` |
| Reintento con payload distinto | `CONFLICT` / `CONFLICTED` |
| Dos procesos concurrentes, mismo evento, mismo payload | Uno `CREATED`, el otro replay; una sola fila |
| Dos eventos reclaman la misma orden | El segundo `ORDER_CLAIMED` |
| Mismo `txHash`, distinto `logIndex` | Dos evidencias distintas |
| Cambio de `blockHash` tras confirmación | `REORG_DETECTED` |
| Crash antes del commit | Sin fila; el reintento crea |
| Cambio de `verificationVersion` | Conflicto de payload |

La autoridad de unicidad es PostgreSQL (`P2002`), no un `Set` en memoria. `usedKeys` del verificador offline sigue siendo solo para sesiones puras.
