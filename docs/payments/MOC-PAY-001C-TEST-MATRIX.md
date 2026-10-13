# MOC-PAY-001C — Matriz de pruebas

| Field | Value |
|-------|-------|
| **Purpose** | Map each required case to the ephemeral PostgreSQL test that covers it. |
| **Dependencies** | [Implementation](./MOC-PAY-001C-IMPLEMENTATION.md) · `lib/domain/payments/simulation/simulation.postgres.test.ts` |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Security boundaries](./MOC-PAY-001C-SECURITY-BOUNDARIES.md) · [Gaps to PAY-002](./MOC-PAY-001C-GAPS-TO-PAY-002.md) |

<!-- doc-id: payments/MOC-PAY-001C-TEST-MATRIX.md -->

File: `lib/domain/payments/simulation/simulation.postgres.test.ts`. Database: Docker PostgreSQL started by `acquireEphemeralPostgres`, database name `moc_p4`, not a shared server. Schema for `sim_*` is applied in that database only.

| # | Case | Result in the test |
|---|------|--------------------|
| 1 | Orden válida | `opens a valid order` — gross `10000000`, fee `1000000`, pool `9000000` |
| 2 | Precio manipulado | HTTP `price` returns `CLIENT_FIELD_FORBIDDEN` and writes no row |
| 3 | Activo incorrecto | `assertSimulatedMoney` with `ETH` throws `ASSET_MISMATCH` |
| 4 | Decimales incorrectos | Decimals `18` throw `DECIMALS_REJECTED` |
| 5 | Participaciones múltiples | 70/30 become `6300000` and `2700000` |
| 6 | Redondeo y residuo | Gross `10000001` gives pool `9000001` and a one-unit remainder to the earlier `actorRef` |
| 7 | Orden expirada | `ttlMs: -1` then accept throws `ORDER_EXPIRED` |
| 8 | Reintento idempotente | Same key returns one order. Same evidence key returns `IDEMPOTENT` and keeps 4 ledger lines |
| 9 | Evidencia duplicada | Covered by the idempotent accept |
| 10 | Evidencia de otra orden | Second order with the same key throws `EVIDENCE_REPLAY` |
| 11 | Pago insuficiente | Tender `9999999` is `UNDERPAID` and writes no ledger |
| 12 | Sobrepago | Tender `10000001` is `OVERPAID` |
| 13 | Fallo de persistencia | `fault: "before-commit"` leaves `SIMULATED_ORDER_OPEN` and zero lines |
| 14 | Concurrencia | Two connections share one idempotency key. Two accepts on one open order leave a single 4-line ledger |
| 15 | Actor no autorizado | Intruder `GET` is 403 |
| 16 | Binding revocado | Revoked C-BIND subject receives 401 and does not open an order |
| 17 | Cambio posterior de wallet | `ActorWallet` update leaves `integrityHash` unchanged |
| 18 | Cambio posterior de participaciones | Old snapshot stays one participant. A later order sees two |
| 19 | Funding `verified` desde el cliente | Body field `funding` is `CLIENT_FIELD_FORBIDDEN` |
| 20 | Settlement real desde el mock | Action `settle` is 403 `SIMULATED_SETTLEMENT_FORBIDDEN`. `EconomicSettlement` count stays 0 |
| 21 | Mock deshabilitado | `NODE_ENV=production`, adapter `base`, or missing flag throws. The route returns 403 |
| 22 | Conciliación inconsistente | An extra credit line yields `SIMULATED_RECONCILIATION_EXCEPTION` |

A matching ledger returns `SIMULATED_RECONCILIATION_MATCHED`. Accepted orders still expose `funding: null`, `availableUnits: "0"`, and `SIMULATED_ACCESS_WITHHELD`.

The simulation sources do not contain `parseEther`, `eth_sendTransaction`, `executeSettlementIntent`, or `putAssessed`. `components/PurchaseModal.tsx` still calls `payWithNative`. That checkout was not switched on.
