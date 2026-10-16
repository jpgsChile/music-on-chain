# MOC-PAY-002D.3 — Contrato del adaptador RPC

| Field | Value |
|-------|-------|
| **Purpose** | Definir el puerto de infraestructura para recuperar receipts, bloques y metadatos sin conectar a RPC reales en este corte. |
| **Dependencies** | [PAY-002D.1 verifier](./MOC-PAY-002D1-VERIFIER-ARCHITECTURE.md) · [Finality policy](./MOC-PAY-002D3-FINALITY-POLICY.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Test evidence](./MOC-PAY-002D-INTEGRATION-TEST-EVIDENCE.md) · [Risks](./MOC-PAY-002D-REMAINING-RISKS.md) |

<!-- doc-id: payments/MOC-PAY-002D3-RPC-ADAPTER-CONTRACT.md -->

## Puerto

`PaymentRpcPort` en `lib/domain/payments/evidence/rpc/port.ts`:

- `getChainId`
- `getTransactionReceipt`
- `getBlockHeader`
- `getFinalizedBlock`
- `getContractCode` (incluye `bytecodeFingerprint` para una política futura)
- `getTokenMetadata`

## Políticas

| Política | Valor conceptual |
| --- | --- |
| Timeout | 5 s, 2 reintentos, backoff 250 ms |
| Rate limit | 10 req/s por proveedor |
| Circuit breaker | 5 fallos, cooldown 30 s |
| Errores | `TIMEOUT`, `RATE_LIMITED`, `PROVIDER_UNAVAILABLE`, `WRONG_CHAIN`, `NOT_FOUND`, `CIRCUIT_OPEN`, `MALFORMED_RESPONSE` |

## Implementación en este corte

Solo `createMockPaymentRpc`. No hay endpoints operativos. No hay sockets de red.

## Etapas de evidencia

`RETRIEVED` → `AUTHENTICATED` → `FINALIZED`. Autenticada no implica finalizada.
