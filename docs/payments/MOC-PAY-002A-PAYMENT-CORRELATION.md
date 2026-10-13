# MOC-PAY-002A — Correlación orden-pago

| Field | Value |
|-------|-------|
| **Purpose** | Comparar cómo atribuir una transferencia USDC a una orden y recomendar la forma del MVP sin aprobar un contrato. |
| **Dependencies** | [AS-IS dependencies](./MOC-PAY-002A-AS-IS-DEPENDENCIES.md) · [PAY-001B settlement options](./MOC-PAY-001B-SETTLEMENT-OPTIONS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Verifier](./MOC-PAY-002A-VERIFIER-ARCHITECTURE.md) · [Domain](./MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md) · [CTO decisions](./MOC-PAY-002A-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A-PAYMENT-CORRELATION.md -->

## Hecho

Un `Transfer` de ERC-20 lleva `from`, `to` y `value`. No lleva un id de orden. Una transacción puede emitir varios `Transfer`. El hash solo no identifica una transferencia. El identificador compuesto de esta especificación es `chainId`, `transactionHash` y `logIndex`, ligado al contrato que emite el log y al `blockHash` de ese recibo.

## Alternativas

| Criterio | A. Wallet del artista y referencia externa | B. Dirección exclusiva por orden | C. Contrato que emite el id de orden | D. Reparto atómico con id de orden |
| --- | --- | --- | --- | --- |
| Correlación | Débil. Dos órdenes del mismo precio al mismo artista colisionan. | Fuerte si la dirección nace para una sola orden. | Fuerte: el id va en el log. | Fuerte: el id y el desglose van en el log. |
| Custodia | El artista recibe el bruto. MOC no lo tiene. La comisión no queda retenida. | Una EOA exclusiva obliga a alguien a tener la clave: eso es custodia. Un forwarder mínimo es un contrato. | Si el contrato retiene saldo, hay custodia. | No hay saldo retenido si la misma transacción reparte o revierte. |
| Claves | La del artista. | Una clave nueva por orden, o ninguna si el contrato empuja. | La del contrato, si existe un admin. | La del contrato. Un admin que puede desviar el bruto anula la propiedad. |
| Complejidad | Baja y ya es el fallo del checkout nativo. | Factory o cartera HD. | Un contrato receptor. | Un contrato de reparto, el de la opción A de PAY-001B. |
| Gas | Un `transfer` del fan. | Un `transfer` más el coste de crear la dirección. | Un llamado al receptor. | Un llamado que acredita a N beneficiarios. |
| UX | Una firma, sin vínculo verificable. | Una firma a una dirección opaca. | Una firma. | Una firma. |
| Replay | El mismo log puede presentarse en otra orden si solo se mira el hash. | La dirección usada no debería aceptar otra orden. | El contrato marca el id como usado. | Igual, con el reparto incluido. |
| Reorg | El log puede desaparecer. | Igual. | Igual. | Igual. |
| Pago parcial | Llega al artista y la orden queda ambigua. | El saldo queda en la dirección. | Debe revertir, o el saldo queda dentro. | Debe revertir. El fan conserva el USDC. |
| Sobrepago | Igual que el parcial. | Saldo atrapado o atribuido de más. | Debe revertir si el importe no es el del snapshot. | Igual. |
| Transferencia espontánea | Indistinguible de un pago. | Llega a una dirección que quizá ya no corresponde. | Un `transfer` directo al contrato no es la función de pago. Esos tokens pueden quedar atrapados. | Igual. |
| Fallo de contrato | No hay contrato de cobro. | El forwarder puede quedarse con el saldo. | El receptor puede quedarse con el saldo. | Si revierte, nadie cobra a medias. |
| Colaboradores | El artista recibe todo. Los demás no están en el log. | Una dirección no reparte. | El log no paga a los colaboradores. | El snapshot cabe en la llamada. |
| 90/10 | No se retiene en la misma transacción. | No. | No, salvo que el contrato sea D. | Sí, si el contrato usa los bps del snapshot y no otra fórmula. |
| Auditoría | El libro no puede probar la orden. | Prueba la dirección, no el reparto. | Prueba la orden y el bruto. | Prueba la orden, el bruto y el reparto. |
| Escalabilidad | Empeora con colisiones de precio. | Una dirección por orden. | Un contrato, muchas órdenes. | Más beneficiarios, más gas en la compra. |
| Fondos bloqueados | No en un contrato de MOC. El artista ya cobró de más o de menos. | Alto si nadie barre la dirección. | Alto si el contrato guarda USDC. | Bajo si no hay saldo residual. Alto si alguien transfiere USDC al contrato sin usar la función. |

## Recomendación

**D es la única alternativa que atribuye el bruto a una orden, retiene el 90/10 y paga a los colaboradores sin dejar a MOC como custodio.** Depende de un contrato que este documento no aprueba y no especifica en Solidity.

A no sirve para el MVP: la referencia externa no cabe en el `Transfer`. B con una EOA es custodia de la clave. C que solo guarda el USDC es custodia del contrato. C que en la misma transacción reparte según el snapshot es D con otro nombre.

Hasta que ese contrato exista y el CTO lo acepte, el verificador puede probarse con logs sintéticos de esa forma y debe negarse a marcar `verified` si el emisor no es el contrato aprobado. Hoy no hay contrato aprobado.

## Identificador

La clave de uso único es `(chainId, transactionHash, logIndex)` del evento de orden, no del primer `Transfer` que aparezca. El verificador exige además que en el mismo recibo exista un `Transfer` del token autorizado, desde el pagador, hacia el contrato, por el importe del snapshot. Si hay varios `Transfer`, se usa el que el evento de orden señala. Un log de otro contrato, aunque sea USDC, no atribuye la orden.
