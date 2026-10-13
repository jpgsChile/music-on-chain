# MOC-PAY-002A.1 — Revisión de seguridad del contrato

| Field | Value |
|-------|-------|
| **Purpose** | Fijar los controles del contrato de compra y la forma en que el servidor comprueba el reparto sin fiarse solo del evento. |
| **Dependencies** | [Contract spec](./MOC-PAY-002A1-CONTRACT-SPEC.md) · [PAY-002A threat model](./MOC-PAY-002A-THREAT-MODEL.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Finality](./MOC-PAY-002A1-FINALITY-VERIFICATION.md) · [Accounting](./MOC-PAY-002A1-ACCOUNTING-AND-RECONCILIATION.md) · [CTO decisions](./MOC-PAY-002A1-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A1-SECURITY-REVIEW.md -->

## Controles

| Amenaza | Control de diseño |
| --- | --- |
| Reentrancy | El `orderId` se marca usado antes de las transferencias. Un candado impide reentrar. El USDC autorizado no debe avisar al receptor. |
| Replay de firma | EIP-712 con `chainId` y `verifyingContract`, más `orderId` de un solo uso. |
| Replay entre cadenas o contratos | El dominio de la firma. El servidor además exige `84532` y el código desplegado. |
| Replay de orden | El mapping de `orderId` y la unicidad `(chainId, transactionHash, logIndex)` en el servidor. |
| Front-running | `payer` va en la firma y tiene que ser quien envía la transacción. Un tercero no ejecuta la orden con su USDC. |
| Firma falsificada | El firmante recuperado es el del constructor. No hay función para cambiarlo en la recomendación. |
| Token falso | Solo la dirección de USDC fijada. El símbolo no se consulta. |
| Token no estándar | Se exige que el saldo del contrato suba exactamente el bruto y, al final, vuelva al saldo previo. Un token con comisión o callback no pasa. |
| Beneficiario malicioso | USDC estándar no llama al destinatario. Dirección cero y el propio contrato están prohibidos. Un tope de líneas limita el gas. |
| Orden vencida | `expiresAt` firmado contra el timestamp del bloque. |
| Firmante cambiado | En el contrato inmutable, un firmante nuevo es otro despliegue. El servidor deja de aceptar el código viejo solo por decisión aparte. |
| Pausa y admin de fondos | No forman parte de la recomendación. Parar compras es dejar de firmar. |
| Transferencia directa al contrato | No dispara la compra. Esos tokens no se usan para pagar líneas. No hay barrido. |
| Fondos atrapados | Solo ese USDC enviado por fuera. La recuperación queda `BLOCKED`. |
| Lógica sustituible | No hay proxy en la recomendación. |

## Inmutable o actualizable

| Criterio | Inmutable | Proxy actualizable |
| --- | --- | --- |
| Cambio de reparto después del despliegue | No, salvo otro contrato. | Un admin puede cambiarlo. |
| Rotación de firmante | Otro despliegue. | Una función de admin. |
| Custodia por upgrade | No hay implementación nueva que desvíe saldo. | El upgrade puede hacerlo. |
| Pausa y rescate | No existen. | Suelen acompañar al admin. |
| Verificación del código | Un `extcodehash` estable. | El hash puede cambiar y el servidor tendría que fiarse del admin. |

**Recomendación, no aprobación: contrato inmutable.** Un proxy contradice la ausencia de custodia administrativa.

## Verificación que no se fía del evento

El servidor, después de la finalidad descrita en [finalidad](./MOC-PAY-002A1-FINALITY-VERIFICATION.md), acepta la compra solo si se cumple todo:

1. `chainId` `84532`.
2. La dirección del contrato está en la lista del servidor.
3. El código en ese bloque tiene el hash de runtime esperado y la versión de diseño declarada por ese bytecode.
4. El USDC del recibo es el autorizado.
5. El receipt terminó con éxito.
6. Hay `AtomicPurchaseExecuted` emitido por ese contrato, con el `orderId` y el `snapshotHash` guardados.
7. En el mismo receipt, un `Transfer` del USDC mueve el bruto del pagador al contrato, y otros `Transfer` mueven desde el contrato hasta cada dirección del snapshot, por las unidades guardadas. La suma es el bruto.
8. Esas direcciones e importes son las del snapshot del servidor, no una lista leída solo del evento.
9. El `orderId` y cada `(chainId, transactionHash, logIndex)` no se usaron antes.
10. El hash del código no coincide con un contrato que pueda emitir el evento sin haber transferido. Por eso el paso 7 es obligatorio: el evento solo acompaña; los logs de USDC son la ejecución.

Si el evento dice una distribución y los `Transfer` dicen otra, no hay `verified`. La semántica exigida al bytecode es que el evento se emite únicamente al final de una compra que ya repartió y restauró el saldo. Un contrato distinto, aunque copie el evento, falla el hash de código.
