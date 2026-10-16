# MOC-PAY-002D.4 — Finalidad por ascendencia

| Field | Value |
|-------|-------|
| **Purpose** | Exigir pertenencia del bloque de compra a la cadena finalizada mediante parentHash, no solo por altura. |
| **Dependencies** | [Finality policy D3](./MOC-PAY-002D3-FINALITY-POLICY.md) · [RPC adapter](./MOC-PAY-002D3-RPC-ADAPTER-CONTRACT.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Security gate](./MOC-PAY-002D4-SECURITY-GATE.md) |

<!-- doc-id: payments/MOC-PAY-002D4-FINALITY-ANCESTRY.md -->

## Regla

`purchaseBlockNumber <= finalizedBlockNumber` **no** es prueba suficiente.

`evaluateBaseSepoliaFinality` exige:

1. Dos operadores independientes (`operatorId` distintos).
2. Cabecera del hash de compra en ambas fuentes, con altura exacta.
3. Consistencia altura↔hash en `getBlockHeader(number)`.
4. Tip `finalized` coincidente.
5. Caminata `parentHash` desde el tip hasta el hash de compra en ambas fuentes.
6. Número de pasos de ascendencia coincidente.

## Resultados

| Situación | Estado |
| --- | --- |
| Ascendencia verificada | `FINALITY_CONFIRMED` / `ANCESTRY_VERIFIED` |
| Tip no disponible / proveedor caído | `FINALITY_PENDING` |
| Orphan / tip discordante / mismo operador | `FINALITY_CONFLICT` |
| Caminata agotada | `FINALITY_PENDING` / `ANCESTRY_INSUFFICIENT` |

## Límite de seguridad

La etiqueta `finalized` de un nodo Base Sepolia es una afirmación del operador sobre el ancla L1 que conoce. No es irreversibilidad absoluta de Ethereum L1. Dos endpoints del mismo operador se rechazan.
