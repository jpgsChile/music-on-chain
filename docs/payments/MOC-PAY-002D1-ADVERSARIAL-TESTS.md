# MOC-PAY-002D.1 — Pruebas adversariales

| Field | Value |
|-------|-------|
| **Purpose** | Registrar los escenarios adversariales del verificador offline y el resultado seguro esperado. |
| **Dependencies** | [Verifier architecture](./MOC-PAY-002D1-VERIFIER-ARCHITECTURE.md) · [Evidence schema](./MOC-PAY-002D1-EVIDENCE-SCHEMA.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Finality](./MOC-PAY-002D1-FINALITY-INTERFACE.md) · [Boundaries](./MOC-PAY-002D1-INTEGRATION-BOUNDARIES.md) |

<!-- doc-id: payments/MOC-PAY-002D1-ADVERSARIAL-TESTS.md -->

Suites: `lib/domain/payments/evidence/*.test.ts`. Fixtures sintéticos. Sin fork ni redes públicas.

| Escenario | Resultado esperado |
| --- | --- |
| Token falso en el evento | `EVIDENCE_INVALID` / `FALSE_TOKEN` |
| Contrato falso | `EVIDENCE_INVALID` / `FALSE_CONTRACT` |
| Chain ID distinto de 84532 | `EVIDENCE_INVALID` / `WRONG_CHAIN_ID` |
| Receipt revertido | `EVIDENCE_INVALID` / `RECEIPT_REVERTED` |
| Evento ausente | `EVIDENCE_INVALID` / `EVENT_MISSING` |
| Evento duplicado mismo `orderId` | `EVIDENCE_INVALID` / `EVENT_DUPLICATE` |
| `orderId` distinto | `EVIDENCE_INVALID` / `ORDER_MISMATCH` |
| Snapshot distinto | `EVIDENCE_INVALID` / `SNAPSHOT_MISMATCH` |
| Pagador distinto | `EVIDENCE_INVALID` / `PAYER_MISMATCH` |
| Importe distinto | `EVIDENCE_INVALID` / `GROSS_MISMATCH` |
| Transferencia faltante | `MISSING_PULL` o `MISSING_CREDIT` |
| Transferencia adicional al contrato | `EVIDENCE_INVALID` / `UNEXPECTED_TRANSFER` |
| Dos pulls candidatos | `EVIDENCE_INDETERMINATE` / `AMBIGUOUS_TRANSFER` |
| `logIndex` reutilizado | `EVIDENCE_INVALID` / `LOG_INDEX_REUSED` |
| Replay de orden | `EVIDENCE_INVALID` / `DUPLICATE_PURCHASE` |
| Logs desordenados en el array | Sigue `EVIDENCE_VALID` si los índices son correctos |
| Varias compras en una tx | Cada una con su ventana; claves consumidas |
| Receipt con otro `txHash` | `RECEIPT_TX_MISMATCH` |
| Evidencia incompleta | `EVIDENCE_INDETERMINATE` / `INCOMPLETE_EVIDENCE` |
| Datos malformados | `EVIDENCE_INVALID` / `MALFORMED_INPUT` |
| Fuentes de finalidad en desacuerdo | `FINALITY_CONFLICT` |
| Bloque no finalizado | `FINALITY_PENDING` |
| Evidencia invalidada (reorg sintética) | `FINALITY_CONFLICT` |

La función pura no sustituye unicidad transaccional en PostgreSQL. `usedKeys` solo simula colisiones en memoria.
