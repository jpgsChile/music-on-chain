# MOC-PAY-002A — Amenazas del cobro verificado

| Field | Value |
|-------|-------|
| **Purpose** | Clasificar las amenazas de atribuir un USDC real a una orden y la prueba que PAY-002B tendrá que mostrar. |
| **Dependencies** | [Verifier](./MOC-PAY-002A-VERIFIER-ARCHITECTURE.md) · [PAY-001B threat model](./MOC-PAY-001B-THREAT-MODEL.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Finality](./MOC-PAY-002A-FINALITY-AND-REORG.md) · [Test strategy](./MOC-PAY-002A-TEST-STRATEGY.md) · [CTO decisions](./MOC-PAY-002A-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A-THREAT-MODEL.md -->

Severidad según el efecto sobre un cobro marcado `verified` o sobre fondos. La mitigación es de diseño. No está implementada.

| Amenaza | Severidad | Mitigación de diseño | Prueba exigida |
| --- | --- | --- | --- |
| Token falso con símbolo USDC | Alta | Lista blanca por dirección y red. `decimals()` de la configuración confiable. | Log de otro contrato con símbolo USDC queda en `EVIDENCE_REJECTED`. |
| Red equivocada, incluida mainnet o el USDC de mainnet | Alta | Solo `84532`. `8453` es `MAINNET_FORBIDDEN`. La dirección de mainnet no se acepta en Sepolia. | Receipt de otra cadena no verifica. |
| Hash inventado por el navegador | Alta | El servidor lee el receipt. El cuerpo no puede fijar `funding`. | Cuerpo con `verified: true` se rechaza y no hay revenue. |
| Receipt revertido | Alta | `status` de ejecución distinto de éxito es rechazo. | Receipt `reverted` no crea obligaciones. |
| `Transfer` que no es el de la orden | Alta | Manda el evento del contrato autorizado y el `logIndex`. | Un segundo `Transfer` en la misma transacción no se atribuye. |
| Reutilizar el mismo log | Alta | Único `(chainId, transactionHash, logIndex)`. | El segundo intento choca y no crea otro revenue. |
| Replay entre órdenes | Alta | El binding es global, no por orden. | El mismo log en otra orden se rechaza. |
| Replay entre redes | Alta | `chainId` entra en la clave. | El mismo hash en otra cadena es otra clave y sigue exigiendo el emisor de `84532`. |
| RPC malicioso o inconsistente | Alta | Dos lecturas del servidor. Si el `blockHash` no coincide, no hay `verified`. | Desacuerdo del proveedor deja la evidencia en error recuperable. |
| Cambio de wallet del artista | Media | El snapshot económico usa `ActorRef`. La wallet de payout no se fija en el cobro. | Cambiar la wallet después de abrir la orden no cambia el hash del snapshot ni el bruto. |
| Cambio de precio o de participantes | Alta | El snapshot y su hash quedan al abrir la orden. | Un log por el precio nuevo no iguala el snapshot viejo. |
| Pago insuficiente o sobrepago | Alta | El importe tiene que ser el bruto exacto. El contrato recomendado revierte. El verificador también rechaza. | Ambos casos quedan en `EVIDENCE_REJECTED` y sin revenue. |
| Pago fuera de plazo | Media | La orden vencida no pasa a `verified`. | Un log posterior al vencimiento no paga la orden. |
| Reorganización | Alta | `verified` solo en la etapa de Base que el CTO cierre. Antes de eso, el cambio invalida. | Una observación que cambia de `blockHash` pasa a `EVIDENCE_INVALIDATED`. |
| Carrera de verificadores | Alta | `FOR UPDATE` y unicidad del log y del origen del revenue. | De dos carreras, una fila de revenue. |
| Caída entre lectura y commit | Alta | Revenue, binding y estado `verified` en la misma transacción. | Un fallo antes del commit no deja revenue. |
| Compromiso del receptor | Alta | El contrato de la alternativa D no debe poder desviar el bruto. Un admin con ese poder queda fuera de esta recomendación. | Pendiente del contrato, que no se aprueba aquí. |
| Contenido antes de la finalidad | Alta | El grant de archivo no sale de `EVIDENCE_OBSERVED`. Sigue el criterio de PAY-001B: grant con evidencia verificada. | Una orden solo observada no entrega el máster. |
| USDC enviado al contrato sin la función de pago | Alta | Esos tokens no son una orden. La recuperación está `BLOCKED` con los reembolsos. | Un `Transfer` huérfano no crea `EVIDENCE_VERIFIED`. El saldo atrapado es riesgo residual hasta decisión de contrato. |
| Simulador que alcanza `verified` | Alta | Módulo distinto. Flags de simulación niegan el verificador. | Una aceptación simulada sigue con `funding` null. |
