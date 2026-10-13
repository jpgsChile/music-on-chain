# MOC-PAY-002A.2 — Esquema EIP-712

| Field | Value |
|-------|-------|
| **Purpose** | Fijar la codificación de la autorización de compra para un solo contrato y una sola cadena, sin escribir Solidity. |
| **Dependencies** | [PAY-002A.1 authorization](./MOC-PAY-002A1-SNAPSHOT-AUTHORIZATION.md) · [PAY-002A.1 contract](./MOC-PAY-002A1-CONTRACT-SPEC.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Signer](./MOC-PAY-002A2-SIGNER-SECURITY.md) · [Recipients](./MOC-PAY-002A2-RECIPIENTS-AND-GAS.md) · [Decision matrix](./MOC-PAY-002A2-CTO-DECISION-MATRIX.md) |

<!-- doc-id: payments/MOC-PAY-002A2-EIP712-SPEC.md -->

Esto no es un contrato. La recomendación no aprueba una clave.

## Dominio

| Campo | Valor |
| --- | --- |
| `EIP712Domain.name` | `Music On Chain Atomic Purchase` |
| `EIP712Domain.version` | `1` |
| `chainId` | El de la red donde está desplegado el contrato. En la POC de Sepolia tiene que ser `84532`. No viaja como argumento del comprador: el contrato usa `block.chainid`. |
| `verifyingContract` | `address(this)`. Una firma de otro despliegue no recupera a este firmante. |

El tipo de dominio es el estándar: `EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)`.

## Estructura firmada

```text
PurchaseAuthorization(
  bytes32 orderId,
  bytes32 snapshotHash,
  address payer,
  address token,
  uint256 grossAmount,
  uint256 expiresAt,
  bytes32 recipientsHash,
  uint32 policyVersion,
  bytes32 policyIdHash
)
```

`policyIdHash` acompaña a la versión porque en el kernel la versión `1` existe tanto en `moc-product-fee-v1` como en `moc-redemption-fee-v1`. La versión sola no identifica la política. `policyIdHash` es `keccak256` de los bytes UTF-8 del `policyId`, sin espacios. Para una venta vigente: `policyVersion = 2` y el hash de `moc-product-fee-v2`.

El contrato no recalcula los 1000 bps. Comprueba que la firma cubre esos dos campos. El servidor, al verificar, exige que coincidan con el snapshot guardado y con la política v2. Una firma de redención o de la política histórica no sirve para esta compra.

## Hash de destinatarios

La lista no entra en el struct dinámico. Entra ya resumida, para que la codificación EIP-712 sea estática.

Cada línea es `Recipient(address account,uint256 amount)`.

`recipientsHash` es `keccak256` de la concatenación, en el orden canónico, de `keccak256(abi.encode(RECIPIENT_TYPEHASH, account, amount))` por línea. Es el hash de array de EIP-712.

Orden canónico: `account` estrictamente creciente como entero de 20 bytes. El contrato no reordena. Si la lista llega desordenada, repetida o vacía, revierte. Así dos permutaciones no comparten firma.

Direcciones: en cadena son 20 bytes. Fuera de cadena se comparan en minúsculas. El checksum no cambia el valor. Una dirección que no decodifica a 20 bytes no se firma.

## Ejecución única y fallos

`orderId` distinto de cero se marca consumido antes de mover USDC. Una segunda ejecución revierte aunque la firma siga siendo válida.

| Caso | Resultado |
| --- | --- |
| Misma firma, otro `chainId` o otro contrato | El dominio no coincide. |
| `orderId` ya consumido | Reverte. |
| `block.timestamp > expiresAt` | Reverte. En el segundo exacto de `expiresAt` todavía vale. |
| `v` distinto de 27 o 28, `s` maleable, o recuperado `address(0)` | Reverte. Se exige el criterio de ECDSA que rechaza la forma maleable. |
| Firmante distinto del constructor | Reverte. No hay evento. |
| Otro `msg.sender` reenvía la llamada | Reverte, porque `payer` tiene que ser quien envía la transacción. No puede adelantarse un tercero y pagar la orden. |
