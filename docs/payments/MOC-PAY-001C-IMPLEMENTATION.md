# MOC-PAY-001C — Implementación local

| Field | Value |
|-------|-------|
| **Purpose** | Record the isolated simulated purchase vertical: what was implemented, what stays simulated, and what was not authorized. |
| **Dependencies** | [PAY-001B domain](./MOC-PAY-001B-DOMAIN.md) · [PAY-001B roadmap](./MOC-PAY-001B-IMPLEMENTATION-ROADMAP.md) · [PAY-001A AS-IS](./MOC-PAY-001A-AS-IS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Test matrix](./MOC-PAY-001C-TEST-MATRIX.md) · [Security boundaries](./MOC-PAY-001C-SECURITY-BOUNDARIES.md) · [Gaps to PAY-002](./MOC-PAY-001C-GAPS-TO-PAY-002.md) · [PAY-001D hardening](./MOC-PAY-001D-HARDENING-REPORT.md) |

<!-- doc-id: payments/MOC-PAY-001C-IMPLEMENTATION.md -->

Branch `feature/moc-pay-001c` at `ba53bf7d02b5f04f2cca3c58fe00bd4ca7b7f738`. No commit was created.

## IMPLEMENTED

Server-side simulated purchase flow in `lib/domain/payments/simulation/`.

| Piece | Where | Persistence |
|-------|--------|-------------|
| PurchaseOrder, PurchaseItem, PaymentIntent | `service.ts` tables `sim_purchase_order`, `sim_purchase_item`, `sim_payment_intent` | Ephemeral PostgreSQL only |
| PaymentAttempt, SimulatedPaymentEvidence | `sim_payment_attempt`, `sim_payment_evidence` | Same |
| EconomicSnapshot | `snapshot.ts`, JSON on the order, SHA-256 integrity hash | Frozen at creation |
| Simulated ledger | `sim_ledger_entry` accounts 3100, 2100, 2200 | Obligations only. `withdrawable` is false. Available units are `0` |
| SimulatedReconciliation | `reconcileSimulatedOrder` | `SIMULATED_RECONCILIATION_MATCHED` or `SIMULATED_RECONCILIATION_EXCEPTION` |
| HTTP | `app/api/payments/simulation/orders` | Session required. Disabled unless both simulation flags are set |

The kernel functions `recordRevenue`, `currentSalesFeePolicy`, `distributionRuleFromRelease`, and `priceToMinorUnits` calculate the snapshot in memory. The result is not passed to `putAssessed` or `recordRevenueOnce`. `EconomicRevenue.fundingStatus` is not set to `verified`.

DDL lives in `schema.ts` and runs only after the simulation guard accepts the live connection. The prefix-only name check from this phase is superseded by [PAY-001D](./MOC-PAY-001D-HARDENING-REPORT.md). It is not a file under `prisma/migrations`.

## SIMULATED

Tenders are compared in `evaluateSimulatedTender`. There is no RPC and no `eth_sendTransaction`.

| State | Meaning |
|-------|---------|
| `SIMULATED_PAYMENT_OBSERVED` | A candidate amount was recorded. No obligation |
| `SIMULATED_PAYMENT_ACCEPTED` | The tender equals the frozen gross. Obligations are projected. Funding stays null |
| `SIMULATED_PAYMENT_REJECTED` | Underpay, overpay, or explicit reject. The order stays open |

Order statuses are `SIMULATED_ORDER_OPEN`, `SIMULATED_ORDER_EXPIRED`, and `SIMULATED_ORDER_ACCEPTED`. None of them is a settled payment.

The reference token `0x1111111111111111111111111111111111111111` is a label for chain `84532`, asset `USDC`, 6 decimals. Nothing calls that address.

Content access is always `SIMULATED_ACCESS_WITHHELD`. Download returns `file: null`.

## PROPOSED

PAY-002 still has to observe a real ERC-20 transfer, write `funding = verified` from server evidence, and keep the public checkout unchanged until that exists. The float column `MusicRelease.priceUsdc` is read through `priceToMinorUnits`. Amounts that do not round-trip use the server-only argument `internalServerAtomicUnits`, which the HTTP parser cannot set.

## BLOCKED

Real funds, real settlement, new contracts, shared migrations, Soroban changes, refunds, withdrawals, custodial balance 1200, and `ContentAccessGrant` for a real file. R2 stays blocked. No reauthentication threshold was added. The public catalog and `PurchaseModal` were not switched to this vertical.

## Economic invariants enforced here

- New snapshots use policy v2 at 1000 bps of gross. Convenience bps stay 0.
- Creative pool plus protocol fee equals gross.
- Participant units plus protocol units equal gross, using `allocateByBps`.
- A historical `EconomicRevenue` row at 500 bps is not rewritten.
- Redemption policy remains 0 bps and is not invoked.
- Gas is not an amount in the snapshot (`networkFeeExcluded: true`).
- Retry of the same evidence key does not insert a second ledger.
- A persistence throw before commit leaves the order open and the ledger empty.
