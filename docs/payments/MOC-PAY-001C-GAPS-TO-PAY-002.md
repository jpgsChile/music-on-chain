# MOC-PAY-001C — Brechas hacia PAY-002

| Field | Value |
|-------|-------|
| **Purpose** | List what the local vertical left open so a later testnet verifier is not mistaken for this simulation. |
| **Dependencies** | [Implementation](./MOC-PAY-001C-IMPLEMENTATION.md) · [PAY-001B roadmap](./MOC-PAY-001B-IMPLEMENTATION-ROADMAP.md) · [CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Security boundaries](./MOC-PAY-001C-SECURITY-BOUNDARIES.md) · [PAY-001A gap analysis](./MOC-PAY-001A-GAP-ANALYSIS.md) |

<!-- doc-id: payments/MOC-PAY-001C-GAPS-TO-PAY-002.md -->

PAY-002 is not authorized by this vertical.

| Gap | Status | Why it remains |
|-----|--------|----------------|
| Receipt and ERC-20 `Transfer` log | BLOCKED | The provider compares bigints. It does not read a node |
| `funding = verified` | BLOCKED | Writing it would let a later Base adapter treat a simulation as settleable. The in-memory preview uses `funding: "simulated"` and discards it |
| `EconomicRevenue` / `EconomicEntitlement` for this order | PROPOSED | Separate `sim_ledger_entry` rows avoid a second source of payable inside the kernel. PAY-002 can call `recordRevenueOnce` only after real evidence |
| Payee | PROPOSED | The snapshot stores a reference token address and no production recipient. CTO decisions on custody and settlement are still open |
| Finality and reorg | BLOCKED | No block depth exists in the simulator |
| Public checkout | BLOCKED | `PurchaseModal` still sends native value through `parseEther` and still records `localStorage` |
| Master audio | BLOCKED | Files under `public/assets/` stay public. `GatedAudioPlayer` still receives the full URL. A simulated grant does not change that. Remediation is a later content change, not a flag on this order |
| Settlement | BLOCKED | `MOCSettlement` and `executeSettlementIntent` are not called. Account 1200 does not exist here |
| Refunds and withdrawals | BLOCKED | No instruction is executable |
| Float price column | PROPOSED | `priceUsdc` is still a float. Exact dust uses `internalServerAtomicUnits` on the server function only |
| Attempt concurrency | IMPLEMENTED | Two connections accepting one open order are serialized with `FOR UPDATE`. One ledger remains |
| Contract e2e | BLOCKED for this gate | `npm run test:e2e` sends local chain transactions. This change does not touch those files, and the authorization forbids transactions |

## What PAY-002 can reuse

The order, the frozen snapshot, the idempotency key, the evidence-key uniqueness, the session check, and the rule that a client cannot post `verified`. It must not reuse `SIMULATED_PAYMENT_ACCEPTED` as a synonym of `verified`.
