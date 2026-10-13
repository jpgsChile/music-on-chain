# MOC-PAY-002A.1 — Contabilidad y excepciones

| Field | Value |
|-------|-------|
| **Purpose** | Encajar el reparto atómico en el kernel sin un segundo cobro, y dejar procedimientos de incidente que no reescriben el libro. |
| **Dependencies** | [Contract spec](./MOC-PAY-002A1-CONTRACT-SPEC.md) · [PAY-002A domain](./MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md) · [Beneficiary policy](./MOC-PAY-002A1-BENEFICIARY-POLICY.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Security](./MOC-PAY-002A1-SECURITY-REVIEW.md) · [Finality](./MOC-PAY-002A1-FINALITY-VERIFICATION.md) · [CTO decisions](./MOC-PAY-002A1-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A1-ACCOUNTING-AND-RECONCILIATION.md -->

## Relación

El kernel sigue calculando. La cadena ya pagó. Por eso el mismo commit de PostgreSQL reconoce el ingreso y cierra la liquidación. No abre un `SettlementIntent` para que `MOCSettlement` pague otra vez.

| Registro | Papel en la compra atómica |
| --- | --- |
| `PaymentEvidence` | Llega a `EVIDENCE_VERIFIED` solo con código, `Transfer` y finalidad. |
| `EconomicRevenue` | Uno por orden, `funding = verified`, unidades del snapshot. Origen único. |
| `EconomicEntitlement` | Las líneas del kernel, en las mismas unidades que los `Transfer`. Nacen ya liquidadas. |
| `SettlementEvidence` | Cada línea apunta al `logIndex` del `Transfer` USDC hacia esa dirección, no a un segundo payout. |
| `ReconciliationRecord` | Compara las unidades del kernel con esos `Transfer`. El evento de compra no alcanza como única prueba. |

La cuenta 1200 no se acredita. No hay saldo custodiado en el libro. La comisión vigente sigue siendo 1000 bps del bruto. Las filas históricas de 500 bps no se tocan. La redención de 0 bps no se usa. `allocateByBps` produce las unidades que se firman. El contrato no las recalcula.

Si `recordRevenueOnce` encuentra un id anterior, se compara el payload. Un `declared` o un `simulated` no se promueve a este pago.

## Alternativa mínima, descartada

Un contrato que solo recibe el bruto y emite el id de orden, sin repartir, es la opción C de PAY-002A. O guarda el USDC, y entonces hay custodia, o lo empuja a una sola dirección, y entonces los colaboradores y la comisión quedan pendientes de otro pago. Ese segundo pago puede duplicarse o no llegar. MOC tendría que operar el barrido. No cumple el 90/10 en la misma transacción ni la ausencia de custodia. **Se descarta** como contrato de compra. La recomendación sigue siendo el reparto atómico.

## Excepciones

No hay reembolso automático. Un incidente se anexa. No se edita el asiento original para taparlo.

| Caso | Procedimiento |
| --- | --- |
| Reorg después de `verified` | Se conserva el revenue. Se anexa un incidente. La compensación sigue `BLOCKED`. |
| Pago duplicado del mismo `orderId` | El contrato revierte. Si otro log ya está ligado, el servidor no crea otro revenue. |
| USDC enviado sin la función | No es una orden. No hay barrido. Incidente de saldo atrapado. Recuperación `BLOCKED`. |
| Firmante comprometido | Se deja de firmar. Las firmas ya emitidas viven hasta su vencimiento. Un contrato nuevo solo existe si el CTO lo acepta. El viejo no se actualiza. |
| Disputa de beneficiario | No cambia direcciones ya pagadas ni implica un derecho legal. Registro de disputa, sin asiento al revés. |
| La cadena pagó y PostgreSQL falló | Se relee el receipt. La unicidad del log impide un segundo revenue. No se pide al fan que pague otra vez. |
| La cadena pagó y el archivo no se entregó | El grant se reintenta. No se devuelve el USDC desde este diseño. |

El contenido no sale de un evento observado sin finalidad ni de un fallo de persistencia todavía no reconciliado.
