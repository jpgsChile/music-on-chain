# Purchase order persistence

| Field | Value |
|-------|-------|
| **Purpose** | Describe the PostgreSQL order used by the Base Sepolia checkout preparation. |
| **Dependencies** | [Readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [Data model](../data-model/README.md) · [Atomic purchase evidence](../payments/MOC-PAY-002D4-ACCOUNTING-SEMANTICS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [State machine](./MOC-PILOT-002A-CHECKOUT-STATE-MACHINE.md) · [Migration](../../prisma/migrations/20261029190000_pilot_checkout_order/migration.sql) |

<!-- doc-id: pilot/MOC-PILOT-002A-PURCHASE-ORDER-PERSISTENCE.md -->

`PilotCheckoutOrder` is a server row. The price, token, chain, participants, treasury, and snapshot come from `buildPilotOrder`. A browser claim that disagrees is rejected before insert.

The unique key is `(buyerActorRef, idempotencyKey)`. A repeated key returns the same row when the release and price match, and raises `IDEMPOTENCY_CONFLICT` when they do not. Updates compare `version`. A lost race raises `CONCURRENCY_CONFLICT`.

SQL checks force `fundingVerified = false` and `accountingRecognized = false`. The migration does not write `EconomicRevenue`.

`down.sql` drops only this table. The ephemeral PostgreSQL test applied the full migration set, dropped the table, reapplied it, and rejected a row that tried to set funding verified. No shared Supabase database was migrated.

`POST /api/checkout/base-sepolia` does not insert a row and does not open a database. Persistence is reached from the repository in tests. A database error returns access `WITHHELD`.

The older `sim_purchase_order` tables remain the isolated payment simulation. They are not this order. `AtomicPurchaseEvidence` remains the execution evidence plane and is not rewritten here.
