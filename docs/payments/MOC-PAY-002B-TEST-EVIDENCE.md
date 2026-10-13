# MOC-PAY-002B — Evidencia de pruebas locales

| Field | Value |
|-------|-------|
| **Purpose** | Registrar qué pruebas EVM locales se ejecutaron para `MOCAtomicPurchase` y cuáles quedaron fuera. |
| **Dependencies** | [Implementation](./MOC-PAY-002B-CONTRACT-IMPLEMENTATION.md) · [EIP-712](./MOC-PAY-002A2-EIP712-SPEC.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Gas](./MOC-PAY-002B-GAS-REPORT.md) · [Security](./MOC-PAY-002B-SECURITY-FINDINGS.md) |

<!-- doc-id: payments/MOC-PAY-002B-TEST-EVIDENCE.md -->

Entorno: Foundry 1.8.5, solc 0.8.24, EVM `paris`, optimizador 200. Comando: `forge test --match-contract MOCAtomicPurchaseTest`. Cuentas derivadas de las claves de prueba `1`, `2`, `3` y `4` mediante `vm.addr`. No son claves operativas y no se escribieron en Git.

## Resultado

40 pruebas del contrato de compra, todas pasadas en EVM local, después de añadir la prueba de desbordamiento. La primera corrida útil, antes de esa prueba extra, fue 39/39. La repetición final incluye las 40.

| # | Caso | Prueba | Resultado |
| --- | --- | --- | --- |
| 1 | Un beneficiario | `test_validOneRecipient` | PASS |
| 2 | Cuatro | `test_validFourRecipients` | PASS |
| 3 | Ocho | `test_validEightRecipients` | PASS |
| 4 | Dieciséis | `test_validSixteenRecipients` | PASS |
| 5 | Reparto exacto | `test_exactSplit` | PASS |
| 6 | Destinatario que revierte | `test_revertIfRecipientFails` | PASS |
| 7 | `transferFrom` que revierte | `test_revertIfTransferFromFails` | PASS |
| 8 | Allowance insuficiente | `test_insufficientAllowance` | PASS |
| 9 | Balance insuficiente | `test_insufficientBalance` | PASS |
| 10 | Orden duplicada | `test_duplicateOrder` | PASS |
| 11 | Firma inválida | `test_invalidSignature` | PASS |
| 12 | Firma maleable | `test_malleableSignature` | PASS |
| 13 | Firma vencida | `test_expiredSignature` | PASS |
| 14 | Pagador incorrecto | `test_wrongPayer` | PASS |
| 15 | Token incorrecto | `test_wrongToken` | PASS |
| 16 | Contrato incorrecto | `test_wrongContract` | PASS |
| 17 | Chain id incorrecto | `test_wrongChainId` | PASS |
| 18 | Snapshot alterado | `test_alteredSnapshot` | PASS |
| 19 | Lista alterada | `test_alteredRecipientList` | PASS |
| 20 | Destinatarios duplicados | `test_duplicateRecipients` | PASS |
| 21 | Direcciones no ordenadas | `test_unsortedRecipients` | PASS |
| 22 | Dirección nula | `test_zeroRecipient` | PASS |
| 23 | Importe cero | `test_zeroAmount` | PASS |
| 24 | Suma menor | `test_sumBelowGross` | PASS |
| 25 | Suma mayor | `test_sumAboveGross` | PASS |
| 26 | Más de dieciséis | `test_moreThanSixteenRecipients` | PASS |
| 27 | Reentrancy | `test_reentrancyDoesNotPayTwice` | PASS |
| 28 | Token con fee | `test_adversarialFeeOnTransfer` | PASS |
| 29 | Transferencia directa previa | `test_priorDirectTransferIsNotSpent` | PASS |
| 30 | Sin retención | `test_validPurchaseRetainsNothing` | PASS |
| 31 | Evento una vez | `test_eventEmittedOnce` | PASS |
| 32 | Sin evento tras revertir | `test_revertDoesNotPersistEvent` | PASS |
| 33 | Reintento tras revertir | `test_retryAfterRevertSucceeds` | PASS |
| 34 | Firma de otra instancia | `test_signatureForAnotherInstanceFails` | PASS |
| 35 | Reintentos secuenciales | `test_sequentialAttemptsOnSameOrder` | PASS |

Pruebas adicionales: constructor con token cero, constructor con firmante cero, límite exacto de `expiresAt`, y desbordamiento de la suma.

## Omitidas

| Prueba | Estado |
| --- | --- |
| Transacciones concurrentes reales sobre la misma orden | NOT_EXECUTED. Foundry ejecuta una transacción cada vez. El sustituto es el reintento secuencial, que revierte por `AlreadyConsumed`. |
| Fork, Base Sepolia, mainnet | NOT_EXECUTED. Prohibidas en esta fase. |
| `slither` u otro analizador externo | NOT_EXECUTED. No está instalado. El análisis disponible es el de solc 0.8.24. |
| Verificación de logs `Transfer` contra un recibo de red | Fuera de fase. El evento local se contó; eso no certifica USDC. |

`forge test --no-match-contract MOCAtomicPurchaseTest` ejecutó la suite local de `MOCSettlement`: 13 pruebas pasadas, 0 fallos, sin RPC público. `slither` no está instalado.
