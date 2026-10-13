# MOC-PAY-002A.1 — Autorización del snapshot

| Field | Value |
|-------|-------|
| **Purpose** | Elegir cómo el contrato comprueba que la distribución es la del snapshot del servidor, sin aprobar una clave de firma. |
| **Dependencies** | [Contract spec](./MOC-PAY-002A1-CONTRACT-SPEC.md) · [PAY-002A verifier](./MOC-PAY-002A-VERIFIER-ARCHITECTURE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Beneficiaries](./MOC-PAY-002A1-BENEFICIARY-POLICY.md) · [Security](./MOC-PAY-002A1-SECURITY-REVIEW.md) · [CTO decisions](./MOC-PAY-002A1-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A1-SNAPSHOT-AUTHORIZATION.md -->

El comprador no puede sustituir beneficiarios ni porcentajes. La identidad económica sigue siendo `ActorRef` en el servidor. En cadena solo viajan direcciones e importes ya cerrados.

## Alternativas

| Opción | Qué garantiza | Coste | Riesgo |
| --- | --- | --- | --- |
| Firma suelta del backend | El servidor vio el snapshot. | Una firma, sin dominio. | Se puede reutilizar en otra cadena o en otro contrato si el mensaje no ata esos campos. |
| EIP-712 | El mismo dato, con `chainId` y dirección del contrato dentro del dominio. | Una firma que el contrato recupera. | Hace falta una clave firmante. Esta fase no la aprueba. |
| Registro on-chain previo | El contrato guarda el compromiso antes del pago. | Una transacción extra, y una clave que registre. | Más gas, peor experiencia, y la clave de registro tiene un poder parecido al firmante. |
| El comprador declara la lista | Nada. | El más simple. | El comprador elige beneficiarios. Queda fuera. |

## Recomendación

**EIP-712, no una decisión aprobada.** Es la opción más pequeña que ata, en un solo mensaje, `orderId`, `snapshotHash`, `payer`, bruto, USDC, vencimiento y el hash de la lista de direcciones e importes, más la cadena y el contrato. El comprador firma solo la transacción de compra. La firma del servidor va en la llamada.

El dominio EIP-712 incluye el nombre del contrato, la versión, `chainId` y `verifyingContract`. Eso corta el replay entre redes y entre despliegues. El `orderId` consumido corta el replay de la misma orden. Una firma caducada no se ejecuta. Una lista distinta no recupera el firmante.

La clave firmante, si el CTO acepta este modelo, queda fija en el constructor. No hay función para cambiarla. Rotarla es desplegar otro contrato y dejar de reconocer el código anterior. Quién custodia esa clave, y cómo se genera, queda sin aprobar.

No se recomienda un contrato actualizable para poder rotar el firmante: ese admin podría cambiar la lógica de reparto.

## Qué firma el servidor

El servidor calcula las unidades con el kernel (`assessFees` y `allocateByBps`) y guarda el snapshot. La firma cubre el hash de ese snapshot y el hash de las líneas de pago, no un porcentaje que el contrato vuelva a calcular. Así no hay un segundo motor de redondeo en cadena.

El servidor solo firma si la orden es pagable según [beneficiarios](./MOC-PAY-002A1-BENEFICIARY-POLICY.md). Una firma no es `funding verified`. El navegador no puede pedir esa transición.
