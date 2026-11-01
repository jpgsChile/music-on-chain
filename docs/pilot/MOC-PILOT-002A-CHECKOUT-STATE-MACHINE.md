# Checkout state machine

| Field | Value |
|-------|-------|
| **Purpose** | Name the checkout states and the rule that keeps public submission closed. |
| **Dependencies** | [Readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [Orders](./MOC-PILOT-002A-PURCHASE-ORDER-PERSISTENCE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Content access](./MOC-PILOT-001-CONTENT-ACCESS-SECURITY.md) · [Evidence](./MOC-PILOT-002A-TEST-EVIDENCE.md) |

<!-- doc-id: pilot/MOC-PILOT-002A-CHECKOUT-STATE-MACHINE.md -->

States: `ORDER_CREATED`, `AWAITING_APPROVAL`, `AWAITING_SIGNATURE`, `READY_TO_SUBMIT`, `SUBMITTED`, `EXECUTION_VALIDATED`, `FINALITY_PENDING`, `FINALITY_CONFIRMED`, `RECONCILIATION_MATCHED`, `ACCESS_GRANTED`, `FAILED`, `EXPIRED`, `BLOCKED`.

There is no `paid=true`. Access is a separate plane. `GRANT_ACCESS` is legal only from `RECONCILIATION_MATCHED`, with the same actor, an active session, a matching snapshot, and both funding and accounting requests false. A browser mark never grants playback.

`PUBLIC_CHECKOUT` accepts only `BLOCK`. `SUBMIT` in `LOCAL_MACHINE` records `LOCAL_MACHINE_NOT_BROADCAST` and `broadcast: false`. `SETTLE_AGAIN` throws `SECOND_SETTLEMENT_FORBIDDEN`. A second `SUBMIT` throws `REPLAY`.

Flags:

- `MOC_BASE_SEPOLIA_CHECKOUT_ENABLED`
- `MOC_BASE_SEPOLIA_CONTRACT_VERIFIED`
- `MOC_BASE_SEPOLIA_RPC_QUORUM_READY`
- `MOC_BASE_SEPOLIA_SIGNER_READY`
- `MOC_BASE_SEPOLIA_ACCOUNTING_ENABLED`

All five may be the string `true` and the decision remains `ready: false`, `liveSubmissionPermitted: false`, `fundingVerifiedPermitted: false`, `accountingRecognitionPermitted: false`. Setting the accounting flag adds `ACCOUNTING_FLAG_REFUSED`.

`GET` and `POST /api/checkout/base-sepolia` return 403 with that decision. They do not accept a body as a price.

An L2 finality confirmation is labeled `FINALITY_CONFIRMED_L2_POLICY`. It does not set `fundingVerified`.
