# MOC-PAY-001B — Economic snapshot

| Field | Value |
|-------|-------|
| **Purpose** | Definir la foto inmutable de precio, política y participaciones que una orden conserva aunque el catálogo cambie después. |
| **Dependencies** | [Domain](./MOC-PAY-001B-DOMAIN.md) · [Money model](./MOC-PAY-001B-MONEY-MODEL.md) · `lib/domain/economics/policy.ts` · `lib/domain/economics/fromParticipation.ts` |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [State machines](./MOC-PAY-001B-STATE-MACHINES.md) · [Ledger](./MOC-PAY-001B-LEDGER.md) · [CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-001B-ECONOMIC-SNAPSHOT.md -->

## Momento de fijación

**Propuesta.** El snapshot se calcula en el servidor al pasar la orden de borrador a abierta, en la misma transacción que crea el `PaymentIntent`. No se fija al renderizar el catálogo y no se reescribe al verificar el pago.

Ese momento es una recomendación. Confirmarlo como regla de producto es una decisión CTO. La alternativa, fijarlo solo al verificar el pago, permitiría que un cambio de colaboradores entre el clic y el pago altere la deuda. Esta spec recomienda fijarlo al abrir la orden y dejar vencer el intent si el fan no paga a tiempo.

## Contenido

| Campo | Origen |
|-------|--------|
| `policyId`, `policyVersion`, `protocolFeeBps`, `convenienceFeeBps` | `currentSalesFeePolicy()` en el momento de abrir. Hoy eso es v2, 1000 y 0. No se copia v1 a una venta nueva |
| Precio y activo | Unidades atómicas, escala, `chainId`, contrato del token. El float del cliente se descarta |
| Base de cálculo | Bruto. La comisión sale del pool del creador |
| Comisión MOC y pool | Resultado de `assessFees`, guardado en unidades, no solo en bps |
| Participantes | Filas de `distributionRuleFromRelease`: `actorRef`, bps, `participationId` |
| Tesorería | `requireExistingTreasuryActor` si la comisión es positiva. Se guarda el `ActorRef`, no una wallet |
| Regla de redondeo | Identificador `kernel-largest-remainder-v1`, que nombra el comportamiento de `allocateByBps` |
| Producto | `workId`, `releaseId`, ids de ítems |
| `fixedAt` | Reloj del servidor |
| `integrityHash` | Hash canónico de los campos anteriores, con participaciones ordenadas por `actorRef` |

El hash no es una firma legal. Sirve para detectar una reescritura. Verificar el pago más tarde exige que el revenue use estos bps y estas unidades. `recordRevenueOnce` que reciba otro bruto para el mismo id debe tratarse como conflicto, no como éxito idempotente silencioso. Hoy `recordRevenueOnce` devuelve la fila existente sin comparar el payload: la propuesta es rechazar el segundo payload distinto. Eso es un cambio de comportamiento futuro, no un cambio de esta rama.

## Políticas que se conservan

| Caso | Política |
|------|----------|
| Venta nueva de catálogo | v2, 1000 bps |
| Revenue ya guardado con v1 | 500 bps en esa fila. El snapshot de una orden nueva no la modifica |
| Redención Fan Economy | 0 bps, sin `PurchaseOrder` y sin este snapshot de venta |

Una orden no puede mezclar la comisión de venta con la de redención.

## Qué puede cambiar después sin reescribir la obligación

| Cambio posterior | Efecto sobre una orden ya abierta |
|------------------|-------------------------------------|
| Wallet del artista o de un colaborador | Ninguno sobre unidades ni sobre el `ActorRef`. La instrucción de settlement, si aún no fue enviada, lee `ActorWallet` vigente |
| Participaciones o altas y bajas de colaboradores | Ninguno. El reparto ya está en el snapshot |
| `RightsClaim`, consentimiento posterior, disputa | Ninguno. No son la base del reparto. Una disputa sigue con efecto de settlement `NONE` |
| Política económica nueva, por ejemplo unos bps distintos | Solo afecta a órdenes abiertas después. La orden vieja conserva `policyVersion` y las unidades |
| Otra dirección o otro Actor de tesorería | La orden vieja sigue debiendo al `ActorRef` de tesorería del snapshot |

Si al abrir la orden falta un `actorRef` en alguna participación, la orden no se abre (`PARTICIPANTS_UNBOUND`). No se deja un hueco para rellenarlo después.

Si el fan paga cuando el intent ya venció, la evidencia no verifica esa orden. Hace falta otra orden, con el snapshot vigente en ese momento.

## Qué no prueba el snapshot

No prueba que el pago exista. No transfiere titularidad de la obra. No convierte una participación económica en un derecho autoral. No autoriza el archivo. Esas consecuencias dependen de evidencia verificada y de la concesión de acceso, no de los bps.
