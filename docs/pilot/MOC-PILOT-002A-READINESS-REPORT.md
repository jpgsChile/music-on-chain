# MOC-PILOT-002A readiness

| Field | Value |
|-------|-------|
| **Purpose** | Record what MOC-PILOT-002A implemented locally and what remains outside this repository before a Base Sepolia purchase. |
| **Dependencies** | [Pilot index](./README.md) · [USDC observation](./MOC-PILOT-002A-BASE-SEPOLIA-VERIFICATION.md) · [CTO gate](./MOC-PILOT-002A-CTO-APPROVAL-GATE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Checkout states](./MOC-PILOT-002A-CHECKOUT-STATE-MACHINE.md) · [Orders](./MOC-PILOT-002A-PURCHASE-ORDER-PERSISTENCE.md) · [Evidence](./MOC-PILOT-002A-TEST-EVIDENCE.md) |

<!-- doc-id: pilot/MOC-PILOT-002A-READINESS-REPORT.md -->

Marker: `MOC_PILOT_002A_CONDITIONAL`.

Local preparation is in the worktree `feature/moc-pilot-002a` at base `25d587d9671bd3c496f51bfd7d2f57f2a5bc6c7d`. This cycle does not commit, promote `main`, push, deploy, or broadcast.

## Gap matrix

| Priority | Gap | State |
| --- | --- | --- |
| P0 | Public checkout can be opened with env flags alone | Closed in code. Flags are ignored. `liveSubmissionPermitted` stays false. |
| P0 | Browser price, token, chain, or recipients | Rejected by the existing server quote guard. |
| P0 | Purchase order only in memory | `PilotCheckoutOrder` persists on PostgreSQL with idempotency and a version check. |
| P0 | USDC candidate unverified | Read-only observation recorded. Activation stays closed. |
| P0 | Privy development app id | Missing in this worktree. The screen does not pretend to be a session. |
| P0 | Deploy, signer, treasury, artist wallet, CLEAVER consent | Not created and not invented. |
| P1 | Public audio route does not read `PilotCheckoutOrder` | Fail closed. A persisted row does not unlock a master on Base Sepolia. |
| P1 | Artist publication in the browser | Not executed. Privy app id is absent. |
| P1 | Sepolia gas estimate | Not taken. The planner returns `gasEstimate: null`. |
| P2 | Five-band packet | Checklist remains in the 001 readiness doc. Synthetic data only. |

## What this tree adds

Server order persistence, a checkout state machine, a fail-closed activation gate, a deploy planner that refuses a broadcast, RPC operator independence checks, a read-only USDC observation, and a Privy configuration screen that does not echo an app id.
