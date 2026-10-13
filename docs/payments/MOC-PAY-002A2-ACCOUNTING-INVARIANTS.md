# MOC-PAY-002A.2 — Invariantes contables

| Field | Value |
|-------|-------|
| **Purpose** | Definir la transacción de PostgreSQL que registra una compra atómica ya pagada en cadena, sin un segundo settlement. |
| **Dependencies** | [PAY-002A.1 accounting](./MOC-PAY-002A1-ACCOUNTING-AND-RECONCILIATION.md) · [Verification](./MOC-PAY-002A2-VERIFICATION-AND-FINALITY.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Decision matrix](./MOC-PAY-002A2-CTO-DECISION-MATRIX.md) · [EIP-712 spec](./MOC-PAY-002A2-EIP712-SPEC.md) |

<!-- doc-id: payments/MOC-PAY-002A2-ACCOUNTING-INVARIANTS.md -->

## Una transacción

Dentro de una transacción de PostgreSQL, después de pasar la lista de verificación:

1. `SELECT … FOR UPDATE` de la orden y de cualquier evidencia de ese `orderId`.
2. Insertar la clave de compra y cada clave de `Transfer`. Si alguna existe, no se inserta otro revenue: se carga la fila previa.
3. Si la fila previa existe, comparar el payload completo: bruto, `snapshotHash`, `policyVersion`, `policyIdHash`, unidades por `ActorRef`, `transactionHash`, `logIndex` y `funding`. Si difiere, error de conflicto. Si es igual, la llamada es idempotente y termina.
4. Calcular otra vez con el kernel el mismo snapshot. Tiene que reproducir 1000 bps y las mismas unidades. `allocateByBps` no se sustituye.
5. Insertar `EconomicRevenue` con `funding = verified` y origen único de esa orden. Un id `declared` o `simulated` previo no se reinterpreta: el payload no coincidiría y el paso 3 se detiene.
6. Insertar cada `EconomicEntitlement` ya en estado liquidado. La evidencia de settlement de la línea es el `transferLogIndex` de esa misma transacción de cadena. No se crea `SettlementIntent` y no se llama a `MOCSettlement`.
7. Insertar `ReconciliationRecord` con el resultado de comparar esas unidades a los `Transfer`. Si no cuadran, la transacción de base de datos revierte.
8. Pasar `PaymentEvidence` a `EVIDENCE_VERIFIED`.

Si el proceso cae antes del commit, no quedan revenue ni claves. El reintento vuelve a leer la cadena y entra por el paso 3.

## Qué representa una obligación ya pagada

La línea existe para auditar quién debía cobrar y cuánto. Su estado inicial en este flujo es liquidada, no pendiente. El pago on-chain es la liquidación. Dejarla pendiente obligaría a un segundo desembolso.

La cuenta de fondos custodiados permanece en cero. El contrato tampoco retiene el bruto de la compra.

## Lo que no se toca

Las filas históricas de 500 bps. La redención de 0 bps. El snapshot ya guardado. Un incidente posterior se anexa y no edita estos asientos.
