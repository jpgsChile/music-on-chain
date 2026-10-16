# MOC-PAY-002D.4 — Máquina de estados de evidencia

| Field | Value |
|-------|-------|
| **Purpose** | Separar formalmente validación de ejecución, finalidad y reconocimiento contable. |
| **Dependencies** | [Persistence](./MOC-PAY-002D2-PERSISTENCE-ARCHITECTURE.md) · [Accounting](./MOC-PAY-002D4-ACCOUNTING-SEMANTICS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Security gate](./MOC-PAY-002D4-SECURITY-GATE.md) |

<!-- doc-id: payments/MOC-PAY-002D4-EVIDENCE-STATE-MACHINE.md -->

## Tres planos

| Plano | Campo | Valores |
| --- | --- | --- |
| ExecutionValidation | `evidenceStatus` | OBSERVED → EXECUTION_VALID / INVALID / INDETERMINATE / CONFLICTED; EXECUTION_VALID → CONFLICTED / REORG_DETECTED |
| FinalityValidation | `finalityStatus` | NONE → PENDING / CONFIRMED / CONFLICT; CONFIRMED → CONFLICT (reorg) |
| AccountingRecognition | `accountingRecognitionStatus` | NONE → PREVIEW_ONLY / BLOCKED |

`executionValidatedAt` sustituye a `verifiedAt`. No significa `funding=verified`.

## Prohibiciones

- Un plano no sustituye a otro por implicación.
- `INVALID`, `CONFLICTED` y `REORG_DETECTED` no pueden convertirse en reconocimiento económico.
- En este corte, `accountingAllowedFor` siempre es falso para reconocimiento productivo; solo `PREVIEW_ONLY`.
- Una observación `INVALID` no crea `OrderBinding` y no bloquea una evidencia `EXECUTION_VALID` posterior en otro `(txHash, logIndex)`.

Implementación: `lib/domain/payments/evidence/persistence/stateMachine.ts`.
