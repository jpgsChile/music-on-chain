# MOC-PAY-001B — Máquinas de estado

| Field | Value |
|-------|-------|
| **Purpose** | Definir transiciones separadas para la orden, el cobro, la evidencia, la obligación, el settlement, la conciliación y el acceso al archivo. |
| **Dependencies** | [Domain](./MOC-PAY-001B-DOMAIN.md) · [Snapshot](./MOC-PAY-001B-ECONOMIC-SNAPSHOT.md) · `lib/domain/economics/execution/transitions.ts` |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Ledger](./MOC-PAY-001B-LEDGER.md) · [Content delivery](./MOC-PAY-001B-CONTENT-DELIVERY.md) · [Threat model](./MOC-PAY-001B-THREAT-MODEL.md) |

<!-- doc-id: payments/MOC-PAY-001B-STATE-MACHINES.md -->

Propuesta. Los estados del kernel que ya existen (`accrued`, `settled`, `reversed`, `declared`, `simulated`, `verified`, y el ciclo `SUBMITTED | UNKNOWN | CONFIRMED | FAILED` del adaptador) se conservan. Los nombres nuevos son de la orden y del cobro. `CONFIRMED` del adaptador no significa orden pagada. Un recibo con `adapter = mock` o `simulated = true` no entra en los estados de dinero real; su único estado visible es `simulated`.

## 1. PurchaseOrder

Estados: `draft`, `open`, `expired`, `cancelled`, `paid`, `grant_pending`, `fulfilled`, `exception`.

| Origen | Destino | Autoridad | Precondiciones | Evidencia | Persistencia | Auditoría | Idempotencia | Compensación |
|--------|---------|-----------|----------------|-----------|--------------|-----------|--------------|--------------|
| — | `draft` | Fan con sesión vigente | Release publicable y participaciones cerradas | Ninguna de pago | Orden sin snapshot definitivo | `PurchaseOrderDrafted` | Clave del cliente + `buyerActorRef` | Borrar solo si nunca se abrió. Si la transacción falla, no hay orden |
| `draft` | `open` | Servidor, en la misma petición | Snapshot íntegro, tesorería existente si hay comisión, intent creado | Ninguna | Orden, snapshot, intent `open` | `PurchaseOrderOpened` | Misma clave devuelve la orden abierta | Fallo de transacción: nada persiste |
| `open` | `expired` | Reloj del servidor | `expiresAt` superado y sin evidencia `verified` | Ninguna | Estado de orden e intent | `PurchaseOrderExpired` | Repetir el job no crea otra orden | El fan abre otra orden. No hay cobro |
| `open` | `cancelled` | Fan dueño de la orden | Sin evidencia `verified` ni `observed` en finalidad | Ninguna | Estado | `PurchaseOrderCancelled` | Segunda cancelación devuelve `cancelled` | No revierte una transferencia ya hecha fuera de la orden |
| `open` | `paid` | Servicio de verificación | Evidencia `verified` de ese intent | Recibo y log exactos | Orden, `revenueId`, asientos, grant en `withheld` o `granted` si el objeto ya se puede firmar | `PurchaseOrderPaid` | Misma evidencia no crea otro revenue | Si la transacción de base falla, la evidencia queda `observed` y se reintenta. No se marca pagada |
| `paid` | `fulfilled` | Servicio de contenido | Grant `granted` | Id de concesión | Orden | `PurchaseOrderFulfilled` | Un grant por orden | Si falla la firma de URL, la orden sigue `paid` y el grant `withheld` |
| `paid` o `fulfilled` | `exception` | Conciliación o invalidación de evidencia | Evidencia pasa a `invalidated`, o el libro no cuadra | Registro de excepción | No se borran revenue ni asientos | `PurchaseOrderException` | Una excepción abierta por causa | Reversa de obligación solo si los entitlements siguen `accrued`. Si hay settlement ejecutado, la compensación es otro asiento, no un update |

