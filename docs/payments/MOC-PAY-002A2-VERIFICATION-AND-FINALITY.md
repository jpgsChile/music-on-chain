# MOC-PAY-002A.2 — Verificación y finalidad

| Field | Value |
|-------|-------|
| **Purpose** | Definir el evento, los identificadores y la comprobación de finalidad con APIs de nodo, sin plazos inventados. |
| **Dependencies** | [PAY-002A.1 finality](./MOC-PAY-002A1-FINALITY-VERIFICATION.md) · [ERC-20](./MOC-PAY-002A2-ERC20-SECURITY.md) · [Base transaction finality](https://docs.base.org/specifications/transactions/transaction-finality) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Accounting](./MOC-PAY-002A2-ACCOUNTING-INVARIANTS.md) · [Decision matrix](./MOC-PAY-002A2-CTO-DECISION-MATRIX.md) |

<!-- doc-id: payments/MOC-PAY-002A2-VERIFICATION-AND-FINALITY.md -->

## Evento

```text
event AtomicPurchaseExecuted(
  bytes32 indexed orderId,
  bytes32 snapshotHash,
  address indexed payer,
  address indexed token,
  uint256 grossAmount,
  bytes32 recipientsHash,
  uint32 policyVersion,
  bytes32 policyIdHash
);
```

Se emite una vez, después de los pasos de saldo. Si la transacción revierte, el evento no existe.

El evento demuestra que ese bytecode decidió emitir. No demuestra por sí solo que el USDC se movió. Esa prueba son los logs `Transfer(address,address,uint256)` del token autorizado en el mismo receipt.

## Identificadores

| Hecho | Clave única |
| --- | --- |
| Compra | `(chainId, purchaseContract, orderId)` y también `(chainId, transactionHash, purchaseLogIndex)` |
| Línea de settlement | `(chainId, transactionHash, transferLogIndex)` del `Transfer` hacia esa dirección |

Un `Transfer` no se reutiliza para otra línea ni para otra orden.

## Lista de comprobación

Contrato en la lista del servidor. `eth_getCode` en el bloque del receipt, y su hash igual al bytecode esperado. `eth_chainId` igual a `84532` (`0x14a34`). Token igual al autorizado. Receipt con `status` de éxito. `orderId`, `snapshotHash`, `payer` y bruto iguales al snapshot. Destinatarios e importes iguales a las líneas guardadas, leídos de los `Transfer`, no solo del evento. Esas claves sin uso previo. Finalidad como sigue.

Si el evento y los `Transfer` discrepan, no hay `verified`.

## Qué es `finalized` en Base Sepolia

Según la documentación de Base consultada para PAY-002A, la finalidad del batch en L1 es el punto en que el batch lleva al menos dos épocas de Ethereum. En un nodo de rollup compatible con la API de Optimism, la etiqueta de bloque `finalized` es la cabeza L2 que ese nodo asocia a ese anclaje. No es la ventana de retiro a Ethereum y no es un número de confirmaciones elegido por MOC.

## APIs

Sobre cada proveedor, en este orden:

1. `eth_chainId`.
2. `eth_getTransactionReceipt` con el hash candidato.
3. `eth_getBlockByHash` con el `blockHash` del receipt.
4. `eth_getBlockByNumber` con el número de ese bloque, en hexadecimal, no con una etiqueta. El hash tiene que coincidir.
5. `eth_getBlockByNumber` con el parámetro `finalized`.

La compra puede pasar a `verified` solo si el número del receipt es menor o igual que el de esa cabeza y el hash del paso 4 sigue igual.

Hacen falta dos URL de operadores distintos. No cuentan dos claves del mismo proveedor ni un proxy delante del mismo nodo. Si no se puede mostrar esa separación, la verificación viva no arranca. Las pruebas locales pueden usar un solo nodo simulado; eso no autoriza Sepolia.

| Situación | Acción |
| --- | --- |
| El proveedor responde error a `finalized` | No se sustituye por `latest` ni por `safe`. No hay `verified`. |
| Los dos proveedores no coinciden en el hash o en la cabeza | No hay `verified`. Se registra el desacuerdo. Se puede reintentar. |
| Antes de `verified`, el hash del bloque cambia | `EVIDENCE_INVALIDATED`. Sin revenue. |
| Después de `verified`, una reorg o un desacuerdo nuevo | No se reescribe el revenue. Se anexa un incidente. |

No se espera un plazo fijo ni se cuentan bloques de L2.
