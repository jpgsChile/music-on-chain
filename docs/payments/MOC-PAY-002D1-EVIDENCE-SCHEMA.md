# MOC-PAY-002D.1 — Esquema de evidencia

| Field | Value |
|-------|-------|
| **Purpose** | Fijar las formas tipadas de receipts, logs, evidencia normalizada y resultados del verificador offline. |
| **Dependencies** | [Verifier architecture](./MOC-PAY-002D1-VERIFIER-ARCHITECTURE.md) · [PAY-002C ABI](./MOC-PAY-002C-ABI-INTERFACE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Finality](./MOC-PAY-002D1-FINALITY-INTERFACE.md) · [Boundaries](./MOC-PAY-002D1-INTEGRATION-BOUNDARIES.md) |

<!-- doc-id: payments/MOC-PAY-002D1-EVIDENCE-SCHEMA.md -->

## Tipos fuente

Definidos en `lib/domain/payments/evidence/types.ts`.

### SyntheticReceipt

`status` (`success` | `reverted`), `transactionHash`, `blockHash`, `blockNumber`.

### SyntheticLog

`address`, `topics`, `data`, `logIndex`, `transactionHash`, `blockHash`, `blockNumber`.

### ExpectedPurchase

Campos de la autorización económica esperada más las líneas de destinatarios. El hash de destinatarios debe coincidir con `hashRecipientLines`.

### NormalizedEvidence

Resultado de una verificación válida: cadena, hashes, contrato, índice del evento, campos del evento y transferencias atribuidas con rol `pull` o `credit`. Incluye `eventId = chainId:txHash:logIndex`.

## Resultados

| Veredicto | Significado |
| --- | --- |
| `EVIDENCE_VALID` | Evento y transferencias coinciden de forma inequívoca. |
| `EVIDENCE_INVALID` | Discrepancia demostrable (token, contrato, campos, receipt, replay). |
| `EVIDENCE_INDETERMINATE` | Los datos no bastan para atribuir sin ambigüedad. |

Cada resultado lleva `reasonCode`, `orderId`, `eventId`, `transactionHash`, `blockHash`, `normalizedEvidence` y `verifierVersion`.

## Códigos de razón relevantes

`WRONG_CHAIN_ID`, `RECEIPT_REVERTED`, `EVENT_MISSING`, `FALSE_CONTRACT`, `FALSE_TOKEN`, `ORDER_MISMATCH`, `SNAPSHOT_MISMATCH`, `PAYER_MISMATCH`, `GROSS_MISMATCH`, `RECIPIENTS_HASH_MISMATCH`, `POLICY_MISMATCH`, `MISSING_PULL`, `MISSING_CREDIT`, `UNEXPECTED_TRANSFER`, `AMBIGUOUS_TRANSFER`, `LOG_INDEX_REUSED`, `DUPLICATE_PURCHASE`, `INCOMPLETE_EVIDENCE`, `MALFORMED_INPUT`.

## Decodificación

Los eventos `AtomicPurchaseExecuted` usan el ABI de `MOCAtomicPurchase.abi.json`. Los `Transfer` usan `erc20Abi` de viem. No se inventan topics.