`grant_pending` es el nombre de proyección cuando `paid` y el grant sigue `withheld`. No hace falta una columna extra si la orden y el grant se leen juntos.

Terminales: `expired`, `cancelled`, `fulfilled`, y `exception` hasta que un registro de conciliación lo cierre sin reescribir importes.

Errores: sesión revocada, participación sin actor, tesorería ausente, precio no exacto en la escala, hash de otra orden. Ninguno de esos errores marca `paid`.

## 2. PaymentIntent

Estados: `open`, `candidate_submitted`, `underpaid`, `overpaid`, `verified`, `expired`, `invalidated`.

| Origen | Destino | Autoridad | Precondiciones | Evidencia | Idempotencia |
|--------|---------|-----------|----------------|-----------|--------------|
| — | `open` | Servidor al abrir la orden | Bruto igual al snapshot | Ninguna | Un intent abierto por orden |
| `open` | `candidate_submitted` | Fan | Hash con forma de transacción, orden `open` | Solo el hash, guardado como intento | El mismo hash no duplica el intento |
| `candidate_submitted` | `verified` | Verificador | Match exacto y finalidad | Evidencia `verified` | Segunda verificación es no-op |
| `candidate_submitted` | `underpaid` | Verificador | Mismo token, destinatario y red, unidades menores | Evidencia `observed`, no `verified` | No crea revenue |
| `candidate_submitted` | `overpaid` | Verificador | Unidades mayores | Evidencia `observed` | No aumenta el bruto ni concede dos accesos |
| `open` o `candidate_submitted` | `expired` | Reloj | Orden expirada | Ninguna | No-op si ya expiró |
| `verified` | `invalidated` | Verificador tras reorg o contradicción de nodo | La evidencia ya no cumple la política | Evidencia `invalidated` | No borra la fila |

Un pago tardío contra un intent `expired` no verifica. Un pago parcial no deja el intent `verified`. No existe un estado `partially_verified`.

## 3. PaymentEvidence

Estados: `candidate`, `observed`, `verified`, `invalidated`.

| Origen | Destino | Autoridad | Precondiciones | Notas |
|--------|---------|-----------|----------------|-------|
| — | `candidate` | Ruta del fan | Hash no vacío | No lee la cadena de forma vinculante |
| `candidate` | `observed` | Verificador | Recibo existente, red correcta, log de transferencia leído | Finalidad aún no cumplida, o match incompleto ya clasificado como corto o excedido |
| `observed` | `verified` | Verificador | Chain id, token, `to`, unidades, estado de ejecución exitoso, `logIndex`, profundidad de finalidad | Única puerta hacia `funding = verified` |
| `observed` o `verified` | `invalidated` | Verificador | Reorg, recibo desaparecido, o segundo RPC contradictorio no resuelto | La fila permanece |

El fan no escribe `observed` ni `verified`. Un hash reutilizado en otra orden no crea una segunda evidencia `verified`.

Detalle de la comprobación EVM: [la sección de verificación en el modelo de dominio](./MOC-PAY-001B-DOMAIN.md) y la política de finalidad en [decisiones](./MOC-PAY-001B-CTO-DECISIONS.md). Campos que el verificador debe leer: `chainId`, contrato del token, dirección de destino autorizada en el intent, unidades, hash, recibo, estado de ejecución, log ERC-20 `Transfer`, índice del log y número de bloque. Una transferencia nativa no satisface un intent USDC. Una transferencia sin intent abierto queda fuera de banda y no se contabiliza como venta.

## 4. Obligación económica

No se añade un estado al entitlement. La proyección usa los estados ya persistidos.

| Proyección | Condición en el modelo actual | Quién la produce en la propuesta |
|------------|-------------------------------|----------------------------------|
| Inexistente | No hay `EconomicRevenue` | Orden no pagada, ingreso `declared` o `simulated` |
| `accrued` | `EconomicEntitlement.status` | `recordRevenue` en la transacción de verificación, `funding = verified`, política del snapshot |
| Instrucción abierta | Sigue `accrued` y existe `SettlementIntent` | `openSettlementIntent`, beneficiario = sesión |
| `settled` | Entitlement `settled` y hay `EconomicSettlement` | `applyExecutionReceipt` solo con evidencia Base no simulada |
| `reversed` | Estado ya previsto en el tipo | Invalidación o reembolso autorizado, solo si aún no está `settled` |

