# MOC-PAY-002D.4 — Validación del preview de conciliación

| Field | Value |
|-------|-------|
| **Purpose** | Validar el preview determinista frente a ejecución, finalidad y política del snapshot. |
| **Dependencies** | [Accounting ADR](./MOC-PAY-002D4-ACCOUNTING-SEMANTICS.md) · [Preview D3](./MOC-PAY-002D3-RECONCILIATION-PREVIEW.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Security gate](./MOC-PAY-002D4-SECURITY-GATE.md) |

<!-- doc-id: payments/MOC-PAY-002D4-RECONCILIATION-VALIDATION.md -->

## Campos del preview

Orden, snapshot, política, bruto, fee MOC, pool creativo, beneficiarios, importes, transferencias atribuidas, diffs, estado de ejecución, finalidad, `accountingRecognitionStatus`, riesgos.

Constantes de seguridad:

- `executableSettlement = false`
- `fundingVerified = false`
- `onChainTransfersAlreadyExecuted = true`

## Política

La política sale de `snapshotPolicy`, no de un hardcode silencioso de “siempre current”. `requireCurrentSalesPolicy` (default true) exige v2/1000 para órdenes nuevas elegibles. Históricas usan `requireCurrentSalesPolicy: false`.
