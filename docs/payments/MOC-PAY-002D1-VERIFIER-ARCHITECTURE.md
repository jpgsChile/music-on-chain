# MOC-PAY-002D.1 — Arquitectura del verificador offline

| Field | Value |
|-------|-------|
| **Purpose** | Describir el verificador puro de evidencias de compra atómica con receipts y logs sintéticos, sin RPC ni escritura contable. |
| **Dependencies** | [PAY-002A verifier](./MOC-PAY-002A-VERIFIER-ARCHITECTURE.md) · [PAY-002C ABI](./MOC-PAY-002C-ABI-INTERFACE.md) · [Evidence schema](./MOC-PAY-002D1-EVIDENCE-SCHEMA.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Finality](./MOC-PAY-002D1-FINALITY-INTERFACE.md) · [Boundaries](./MOC-PAY-002D1-INTEGRATION-BOUNDARIES.md) · [Adversarial](./MOC-PAY-002D1-ADVERSARIAL-TESTS.md) |

<!-- doc-id: payments/MOC-PAY-002D1-VERIFIER-ARCHITECTURE.md -->

## Función

`verifyAtomicPurchaseEvidence(input)` vive en `lib/domain/payments/evidence/`. Es determinista. No abre red, no lee base de datos, no toca secretos y no produce efectos secundarios.

La autoridad de la comparación es el `PurchaseOrder` esperado y el snapshot económico inmutable construidos en el servidor. Campos aportados por el navegador no mandan.

## Entrada

| Campo | Rol |
| --- | --- |
| `expected` | Orden y snapshot: `orderId`, `snapshotHash`, pagador, token, bruto, `recipientsHash`, política y líneas. |
| `authorizedContract` | Emisor autorizado de `AtomicPurchaseExecuted`. |
| `expectedChainId` | Debe ser `84532`. |
| `expectedToken` | Token autorizado. |
| `receipt` | Receipt sintético con estado, `transactionHash`, `blockHash` y `blockNumber`. |
| `logs` | Logs sintéticos de la misma transacción y bloque. |
| `purchaseEventLogIndex` | Identidad del evento junto con `chainId` y `transactionHash`. |
| `usedKeys` | Claves ya consumidas en la sesión. Sustituto puro de unicidad; no escribe PostgreSQL. |

La finalidad no entra aquí. Se evalúa con `evaluateFinalityEvidence`.

## Salida

`EVIDENCE_VALID`, `EVIDENCE_INVALID` o `EVIDENCE_INDETERMINATE`, con código de razón, ids, hashes, evidencia normalizada y `verifierVersion = moc-pay-002d1-v1`.

No hay `funding=verified`. No hay settlement ejecutable.

## Correlación

1. Cadena `84532` y receipt exitoso.
2. Evento en el `logIndex` indicado, emitido por el contrato autorizado, decodificado con el ABI versionado.
3. Campos del evento idénticos al esperado.
4. Ventana de logs: desde el evento de compra anterior (si existe) hasta el índice del evento actual, exclusive.
5. Atribución inequívoca de `Transfer` del token autorizado dentro de esa ventana.

La identidad de observación es `(chainId, transactionHash, logIndex)`. Un `txHash` solo no acredita una compra.