`declared` sigue sin poder liquidarse. `simulated` no es una orden. La redención a 0 bps no entra en esta máquina.

## 5. SettlementInstruction

Proyección del intent de ejecución existente. Estados de dinero real: `not_opened`, `opened`, `submitted`, `unknown`, `confirmed_base`, `failed`. Estado aparte, nunca intercambiable: `simulated`.

| Origen | Destino | Autoridad | Precondiciones | Compensación |
|--------|---------|-----------|----------------|--------------|
| `not_opened` | `opened` | Beneficiario con sesión, vía ruta actual de settlement | Entitlement `accrued`, revenue `verified`, destino en `ActorWallet` | No abre si falta destino (`MISSING_DESTINATION`) |
| `opened` | `submitted` | Adaptador Base | Transacción enviada | Timeout → `unknown`, no `failed` |
| `submitted` o `unknown` | `confirmed_base` | Adaptador, `reconcile` incluido | Recibo y `settlementEvidenceMismatch` nulo | Reintento idempotente por `intentRef` |
| `submitted` o `unknown` | `failed` | Adaptador | Revert observado | No marca el entitlement `settled`. Se puede abrir otro intento según las transiciones ya codificadas |
| cualquiera de prueba | `simulated` | Adaptador mock | `MOC_ECONOMIC_DEMO` o test | No escribe `EconomicSettlement` |

`confirmed_base` es recibo de pago saliente. La orden del fan puede llevar rato en `paid`.

## 6. ReconciliationRecord

Estados: `open`, `matched`, `exception`, `closed`.

| Origen | Destino | Autoridad | Precondiciones | Efecto |
|--------|---------|-----------|----------------|--------|
| — | `open` | Job | Hay orden `paid` o evidencia `invalidated` sin cruce | No cambia importes |
| `open` | `matched` | Job | Bruto, evidencia, revenue, suma de entitlements y comisión cuadran en el mismo activo | Cierra en `matched` |
| `open` | `exception` | Job | Cualquier descuadre, hash repetido, activo distinto o mock en un entorno real | No concede acceso nuevo |
| `exception` | `closed` | Operación autorizada, aún sin definir el rol | Asiento compensatorio o nota. Los asientos viejos siguen | No es un bot que reescriba el snapshot |

## 7. ContentAccessGrant

| Origen | Destino | Autoridad | Precondiciones | Revocación |
|--------|---------|-----------|----------------|------------|
| — | `withheld` | Transacción de `paid` | Orden `paid` | Sigue sin URL de archivo completo |
| `withheld` | `granted` | Servicio de contenido | Misma orden e evidencia `verified` | Reintento con `orderId` |
| `granted` | `revoked` | Invalidación de evidencia o reembolso ejecutado si algún día se autoriza | La evidencia ya no es `verified`, o el reembolso llegó a ejecutado | Corta URLs nuevas. No borra una copia ya descargada |
| `withheld` | `revoked` | La misma invalidación | El pago dejó de ser válido antes de entregar | No llega a firmarse una URL |

Errores terminales del cobro: `expired`, `cancelled`, `underpaid`, `overpaid`, `invalidated`. Ninguno concede el grant.

## Estados que esta spec prohíbe

- Orden `paid` con evidencia distinta de `verified`.
- `funding = verified` escrito por el cuerpo de la petición.
- Entitlement `settled` con revenue `declared`, `simulated` o ausente.
- Recibo mock almacenado como `confirmed_base`.
- Grant `granted` con orden distinta de `paid` o `fulfilled`.
- Sumar un pago nativo a un intent ERC-20.
- Tratar el settlement de un colaborador como condición para que el fan escuche el archivo que ya pagó.
