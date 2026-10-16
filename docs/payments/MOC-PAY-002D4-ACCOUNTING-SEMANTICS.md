# MOC-PAY-002D.4 — Semántica contable (ADR)

| Field | Value |
|-------|-------|
| **Purpose** | Decidir cómo reconocer contablemente una compra cuyos USDC ya fueron transferidos por MOCAtomicPurchase. |
| **Dependencies** | [Reconciliation preview](./MOC-PAY-002D3-RECONCILIATION-PREVIEW.md) · [Kernel economics](../backend-architecture/README.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [State machine](./MOC-PAY-002D4-EVIDENCE-STATE-MACHINE.md) · [Validation](./MOC-PAY-002D4-RECONCILIATION-VALIDATION.md) |

<!-- doc-id: payments/MOC-PAY-002D4-ACCOUNTING-SEMANTICS.md -->

## Contexto

`MOCAtomicPurchase.purchase` ya ejecuta `transferFrom` del pagador y `transfer` a cada destinatario. Un reconocimiento contable posterior **no** debe abrir un segundo payout ni crear una cuenta por cobrar al artista por fondos que ya recibió on-chain.

`recordRevenue` del kernel calcula fee + distribución. Es útil como motor de preview. Persistirlo como `EconomicRevenue` con funding verificado sigue **prohibido** en este corte.

## Decisión propuesta (pendiente CTO)

| Tema | Propuesta |
| --- | --- |
| Naturaleza del asiento | Reconocimiento de transferencia ya ejecutada, no instrucción de settlement. |
| Política | La del snapshot autorizado. Ventas nuevas elegibles: v2 / 1000 bps. Históricas: conservar bps del snapshot. |
| Invariantes | Gross = suma de créditos; fee + creative = gross; sin doble redondeo; sin doble revenue; sin SettlementIntent. |
| `executableSettlement` | Siempre `false` en preview. |
| `fundingVerified` | Siempre `false` hasta un gate CTO posterior. |

## Alternativa no implementada

Un agregado `AtomicPurchaseRecognition` distinto de `EconomicRevenue`, append-only, que cite `(chainId, txHash, logIndex)` y el snapshot, sin pasar por `SettlementIntent`. Queda diseño; no se escribe al ledger productivo aquí.

## Estado

- **Aceptado en código:** preview con política de snapshot; `onChainTransfersAlreadyExecuted: true`.
- **Propuesto:** reconocimiento futuro sin segundo settlement.
- **Pendiente CTO:** cuándo y cómo persistir reconocimiento sin activar payout.
