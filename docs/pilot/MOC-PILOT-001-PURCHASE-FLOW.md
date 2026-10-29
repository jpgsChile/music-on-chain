# MOC-PILOT-001 — Flujo de compra

| Field | Value |
|-------|-------|
| **Purpose** | Describe the server-built purchase path and the planes that must not be collapsed. |
| **Dependencies** | [EIP-712 spec](../payments/MOC-PAY-002A2-EIP712-SPEC.md) · [Accounting ADR](../payments/MOC-PAY-002D4-ACCOUNTING-SEMANTICS.md) · [Atomic purchase contract](../../contracts/src/purchase/MOCAtomicPurchase.sol) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Configuration](./MOC-PILOT-001-BASE-SEPOLIA-CONFIGURATION.md) · [Content access](./MOC-PILOT-001-CONTENT-ACCESS-SECURITY.md) · [Gap matrix](./MOC-PILOT-001-E2E-GAP-MATRIX.md) |

<!-- doc-id: pilot/MOC-PILOT-001-PURCHASE-FLOW.md -->

The public button does not send a transaction. The local path under `lib/domain/payments/pilot/` is the one Vitest executes.

`POST /api/pilot/local-purchase` repeats that path only when `MOC_PILOT_LOCAL_EVM=1` and the host is localhost. A claimed chain other than 31337 is refused, including 84532. Browser price, recipients, token, treasury, or wallet fields are refused. The response keeps `fundingVerified` and `accountingRecognized` false and does not assert CLEAVER rights. `GET /pilot/local` is the labeled harness for that route. It is not the public checkout.

1. The server quote owns price, token, chain, policy, participants, treasury, and wallets. A browser price, token, chain, or recipient list that disagrees is rejected.
2. Current sales use policy v2 / 1000 bps. A historical snapshot may keep v1 / 500 bps. Redemption at 0 bps is not this sale path.
3. Creative shares are basis points of the pool and must sum to 10000. Missing consent or a missing wallet stops the order.
4. Lines are sorted by address. The fee line is the treasury. Sum must equal gross. `executableSettlement` stays false because `MOCAtomicPurchase` already pays.
5. EIP-712 typed data is built from that order. `signWithEphemeralTestSigner` accepts only `signerKind: "ephemeral-test"` and a key passed by the caller. It does not read the environment.
6. On chain 31337 the payer approves the test token and calls `purchase`. A second call with the same order id reverts.
7. `verifyLocalAtomicExecution` checks the receipt. Chain 84532 is refused by that helper. `verifyAtomicPurchaseEvidence` still refuses chain 31337, so a local receipt cannot become Sepolia evidence.
8. Finality in this cycle is `LOCAL_SIMULATION_NOT_BASE_SEPOLIA`. Two operators must agree on ancestry. Disagreement, a broken parent, or a missing finalized head does not confirm.
9. `buildReconciliationPreview` must return MATCHED. It does not write `EconomicRevenue` and does not open a settlement intent.
10. Recognition planes stay separate:

| Plane | Local success | What it is not |
| --- | --- | --- |
| EXECUTION_VALIDATED | Receipt and transfers match the order | Finality |
| FINALITY_CONFIRMED | Simulated ancestry only | Base Sepolia finalized |
| ECONOMIC_MATCHED | Snapshot fee and lines match | A new payout |
| ACCOUNTING_ELIGIBLE | The three planes above, gate CLOSED | ACCOUNTING_RECOGNIZED |
| ACCOUNTING_RECOGNIZED | Only if a later call passes `accountingGate: "AUTHORIZED"` | Enabled in this build's purchase flow |
| CONTENT_ACCESS_GRANTED | Execution, finality, and economics match, and the grant is not revoked | A purchase order by itself |

`fundingVerified` remains false. A database failure during reconciliation holds content and does not create a second settlement.
