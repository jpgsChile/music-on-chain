# MOC-PAY-002A — Dominio y persistencia

| Field | Value |
|-------|-------|
| **Purpose** | Definir la máquina de estados del cobro real y las restricciones que impiden doble atribución y doble revenue, sin crear migraciones. |
| **Dependencies** | [Verifier](./MOC-PAY-002A-VERIFIER-ARCHITECTURE.md) · [PAY-001B economic snapshot](./MOC-PAY-001B-ECONOMIC-SNAPSHOT.md) · [PAY-001C implementation](./MOC-PAY-001C-IMPLEMENTATION.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Finality](./MOC-PAY-002A-FINALITY-AND-REORG.md) · [Test strategy](./MOC-PAY-002A-TEST-STRATEGY.md) · [CTO decisions](./MOC-PAY-002A-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md -->

No hay migración en este diseño. Los nombres de tabla son candidatos. Si una pieza ya existe, se reutiliza.

## Estados de PaymentEvidence

| Estado | Papel |
| --- | --- |
| `EVIDENCE_CANDIDATE` | Solo el hash aportado por el comprador. |
| `EVIDENCE_OBSERVED` | Receipt y logs coinciden. Sin finalidad suficiente. |
| `EVIDENCE_FINALITY_PENDING` | La etapa de Base elegida todavía no se alcanza. |
| `EVIDENCE_VERIFIED` | Único estado desde el que se persiste `funding = verified`. |
| `EVIDENCE_REJECTED` | Token, red, importe, destino, plazo o emisor incorrectos. |
| `EVIDENCE_INVALIDATED` | El receipt cambió o desapareció antes de verificar. |

`SIMULATED_PAYMENT_OBSERVED`, `SIMULATED_PAYMENT_ACCEPTED` y `SIMULATED_PAYMENT_REJECTED` siguen siendo del simulador. Ninguno escribe `EconomicRevenue` ni escala a `EVIDENCE_VERIFIED`.

## Transición económica

Dentro de una transacción de PostgreSQL:

1. `SELECT … FOR UPDATE` de la orden y de la evidencia.
2. Releer la etapa de finalidad. Si no alcanza, no hay revenue.
3. Insertar el binding `(chainId, transactionHash, logIndex)`. Si existe, no hay segundo revenue.
4. Llamar al kernel con el snapshot ya guardado, política v2, 1000 bps, y `funding: verified`.
5. Insertar `EconomicRevenue` con origen único `(originKind, originId)` de esa orden. Si `recordRevenueOnce` encuentra un id previo, se compara el payload. Un `declared` o `simulated` previo no se trata como este pago.
6. Insertar entitlements del resultado del kernel. El verificador no recalcula bps por su cuenta.
7. Pasar la evidencia a `EVIDENCE_VERIFIED` y la orden a pagada en el sentido de cobro, no de settlement.

Si el proceso cae antes del commit, no quedan revenue ni binding. Dos verificadores en carrera dejan una fila y un conflicto de unicidad.

## Candidatos de persistencia

| Candidato | Obligatorio | Restricción |
| --- | --- | --- |
| `PaymentEvidence` | Sí, como fila real distinta de `sim_payment_evidence` | Una fila verificada por orden |
| `VerificationAttempt` | Sí, append-only | No sustituye a la evidencia |
| `ChainObservation` | Puede ser columnas de la evidencia | `blockHash`, emisor, token, importe, `logIndex` |
| `FinalityCheckpoint` | Sí, como etapa nombrada, no como contador inventado | Etapa de Base y hash de bloque |
| `PaymentOrderBinding` | Sí | Único `(chainId, transactionHash, logIndex)` y único `orderId` |

`EconomicRevenue`, `EconomicEntitlement` y `SettlementIntent` se reutilizan. `SettlementIntent` no se abre en esta transición.

## Modelo económico

El bruto del log es el bruto del snapshot. La comisión de 1000 bps y el pool creativo salen del kernel. La política histórica de 500 bps no se reescribe. La redención de 0 bps no se usa. La identidad económica sigue siendo `ActorRef`. La dirección que firmó el `Transfer` queda en la evidencia y no sustituye al actor.

Un cobro verificado crea obligaciones. No acredita la cuenta 1200. No marca entitlements como cobrados. La conciliación del settlement compara después cada payout con su log propio. Ese paso no es PAY-002.

## Invariantes

- Un log, una orden.
- Una orden verificada, un `EconomicRevenue`.
- Suma de entitlements igual al bruto.
- `available` y custodia en cero.
- El simulador no alcanza `verified`.
- El cliente no escribe `funding`.
- Mainnet permanece `MAINNET_FORBIDDEN` en este verificador.
