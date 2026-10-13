# MOC-PAY-002A.1 — Política de beneficiarios

| Field | Value |
|-------|-------|
| **Purpose** | Definir cuándo una orden puede volverse pagable y cómo se relacionan la orden, el snapshot, el ActorRef y la wallet de pago. |
| **Dependencies** | [Authorization](./MOC-PAY-002A1-SNAPSHOT-AUTHORIZATION.md) · [PAY-001B economic snapshot](./MOC-PAY-001B-ECONOMIC-SNAPSHOT.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Accounting](./MOC-PAY-002A1-ACCOUNTING-AND-RECONCILIATION.md) · [CTO decisions](./MOC-PAY-002A1-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A1-BENEFICIARY-POLICY.md -->

## Relación

`PurchaseOrder` guarda el comprador como `ActorRef`. El `EconomicSnapshot` fija política, bruto, comisión y líneas. Cada línea de pago es un `ActorRef` más las unidades que ya calculó el kernel. La wallet es solo el destino de esa línea en el momento de abrir la orden. No es la identidad. Una participación económica no es un derecho legal ni un título.

En cadena no aparece el `ActorRef`. Aparecen la dirección y las unidades. El servidor conserva el mapa.

## Hecho del baseline

`ActorWallet` guarda direcciones por actor. `Participation.revenueSharePercent` es un float de catálogo. El kernel no reparte con ese float: convierte a bps y usa `allocateByBps` sobre el pool, después de la comisión de 1000 bps del bruto. La tesorería es un `ActorRef` que tiene que existir. Hoy la wallet de payout se resolvía al instruir un settlement posterior. En un reparto atómico esa espera ya no cabe: el destino tiene que estar dentro del compromiso firmado.

## Cuándo la orden no es pagable

El servidor no firma si ocurre cualquiera de estos casos:

- Falta wallet de pago para una línea, incluida la tesorería.
- El binding del actor que cobra no está `VIGENTE` en el momento de abrir.
- Una línea tiene unidades cero, o la suma no es el bruto.
- Hay dos líneas con el mismo `ActorRef` o la misma dirección de pago.
- El bruto no es positivo, la política vigente no es la v2 de 1000 bps, o los decimales no coinciden con el token autorizado.
- El número de líneas supera el tope. El tope numérico no está aprobado. La recomendación de forma es un máximo fijo en el contrato, contando la tesorería, para que el gas de los `transfer` no sea un vector de denegación.
- La orden está vencida.

## Después de abrir

| Cambio | Efecto sobre la orden ya firmada |
| --- | --- |
| Wallet ausente que aparece más tarde | No reescribe el compromiso. Si faltaba al abrir, no hay firma. |
| Wallet revocada o binding que deja de estar vigente | No mueve el USDC ya comprometido a otra dirección. La disputa queda fuera de cadena. |
| Wallet sustituida | La orden sigue pagando la dirección firmada. Una orden nueva puede usar la nueva wallet. |
| Participaciones editadas | No cambian el snapshot ni el hash. |
| Disputa entre colaboradores | No revierte el reparto atómico ni altera asientos. |
| Beneficiario que el comprador intenta cambiar | La firma no coincide. El contrato revierte. |

## Redondeo

Las unidades de cada línea, incluido el residuo de `allocateByBps`, se firman como enteros. El contrato solo comprueba la suma. No aplica porcentajes. La comisión histórica de 500 bps y la redención de 0 bps no entran en esta orden.
