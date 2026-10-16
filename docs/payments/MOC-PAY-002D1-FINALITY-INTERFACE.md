# MOC-PAY-002D.1 — Interfaz de finalidad

| Field | Value |
|-------|-------|
| **Purpose** | Definir la evaluación pura de evidencias sintéticas de finalidad, separada de la verificación de ejecución. |
| **Dependencies** | [PAY-002A.1 finality](./MOC-PAY-002A1-FINALITY-VERIFICATION.md) · [Verifier architecture](./MOC-PAY-002D1-VERIFIER-ARCHITECTURE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Evidence schema](./MOC-PAY-002D1-EVIDENCE-SCHEMA.md) · [Boundaries](./MOC-PAY-002D1-INTEGRATION-BOUNDARIES.md) |

<!-- doc-id: payments/MOC-PAY-002D1-FINALITY-INTERFACE.md -->

## Función

`evaluateFinalityEvidence(evidence)` en `lib/domain/payments/evidence/finality.ts`.

No selecciona RPC reales. No inventa confirmaciones. No escribe `EconomicRevenue`.

## Entrada sintética

| Campo | Rol |
| --- | --- |
| `observedBlockNumber` / `observedBlockHash` | Bloque del receipt observado. |
| `finalizedChain` | Cadena finalizada presentada (número → hash). |
| `sourceA` / `sourceB` | Dos vistas independientes del mismo bloque. |
| `invalidated` | Marca de invalidación sintética (reorg / evidencia rota). |

## Estados

| Estado | Condición |
| --- | --- |
| `VALID_EXECUTION` | La finalidad no puede evaluarse por evidencia incompleta. No afirma confirmación. |
| `FINALITY_PENDING` | Fuentes de acuerdo, pero el bloque no está en la cadena finalizada presentada. |
| `FINALITY_CONFIRMED` | Bloque incluido en la cadena finalizada y ambas fuentes reportan el mismo hash. |
| `FINALITY_CONFLICT` | Evidencia invalidada, fuentes en desacuerdo, o hash incompatible. |

Ninguno de estos estados se convierte automáticamente en ingreso contable. Un `EVIDENCE_VALID` más `FINALITY_CONFIRMED` sigue siendo observación tipada, no `funding=verified`.
