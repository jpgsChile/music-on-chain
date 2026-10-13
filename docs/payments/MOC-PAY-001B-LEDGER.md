# MOC-PAY-001B — Ledger

| Field | Value |
|-------|-------|
| **Purpose** | Definir un libro de obligaciones en partida doble sin presentar deudas como fondos disponibles y sin dar por hecha la custodia. |
| **Dependencies** | [Domain](./MOC-PAY-001B-DOMAIN.md) · [Money model](./MOC-PAY-001B-MONEY-MODEL.md) · [Snapshot](./MOC-PAY-001B-ECONOMIC-SNAPSHOT.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Settlement options](./MOC-PAY-001B-SETTLEMENT-OPTIONS.md) · [State machines](./MOC-PAY-001B-STATE-MACHINES.md) · [CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-001B-LEDGER.md -->

## Dos libros

| Libro | Qué representa | Qué no representa |
|-------|----------------|-------------------|
| A. Obligaciones | Deuda en unidades del activo hacia cada `ActorRef`, incluida la tesorería | Caja que MOC pueda gastar |
| B. Fondos controlados | Unidades que un contrato o una clave autorizada tiene y puede ordenar pagar | El saldo del libro A |

**Hecho observado.** El kernel persiste el libro A de forma incompleta: `EconomicRevenue` y `EconomicEntitlement` conservan el bruto cuando la conveniencia es 0, y el settlement real solo ocurre si `funding = verified`. No hay cuentas de caja. No hay asientos. No hay retiro. El entitlement `accrued` es una obligación, no un disponible.

**Propuesta.** Añadir asientos append-only (`LedgerEntry`) en la misma transacción que `recordRevenue`, el settlement o una reversa. Cada línea cita `revenueId` o `entitlementId`, el activo y las unidades. El saldo de una cuenta es la suma de sus líneas. No hay update de una línea publicada. Una corrección es otra línea con `correctsEntryId`.

Los entitlements siguen siendo la obligación de dominio. Invariante de implementación futura: para cada revenue verificado, la suma de créditos a cuentas por pagar de ese revenue es igual a la suma de `EconomicEntitlement.units`, y esa suma es igual al bruto si la conveniencia es 0. Si no cuadra, el `ReconciliationRecord` queda en `exception` y no se muestra un disponible.

## Cuentas lógicas

Por activo. Prohibido netear USDC contra ETH.

| Código | Nombre | Libro |
|--------|--------|-------|
| 2100 | Cuentas por pagar creativas, una subcuenta por `ActorRef` | A |
| 2200 | Cuenta por pagar de protocolo, subcuenta del Actor de tesorería del snapshot | A |
| 3100 | Ventas verificadas asignadas | A, contrapartida |
| 2300 | Reembolso por pagar al comprador | A, solo si un reembolso se autoriza |
| 2400 | Suspenso de importes no aplicados | A |
| 1200 | USDC bajo control operativo | B. Permanece en cero mientras no exista autorización de custodia |
| 1300 | Liquidaciones externas observadas | A. Cierra una deuda cuando el pago saliente se confirmó sin que 1200 hubiera tenido el saldo |

Plantilla sin custodia, que es la compatible con no atribuir caja a MOC:

- Al verificar la venta: débito 3100, crédito 2100 y 2200.
- Al confirmar un settlement Base de un entitlement: débito 2100 o 2200 de ese actor, crédito 1300.
- 1200 no se mueve.

Plantilla con custodia, inactiva hasta decisión CTO y solo descrita para no mezclarla con la anterior:

- Al observar el ingreso en la dirección controlada: débito 1200, crédito 2400.
- Al verificar y asignar: débito 2400, crédito 2100 y 2200.
- Al pagar a un beneficiario: débito 2100 o 2200, crédito 1200.

El disponible de un beneficiario es cero en la plantilla sin custodia, aunque 2100 sea positivo. El disponible en la plantilla con custodia es el mínimo entre su por pagar y el saldo 1200 aún no comprometido en un intento `submitted`. La interfaz de estudio no puede rotular 2100 como fondos listos para retirar. Hoy `EconomicLedger` ya separa devengo y settlement; esta regla lo mantiene.

## Invariantes

1. Cada asiento suma débitos iguales a créditos en un solo activo y una sola escala.
2. No se publica un asiento de venta si la evidencia no está `verified`.
3. No se publica un asiento de caja si la estrategia vigente no tiene custodia autorizada.
4. Las líneas publicadas no se editan.
5. La clave de idempotencia del asiento de venta es `revenueId`. La de un pago saliente es `settlementId`. Un reintento devuelve el asiento existente.
6. Dos transacciones concurrentes que verifiquen el mismo log chocan con la unicidad `(chainId, txHash, logIndex)` y solo una crea revenue.
7. Un mock no escribe 1200, 1300, 2100 ni 2200.

## Ejemplos

Unidades atómicas. USDC escala 6. Política v2. Comisión 1000 bps. Sin custodia. No son movimientos ejecutados.

### Una venta

Bruto `10000000`. Un artista con 10000 bps del pool.

| Cuenta | Débito | Crédito |
|--------|--------|---------|
| 3100 Ventas verificadas | `10000000` | |
| 2200 Tesorería | | `1000000` |
| 2100 Artista | | `9000000` |

Por pagar tesorería `1000000`. Por pagar artista `9000000`. Disponible `0`. Evidencia verificada por `10000000`.

### Varios colaboradores

Pool `9000000`. 7000 y 3000 bps, sin polvo.

| Cuenta | Débito | Crédito |
|--------|--------|---------|
| 3100 | `10000000` | |
| 2200 Tesorería | | `1000000` |
| 2100 Artista | | `6300000` |
| 2100 Colaborador | | `2700000` |

### Pago parcial

Intent `10000000`. Log observado `4000000`. No hay asiento de venta. El intent queda `underpaid`. Cuentas por pagar sin cambio. Grant `withheld` no se crea, o permanece ausente.

### Pago duplicado

La misma tupla de log en una segunda orden no verifica. No hay segundo asiento. Si llega otra transacción distinta por `10000000` hacia el mismo destinatario y no hay intent abierto que la pida, queda fuera de banda: no se suma a 2100. Si la plantilla con custodia estuviera activa, el excedente iría a 2400 y no a una segunda concesión.

### Reembolso

Solo como ilustración de asientos, con la ejecución bloqueada. Venta anterior sin settlements. Asiento nuevo, las líneas viejas intactas:

| Cuenta | Débito | Crédito |
|--------|--------|---------|
| 2200 | `1000000` | |
| 2100 | `9000000` | |
| 2300 Reembolso por pagar | | `10000000` |

Los entitlements pasan a `reversed` en la misma transacción, porque seguían `accrued`. El grant pasa a `revoked`. Completar el pago del reembolso, si alguna vez se autoriza y hay custodia, debita 2300 y acredita 1200. Sin custodia, MOC no tiene 1200 que debitar: el reembolso no se puede ejecutar desde este libro.

### Liquidación parcial

Solo el artista cobra `6300000` en Base. El colaborador sigue `accrued`.

| Cuenta | Débito | Crédito |
|--------|--------|---------|
| 2100 Artista | `6300000` | |
| 1300 Liquidaciones externas | | `6300000` |

2100 del colaborador sigue en `2700000`. 2200 sigue en `1000000`. Disponible sigue en 0. La orden del fan puede estar `fulfilled` desde la verificación. El settlement parcial no revoca el acceso.

### Error de conciliación

Evidencia `verified` por `10000000` y entitlements que suman `10000001`. No se publica un asiento de ajuste automático. Se abre `ReconciliationRecord` en `exception`. La orden pasa a `exception` si el descuadre aparece después de `paid`. Si el descuadre se detecta dentro de la transacción de verificación, esa transacción aborta y la evidencia permanece `observed`.

## Concurrencia

La unicidad del log y la unicidad `(originKind, originId)` del revenue son las cerraduras. El verificador no lee el saldo y luego escribe fuera de la transacción. El job de conciliación solo inserta `ReconciliationRecord`.
