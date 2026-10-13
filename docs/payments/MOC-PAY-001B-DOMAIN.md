# MOC-PAY-001B — Dominio de pago

| Field | Value |
|-------|-------|
| **Purpose** | Especificar los agregados de una compra verificable sin duplicar el kernel económico ni autorizar implementación. |
| **Dependencies** | [PAY-001A AS-IS](./MOC-PAY-001A-AS-IS.md) · [C-BIND/1](../C-BIND.md) · [Economic foundation](../MOC-ECONOMIC-RIGHTS-FOUNDATION.md) · [Execution boundary](../MOC-ONCHAIN-EXECUTION-SETTLEMENT-BOUNDARY.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Money model](./MOC-PAY-001B-MONEY-MODEL.md) · [Economic snapshot](./MOC-PAY-001B-ECONOMIC-SNAPSHOT.md) · [State machines](./MOC-PAY-001B-STATE-MACHINES.md) · [Ledger](./MOC-PAY-001B-LEDGER.md) · [Settlement options](./MOC-PAY-001B-SETTLEMENT-OPTIONS.md) · [Content delivery](./MOC-PAY-001B-CONTENT-DELIVERY.md) · [Threat model](./MOC-PAY-001B-THREAT-MODEL.md) · [Roadmap](./MOC-PAY-001B-IMPLEMENTATION-ROADMAP.md) · [CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-001B-DOMAIN.md -->

Propuesta de arquitectura. No es código, no es una migración y no es una autorización para mover fondos.

**Hecho observado** significa que el comportamiento está en el baseline `ba53bf7`. **Propuesta** significa un diseño TO-BE de este documento. PAY-001A no se modifica.

## Hechos que esta propuesta no reemplaza

| Hecho | Dónde está |
|-------|------------|
| Comisión vigente 1000 bps sobre el bruto, pool creativo 9000 bps | `MOC_PRODUCT_FEE_POLICY_V2` en `lib/domain/economics/policy.ts` |
| Histórico 500 bps, conservado en la fila | `MOC_PRODUCT_FEE_POLICY_V1` y `protocolFeeBps` en `EconomicRevenue` |
| Redención Fan Economy 0 bps | `MOC_REDEMPTION_FEE_POLICY_V1`, `lib/fan-economy/service.ts` |
| `funding` `declared` no se liquida en Base | `DECLARED_REVENUE_NOT_SETTLEABLE` en `lib/domain/economics/execution/orchestrator.ts` |
| `verified` no lo escribe ninguna ruta de producto | `POST /api/economics/revenue` fija `funding: "declared"` |
| ActorRef no es wallet ni AuthSubject | `Actor`, `ActorWallet`, `IdentityBinding` en `prisma/schema.prisma` |
| Mock `CONFIRMED` no liquida el entitlement | `isSimulatedMockReceipt` |
| Stellar no paga el catálogo | `assertStellarPaymentsDisabled` |
| `RightsClaim` no es título legal y la disputa tiene efecto `NONE` | Dominio de soberanía ya persistido. Fuera de este pago |
| Recuperación R2 bloqueada | No se desbloquea aquí |

El checkout actual (`PurchaseModal` → `payWithNative` → `parseEther` → `eth_sendTransaction`) queda descrito en PAY-001A. Esta propuesta no lo convierte en contabilidad.

## Vocabulario

Estas palabras no son intercambiables.

| Término | Significado |
|---------|-------------|
| Intención | La orden y el importe que el servidor espera. Todavía no hay dinero observado |
| Observación | Un nodo devolvió un recibo o un log. Aún no cumple la política de finalidad ni el match exacto |
| Verificación | El servidor, no el navegador, acepta la observación y solo entonces puede marcar `funding = verified` |
| Obligación | Lo que el kernel ya sabe calcular: `EconomicRevenue` y `EconomicEntitlement` |
| Settlement | Ejecución de una obligación ya verificada hacia la wallet-capacidad del beneficiario |
| Conciliación | Comparación entre orden, evidencia, revenue, entitlements y recibos. No crea el pago |

`CONFIRMED` en el adaptador de ejecución significa recibo de settlement, no compra pagada. Un mock no puede usar un estado que el libro trate como dinero real.

## Qué se reutiliza

| Candidato pedido | Decisión | Motivo |
|------------------|----------|--------|
| PurchaseOrder | Agregado nuevo | No existe un agregado de compra. `Sale` en `lib/domain/economics/types.ts` es un valor opcional del revenue, no una orden |
| PurchaseItem | Entidad del `PurchaseOrder` | El límite transaccional es la orden. Un ítem suelto no tiene precio ni política |
| PaymentIntent | Agregado nuevo | `SettlementIntent` es el pago saliente de un entitlement. Reutilizarlo para el cobro del fan invertiría el flujo |
| PaymentAttempt | Entidad del `PaymentIntent` | Varios hashes candidatos pueden apuntar a una sola intención |
| PaymentEvidence | Agregado nuevo | La evidencia sobrevive al intento y puede invalidarse después de verificada |
| EconomicSnapshot | Objeto de valor dentro de la orden | Fija la política. No es un segundo revenue |
| EconomicAllocation | No se crea | Ya es `EconomicEntitlement` |
| LedgerAccount | Catálogo lógico, no un saldo paralelo | El saldo se deriva de asientos o, mientras no existan, de entitlements |
| LedgerEntry | Agregado de asiento nuevo, append-only | Vista contable. Referencia al revenue y al entitlement. No los sustituye |
| SettlementInstruction | Nombre de aplicación para `SettlementIntent` | Crear otra tabla duplicaría `executed[intentRef]` y el idempotency del entitlement |
| SettlementAttempt | Nombre de aplicación para `ExecutionRequestRecord` | El intento de ejecución ya existe |
| SettlementEvidence | Nombre de aplicación para `SettlementReceiptRecord` | El recibo ya existe. La propuesta añade la regla de que `simulated` no es evidencia de fondos |
| ReconciliationRecord | Agregado nuevo | No hay fila de conciliación de compras |
| RefundInstruction | Agregado nuevo con ejecución bloqueada | No hay reembolso en código. Especificarlo no autoriza devolver fondos |
| ContentAccessGrant | Agregado nuevo | `localStorage` no es un derecho. `DomainRight` no es acceso a un archivo |

Dependencia permitida: el contexto de pagos llama a `recordRevenue` / `recordRevenueOnce`. El kernel económico no importa `PurchaseOrder`. Fan Economy y Soroban no importan la orden de catálogo. C-BIND no se modifica: la orden exige una sesión de Actor ya vigente.

## PurchaseOrder

| | |
|--|--|
| Responsabilidad | Acuerdo comercial: comprador, producto, snapshot económico y vínculo al intent de pago |
| Identidad | `orderId` opaco, generado por el servidor |
| Autoridad | El fan con `requireActorSession` vigente crea y cancela la suya. El artista no crea la compra del fan. Ninguno verifica el pago |
| Campos mínimos | `orderId`, `buyerActorRef`, `releaseId`, `workId`, ítems, `snapshot`, `paymentIntentId`, `revenueId` nulo hasta verificar, estado, `createdAt` |
| Invariantes | Un ítem referencia un `MusicRelease` del artista dueño. El precio del cuerpo HTTP se ignora. La suma de ítems en unidades atómicas es el bruto del snapshot. No se abre una orden si las participaciones no cierran en 10000 bps o hay un actor sin binding |
| Estados | Ver [máquinas](./MOC-PAY-001B-STATE-MACHINES.md) |
| Relaciones | 1 orden → 1 snapshot → 1 `PaymentIntent`. 0..1 `EconomicRevenue` tras verificación. 0..1 `ContentAccessGrant` |
| Eventos | `PurchaseOrderOpened`, `PurchaseOrderExpired`, `PurchaseOrderPaid`, `PurchaseOrderCancelled` |
| Idempotencia | `Idempotency-Key` del fan más `buyerActorRef`. La misma clave devuelve la misma orden. Otra clave es otra orden |
| Límite transaccional | Crear orden, snapshot e intent en una transacción. Verificar pago, revenue, asientos y concesión en otra |
| Dependencias | Actor sesión, `MusicRelease`, `distributionRuleFromRelease`, política v2, tesorería existente si la comisión es positiva |

`ConfirmPurchaseUseCase` sigue sin implementación. No es este agregado.

## PurchaseItem

Entidad. Campos: `itemId`, `releaseId`, `trackId` opcional, `quantity` entera, `unitAmount` en unidades atómicas del activo del snapshot. Para el primer corte la cantidad es 1 y hay un solo ítem. Varios ítems son una extensión que debe seguir sumando el bruto exacto. El ítem no tiene wallet ni bps propios: los bps viven en el snapshot.

## PaymentIntent

| | |
|--|--|
| Responsabilidad | Cobro esperado: red, activo, contrato del token, unidades exactas, destinatario autorizado, vencimiento |
| Identidad | `intentId`. No es `SettlementIntent.intentRef` |
| Autoridad | El servidor lo crea con la orden. El fan solo puede aportar un hash candidato |
| Campos mínimos | `intentId`, `orderId`, `money` (ver modelo monetario), `payee`, `expiresAt`, estado |
| Invariantes | El bruto del intent es el bruto del snapshot. Un intent pagado no cambia de importe. Dos órdenes no pueden verificar el mismo hash |
| Relaciones | N intentos. 0..n evidencias. Una evidencia verificada como máximo |
| Idempotencia | Reintento de creación con la misma orden devuelve el intent abierto. Un hash repetido no crea otra evidencia verificada |
| Límite | El intento candidato se persiste sin leer la cadena en la misma transacción crítica de la orden. La lectura de cadena ocurre antes de la transacción de verificación |

`payee` es la dirección que el verificador aceptará. Quién es esa dirección depende de la estrategia de settlement y es una [decisión CTO](./MOC-PAY-001B-CTO-DECISIONS.md). Hasta esa decisión el diseño no fija una dirección de custodia.

## PaymentAttempt

Entidad. `attemptId`, `candidateTxHash`, `submittedByActorRef`, `submittedAt`. El hash es una pista. No cambia el estado a pagado. Varios intentos pueden compartir una orden. Un hash ya verificado en otra orden se rechaza.

## PaymentEvidence

| | |
|--|--|
| Responsabilidad | Lo que el servidor leyó de la red, separado de lo que el fan afirmó |
| Identidad | `evidenceId`. Única por `(chainId, txHash, logIndex)` |
| Autoridad | Solo el servicio de verificación escribe `observed`, `verified` e `invalidated`. La ruta HTTP del fan no acepta `funding` ni `status` |
| Campos mínimos | `chainId`, `txHash`, `logIndex`, `blockNumber`, `status` de ejecución, contrato del token, `from`, `to`, unidades, `finalityDepth`, `observedAt`, `verifiedAt` |
| Invariantes | `verified` exige match exacto de red, token, destinatario, unidades y finalidad. `observed` no abre revenue. `invalidated` no se borra |
| Eventos | `PaymentObserved`, `PaymentVerified`, `PaymentEvidenceInvalidated` |
| Idempotencia | La misma tupla de log devuelve la misma evidencia |

El servicio que eleva `EconomicRevenue.fundingStatus` a `verified` es este verificador, dentro de la transacción que llama a `recordRevenue`, y solo si la evidencia está `verified`. El cliente, el artista y un operador sin ese servicio no pueden hacerlo. Hoy ninguna ruta lo hace: es propuesta, alineada con el comentario de `RevenueFunding` en `lib/domain/economics/types.ts`.

## EconomicSnapshot

Objeto de valor inmutable. Detalle en [snapshot](./MOC-PAY-001B-ECONOMIC-SNAPSHOT.md). Se calcula en el servidor al abrir la orden. No se reescribe si después cambian wallet, participaciones, derechos, consentimiento, política o tesorería.

## LedgerAccount y LedgerEntry

Propuesta contable en [ledger](./MOC-PAY-001B-LEDGER.md). `LedgerEntry` es append-only y cita `revenueId` o `entitlementId`. El saldo de una cuenta no se guarda como columna editable. `EconomicEntitlement.units` sigue siendo la obligación de dominio. Un descuadre entre asientos y entitlements es un defecto de conciliación, no una segunda deuda.

## SettlementInstruction, SettlementAttempt, SettlementEvidence

No son tablas nuevas.

| Nombre de esta spec | Persistencia actual | Regla nueva, aún no implementada |
|---------------------|---------------------|-----------------------------------|
| SettlementInstruction | `SettlementIntent` | Solo se abre si `funding = verified` y el entitlement está `accrued`. El beneficiario es el `actorRef` de la sesión. El destino sale de `ActorWallet` en el momento de la instrucción, no del snapshot |
| SettlementAttempt | `ExecutionRequestRecord` | Un intento `simulated` queda etiquetado y no avanza el entitlement |
| SettlementEvidence | `SettlementReceiptRecord` | `CONFIRMED` con adaptador mock no es evidencia de fondos. La evidencia Base sigue `settlementEvidenceMismatch` |

La wallet del artista puede cambiar después de la compra. La obligación sigue en el `ActorRef` del snapshot. La instrucción de settlement lee la capacidad vigente. Si ya hay un intento `SUBMITTED` o `UNKNOWN`, el destino de ese intento no se sustituye.

## ReconciliationRecord

`reconId`, referencias a orden, evidencia, `revenueId` y recibos de settlement, resultado `matched` o `exception`, detalle del descuadre, `openedAt`. No modifica importes. Una resolución escribe otro registro o un asiento compensatorio, no un update del asiento publicado.

## RefundInstruction

`refundId`, `orderId`, unidades, activo, estado. La transición hacia ejecutado está **bloqueada** hasta una política de reembolso del CTO. El agregado existe para que un reembolso futuro no se disfraza de borrado de revenue. No hay ruta de devolución en el baseline.

## ContentAccessGrant

`grantId`, `orderId`, `buyerActorRef`, `releaseId`, estado `withheld | granted | revoked`. Se concede en la misma transacción que marca la orden pagada. No espera a que los colaboradores cobren. Se revoca si la evidencia se invalida o si un reembolso autorizado se completa. El archivo público actual no cumple esta concesión: ver [entrega](./MOC-PAY-001B-CONTENT-DELIVERY.md).

## Límites que no se cruzan

- Derechos musicales, `RightsClaim` y disputas no entran al snapshot ni al reparto.
- La redención Fan Economy sigue en su transacción y a 0 bps. No crea una `PurchaseOrder`.
- Soroban no observa el pago USDC de Base.
- Esta spec no añade contratos. `MOCSettlement` existente liquida un entitlement desde el ejecutor. No es el cobro del fan.
