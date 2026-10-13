# MOC-PAY-002C — ABI e interfaz TypeScript

| Field | Value |
|-------|-------|
| **Purpose** | Fijar el ABI local y las funciones puras que el backend podrá usar después, sin firmar ni enviar transacciones. |
| **Dependencies** | [Backend contract](./MOC-PAY-002B-BACKEND-INTEGRATION-CONTRACT.md) · [Cross-language](./MOC-PAY-002C-EIP712-CROSS-LANGUAGE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Readiness](./MOC-PAY-002C-INTEGRATION-READINESS.md) · [Audit](./MOC-PAY-002C-CONTRACT-SECURITY-AUDIT.md) |

<!-- doc-id: payments/MOC-PAY-002C-ABI-INTERFACE.md -->

## ABI

Archivo: `lib/domain/payments/atomicPurchase/MOCAtomicPurchase.abi.json`.

Se regenera con:

```text
forge inspect MOCAtomicPurchase abi --json
```

Incluye el constructor `(address token_, address signer_)`, `purchase`, las lecturas `domainSeparator`, `hashRecipients`, `structHash`, `authorizationDigest`, `computeDomainSeparator` y `computeDigest`, el evento `AtomicPurchaseExecuted` y los errores custom. No contiene direcciones de token, firmante ni contrato.

## Módulo

| Archivo | Rol |
| --- | --- |
| `lib/domain/payments/atomicPurchase/eip712.ts` | Typed data, hashes y digest. No firma. |
| `lib/domain/payments/atomicPurchase/interface.ts` | Codifica `purchase` y decodifica el evento. |
| `lib/domain/payments/atomicPurchase/settlementMatch.ts` | Atribuye líneas a logs `Transfer` sintéticos. No escribe contabilidad. |

`preparePurchaseTypedData` devuelve el objeto EIP-712. Quien firme, más adelante, lo hará fuera de este módulo.

## Atribución de liquidación

`attributeAtomicPurchase` exige suma igual al bruto, direcciones estrictamente crecientes, hash de destinatarios igual al observado, un `Transfer` del pagador al contrato por el bruto y un `Transfer` del contrato a cada línea por su importe. Cada log se usa una vez. La identidad es `(chainId, contrato, orderId)` y `(chainId, txHash, logIndex)`. El `txHash` solo no acredita la compra. Una misma transacción puede traer otros `Transfer`; no se usan si no coinciden.

Esto no crea `EconomicRevenue` ni `EconomicEntitlement`.
