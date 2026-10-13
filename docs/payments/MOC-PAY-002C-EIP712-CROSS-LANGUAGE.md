# MOC-PAY-002C — EIP-712 entre Solidity y TypeScript

| Field | Value |
|-------|-------|
| **Purpose** | Dejar constancia de que el digest del contrato y el de viem coinciden byte a byte en vectores fijos. |
| **Dependencies** | [EIP-712 spec](./MOC-PAY-002A2-EIP712-SPEC.md) · [Audit](./MOC-PAY-002C-CONTRACT-SECURITY-AUDIT.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [ABI](./MOC-PAY-002C-ABI-INTERFACE.md) · [ECDSA](./MOC-PAY-002C-ECDSA-PROVENANCE.md) |

<!-- doc-id: payments/MOC-PAY-002C-EIP712-CROSS-LANGUAGE.md -->

TypeScript usa `hashTypedData`, `hashDomain` y `hashStruct` de viem 2.56.0. No reimplementa el ensamblado del contrato. Solidity lee `contracts/test/fixtures/eip712-vectors.json`, generado por `buildEip712Vectors()` en `lib/domain/payments/atomicPurchase/eip712Vectors.ts`.

La clave de esos vectores es el escalar de prueba `1` de Foundry. No es un firmante operativo.

## Comparaciones que pasaron

| Vector | Qué se comparó |
| --- | --- |
| Una, cuatro y dieciséis líneas | `recipientsHash`, struct hash, separador y digest |
| Orden alterado | El hash de la lista cambia |
| Importe alterado | El hash de la lista cambia |
| Snapshot, `policyVersion` y `policyIdHash` alterados | El struct hash cambia |
| Chain id distinto y contrato verificador distinto | El separador cambia |
| Pagador distinto y vencimiento distinto | El struct hash cambia |
| Firma viem del digest de una línea | `ECDSA.recover` devuelve `vm.addr(1)` |

Los typehash de `PurchaseAuthorization` y `Recipient` también coinciden. El separador guardado en un despliegue local coincide con `computeDomainSeparator(block.chainid, address(this))`.

Comando: `forge test --match-contract MOCAtomicPurchaseEip712Test`. 14 pruebas, 0 fallos.
