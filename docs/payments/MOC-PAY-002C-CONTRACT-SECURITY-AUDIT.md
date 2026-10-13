# MOC-PAY-002C — Auditoría local del contrato

| Field | Value |
|-------|-------|
| **Purpose** | Registrar la revisión línea por línea de `MOCAtomicPurchase` y los defectos corregidos en esta fase. |
| **Dependencies** | [PAY-002B implementation](./MOC-PAY-002B-CONTRACT-IMPLEMENTATION.md) · [EIP-712 spec](./MOC-PAY-002A2-EIP712-SPEC.md) · [ERC-20](./MOC-PAY-002A2-ERC20-SECURITY.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [ECDSA](./MOC-PAY-002C-ECDSA-PROVENANCE.md) · [Cross-language](./MOC-PAY-002C-EIP712-CROSS-LANGUAGE.md) · [Static analysis](./MOC-PAY-002C-STATIC-ANALYSIS.md) · [Readiness](./MOC-PAY-002C-INTEGRATION-READINESS.md) |

<!-- doc-id: payments/MOC-PAY-002C-CONTRACT-SECURITY-AUDIT.md -->

Revisión local. No es una auditoría de mainnet ni una autorización de despliegue.

## Lo que el contrato hace

El constructor fija token y firmante, rechaza `address(0)` y calcula el separador EIP-712 con `block.chainid` y `address(this)`. No hay proxy, pausa, owner, barrido ni retiro.

`purchase` rechaza orden cero, vencimiento, pagador distinto de `msg.sender`, token distinto, orden consumida, lista inválida y firma inválida. `v` tiene que ser 27 o 28. Después marca `orderId`, cobra el bruto y paga cada línea. El saldo del contrato al final tiene que ser el de apertura. El pagador tiene que bajar exactamente el bruto y cada destinatario tiene que subir exactamente su línea. El evento se emite al terminar.

## Diferencias que siguen

| Punto | Estado |
| --- | --- |
| El separador queda fijo en el constructor | Sigue así. Una firma de otra cadena no verifica. |
| La lista se valida antes de ECDSA | Sigue así. La marca de consumo sigue estando antes del token. |
| El hash del struct usa ensamblado | Comparado byte a byte con viem. Coincide. |
| SafeERC20 no está en el repositorio | La llamada burbujea el revert, rechaza `false` y exige los dos deltas de saldo. |

## Hallazgos

| Id | Severidad | Estado | Hallazgo |
| --- | --- | --- | --- |
| PAY002C-01 | HIGH | FIXED | Un token podía descontar al contrato la cantidad exacta y acreditar al destinatario una unidad menos. La compra pasaba. Ahora el saldo del destinatario tiene que aumentar exactamente el importe de la línea, y el del pagador tiene que bajar exactamente el bruto. |
| PAY002C-02 | HIGH | FIXED | El archivo ECDSA no era el de OpenZeppelin v5.0.2. Se reemplazó por la copia byte a byte. |
| PAY002C-03 | LOW | FIXED | `purchase` rechaza `v` distinto de 27 o 28 antes de `ecrecover`. En este EVM la librería ya rechazaba `v` 0, 1 y 29. La comprobación deja el criterio de la spec explícito. |
| PAY002C-04 | MEDIUM | OPEN | Un ERC-20 enviado directo al contrato sigue atrapado. No hay barrido. |
| PAY002C-05 | MEDIUM | OPEN | El firmante no rota. La custodia de la clave no está decidida. Esta fase no usó una clave operativa. |
| PAY002C-06 | MEDIUM | OPEN | El gas medido es de `MockUSDC` en EVM local. |
| PAY002C-07 | INFORMATIONAL | OPEN | `purchase` recibe `v`, `r` y `s`. No acepta una firma compacta de 64 bytes. La librería sí recupera la forma `r, vs`, y esa ruta se probó aparte. |
| PAY002C-08 | INFORMATIONAL | OPEN | El evento no demuestra los logs `Transfer`. |

No quedan hallazgos CRITICAL ni HIGH abiertos. PAY002C-04 y PAY002C-05 ya estaban abiertos antes de esta fase.
