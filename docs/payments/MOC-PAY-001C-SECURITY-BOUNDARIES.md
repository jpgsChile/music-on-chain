# MOC-PAY-001C — Límites de seguridad

| Field | Value |
|-------|-------|
| **Purpose** | State the authority and isolation rules of the simulated vertical, and the failures it must keep closed. |
| **Dependencies** | [Implementation](./MOC-PAY-001C-IMPLEMENTATION.md) · [C-BIND/1](../C-BIND.md) · [PAY-001B threat model](./MOC-PAY-001B-THREAT-MODEL.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Test matrix](./MOC-PAY-001C-TEST-MATRIX.md) · [Gaps to PAY-002](./MOC-PAY-001C-GAPS-TO-PAY-002.md) · [PAY-001D hardening](./MOC-PAY-001D-HARDENING-REPORT.md) |

<!-- doc-id: payments/MOC-PAY-001C-SECURITY-BOUNDARIES.md -->

## IMPLEMENTED

`assertSimulationPermitted` refuses the vertical when `NODE_ENV` or `VERCEL_ENV` is `production`, when `MOC_SETTLEMENT_ADAPTER` is `base`, or when either `MOC_PAY_SIMULATION` or `MOC_PAY_SIMULATION_EPHEMERAL` is not `1`.

The initial database gate matched the prefix `moc_p*`. [PAY-001D](./MOC-PAY-001D-HARDENING-REPORT.md) replaces that prefix-only check. Shared migration files were not added.

Routes call `requireActorSession`. That function re-reads `IdentityBinding` and rejects a binding that is not `VIGENTE`. No new reauthentication threshold was introduced. C-BIND/1 was not modified.

The buyer is the session `actorRef`. The body cannot name another buyer. Another actor receives `ORDER_FORBIDDEN`. Price, currency, fee, participants, wallet, decimals, chain, and `funding` are `CLIENT_FIELD_FORBIDDEN`.

Evidence keys are unique. A key accepted on one order cannot satisfy another. Idempotency is `(buyer_actor_ref, idempotency_key)`. A second release id with the same key is `IDEMPOTENCY_CONFLICT`.

`action: "settle"` calls `refuseRealSettlement` and does not import the Base adapter. `action: "download"` returns `SIMULATED_ACCESS_WITHHELD` and `file: null`.

## SIMULATED

Acceptance means the tender bigint equals the snapshot gross. It does not mean a chain receipt. Ledger lines are marked `simulation = true` and `withdrawable = false`. The view forces `availableUnits` to `"0"` and `custodiedUnits` to `"0"`. `funding` on the response is `null`.

## PROPOSED

PAY-002 should keep this fail-closed gate and add a separate verifier that is the only writer of `funding = verified`. That writer must not be reachable from these simulation routes.

## BLOCKED

R2 recovery, refund execution, custodial account 1200, real `MOCSettlement` calls, Soroban contract edits, and serving master audio from a simulated acceptance. Public files such as `/assets/cleaver/mirrors.wav` remain reachable through the existing catalog. This vertical does not grant them and does not change that catalog. Remediation is a separate change: move masters out of `public/` and issue URLs only from a real `ContentAccessGrant`.

A simulated acceptance must not be displayed as a withdrawable balance in Artist Studio. These tables are not read by `EconomicLedger`.
