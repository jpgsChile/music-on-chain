# MOC-PAY-002B — Hallazgos de seguridad

| Field | Value |
|-------|-------|
| **Purpose** | Registrar la revisión local del contrato de compra atómica y los riesgos que siguen abiertos. |
| **Dependencies** | [Implementation](./MOC-PAY-002B-CONTRACT-IMPLEMENTATION.md) · [Threat model 002A.1](./MOC-PAY-002A1-SECURITY-REVIEW.md) · [Decision matrix](./MOC-PAY-002A2-CTO-DECISION-MATRIX.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Tests](./MOC-PAY-002B-TEST-EVIDENCE.md) · [Gas](./MOC-PAY-002B-GAS-REPORT.md) · [ERC-20](./MOC-PAY-002A2-ERC20-SECURITY.md) |

<!-- doc-id: payments/MOC-PAY-002B-SECURITY-FINDINGS.md -->

Revisión del código local. No es una auditoría externa ni una autorización de despliegue. No se añadieron funciones de administración, pausa, barrido ni rotación.

## Controles revisados

| Tema | Resultado local |
| --- | --- |
| Replay de orden | `orderId` se marca antes del token. La segunda llamada revierte. |
| Replay entre cadenas o contratos | El dominio ata `chainId` y `address(this)`. Las pruebas de cadena y de otra instancia revierten. |
| Reentrancy | El candado y la marca preceden a las llamadas. El token que reentra no cobra dos veces. |
| Front-running del pago | `payer` tiene que ser `msg.sender`. Un tercero no ejecuta la orden. |
| Firma maleable | `s` alto revierte con `ECDSAInvalidSignatureS`. |
| Separación de dominio | Nombre, versión, cadena y contrato verificador. |
| Consumo único | La marca revierte con el resto de la transacción si el token falla. Un reintento posterior puede pagar una sola vez. |
| Token malicioso | Fee-on-transfer revierte por delta de saldo. `transferFrom` que revierte no deja la orden consumida. |
| Transferencia inesperada | El saldo donado permanece y no paga líneas. |
| Fondos atrapados | Sigue sin haber barrido. Un envío directo puede quedar en el contrato. |
| Desbordamiento | Aritmética de Solidity 0.8. La suma que desborda revierte y no consume la orden. |
| Denegación de servicio | Como mucho 16 líneas. Un destinatario que revierte anula esa compra, no el contrato. |
| Firmante comprometido | No hay rotación. Parar de firmar es una decisión de servidor. Las firmas ya hechas viven hasta `expiresAt`. |
| Constructor | Token o firmante nulos revierten. |
| Inmutabilidad | Token, firmante y separador de dominio son `immutable`. No hay proxy. |
| Eventos | Uno tras el reparto. Cero si la transacción revierte. |
| Atomicidad | Fallo de una línea o del cobro deshace saldo y consumo. |

## Hallazgos

| Id | Severidad | Estado | Hallazgo |
| --- | --- | --- | --- |
| PAY002B-01 | INFORMATIONAL | OPEN | El separador EIP-712 se fija en el constructor con el `chainId` de ese momento. No se recalcula en cada compra. |
| PAY002B-02 | INFORMATIONAL | OPEN | `ECDSA.sol` aplica la regla de `s` de OpenZeppelin v5.0.2 y no es el archivo upstream completo. No hay hash de artefacto auditado. |
| PAY002B-03 | INFORMATIONAL | OPEN | SafeERC20 no está en el repositorio. La llamada replica su criterio de éxito y añade el delta de saldo. |
| PAY002B-04 | MEDIUM | OPEN | Un ERC-20 enviado directo al contrato queda atrapado. El barrido sigue sin autorización. |
| PAY002B-05 | MEDIUM | OPEN | No hay rotación del firmante. La custodia de la clave sigue sin decisión. Esta fase no generó ni leyó una clave operativa. |
| PAY002B-06 | MEDIUM | OPEN | El gas y el token observados son de `MockUSDC` en EVM local. No describen Base Sepolia ni el USDC candidato. |
| PAY002B-07 | INFORMATIONAL | OPEN | No se ejecutaron transacciones concurrentes. Solo reintentos secuenciales. |
| PAY002B-08 | INFORMATIONAL | OPEN | `AtomicPurchaseExecuted` no demuestra los logs `Transfer`. |

No hay hallazgo CRITICAL ni HIGH sobre el comportamiento local frente a la especificación. PAY002B-04 y PAY002B-05 ya estaban abiertos antes de escribir el contrato y no se cierran aquí.
