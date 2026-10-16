# MOC-PAY-002D.3 — Preview de conciliación

| Field | Value |
|-------|-------|
| **Purpose** | Describir la vista determinista que confronta orden, snapshot, kernel y transferencias atribuidas sin ejecutar pagos. |
| **Dependencies** | [Kernel economics](../backend-architecture/README.md) · [PAY-002D.1 boundaries](./MOC-PAY-002D1-INTEGRATION-BOUNDARIES.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Persistence](./MOC-PAY-002D2-PERSISTENCE-ARCHITECTURE.md) · [Risks](./MOC-PAY-002D-REMAINING-RISKS.md) |

<!-- doc-id: payments/MOC-PAY-002D3-RECONCILIATION-PREVIEW.md -->

## Función

`buildReconciliationPreview` llama a `recordRevenue` del kernel en modo cálculo (`funding: declared`) y **no** persiste `EconomicRevenue`.

Salida tipada:

- Bruto, pool artistas, fee MOC (política v2 / 1000 bps).
- Líneas con `ActorRef`, importe, bps y `transferLogIndex` si hay match.
- `diffs` detectados.
- `executableSettlement: false`
- `fundingVerified: false`

El contrato atómico ya transfirió USDC a los destinatarios. Un futuro reconocimiento contable debe reflejar esas transferencias ejecutadas, no generar nuevas instrucciones de payout.
