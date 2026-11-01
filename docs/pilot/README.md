# MOC-PILOT-001

| Field | Value |
|-------|-------|
| **Purpose** | Index for the Base Sepolia Artist Studio pilot preparation. This cycle does not deploy, sign with a custodial key, or recognize revenue. |
| **Dependencies** | [Documentation Hub](../README.md) · [PAY-002D remaining risks](../payments/MOC-PAY-002D-REMAINING-RISKS.md) · [Accounting semantics](../payments/MOC-PAY-002D4-ACCOUNTING-SEMANTICS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Hub](../README.md) · [Audit](./MOC-PILOT-001-CURRENT-STATE-AUDIT.md) · [002A readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [002B decision](./MOC-PILOT-002B-CTO-DECISION.md) |

<!-- doc-id: pilot/README.md -->

Marker for MOC-PILOT-001 remains `MOC_PILOT_001_CONDITIONAL`. MOC-PILOT-002A is `MOC_PILOT_002A_CONDITIONAL`: local checkout preparation is in the tree and public Base Sepolia submission stays locked.

## MOC-PILOT-002A

| Document | Purpose |
| --- | --- |
| [MOC-PILOT-002A-READINESS-REPORT.md](./MOC-PILOT-002A-READINESS-REPORT.md) | Local preparation and gap matrix |
| [MOC-PILOT-002A-BASE-SEPOLIA-VERIFICATION.md](./MOC-PILOT-002A-BASE-SEPOLIA-VERIFICATION.md) | Read-only USDC and chain observation |
| [MOC-PILOT-002A-RPC-ARCHITECTURE.md](./MOC-PILOT-002A-RPC-ARCHITECTURE.md) | Two operators, no URL in git |
| [MOC-PILOT-002A-PRIVY-INTEGRATION.md](./MOC-PILOT-002A-PRIVY-INTEGRATION.md) | Missing app id and the setup steps |
| [MOC-PILOT-002A-PURCHASE-ORDER-PERSISTENCE.md](./MOC-PILOT-002A-PURCHASE-ORDER-PERSISTENCE.md) | PostgreSQL order, idempotency, no funding flag |
| [MOC-PILOT-002A-CONTRACT-DEPLOYMENT-PLAN.md](./MOC-PILOT-002A-CONTRACT-DEPLOYMENT-PLAN.md) | Planner that refuses a broadcast |
| [MOC-PILOT-002A-SIGNER-AND-TREASURY.md](./MOC-PILOT-002A-SIGNER-AND-TREASURY.md) | Separated roles, no keys created |
| [MOC-PILOT-002A-CHECKOUT-STATE-MACHINE.md](./MOC-PILOT-002A-CHECKOUT-STATE-MACHINE.md) | Named states and fail-closed flags |
| [MOC-PILOT-002A-TEST-EVIDENCE.md](./MOC-PILOT-002A-TEST-EVIDENCE.md) | Local checks and omitted network actions |
| [MOC-PILOT-002A-PREPRODUCTION-RUNBOOK.md](./MOC-PILOT-002A-PREPRODUCTION-RUNBOOK.md) | Sequence that was not executed |
| [MOC-PILOT-002A-CTO-APPROVAL-GATE.md](./MOC-PILOT-002A-CTO-APPROVAL-GATE.md) | Decisions that remain closed |

## MOC-PILOT-002B-PRE

| Document | Purpose |
| --- | --- |
| [MOC-PILOT-002B-PRE-OPERATIONS.md](./MOC-PILOT-002B-PRE-OPERATIONS.md) | Privy, database, USDC, RPC, signer, and checkout preparation |
| [MOC-PILOT-002B-PRE-ACTIVATION-MANIFEST.md](./MOC-PILOT-002B-PRE-ACTIVATION-MANIFEST.md) | Resource states without secrets |
| [MOC-PILOT-002B-PRE-CTO-APPROVALS.md](./MOC-PILOT-002B-PRE-CTO-APPROVALS.md) | Separate approvals A through G |

## MOC-PILOT-002B

| Document | Purpose |
| --- | --- |
| [MOC-PILOT-002B-PRIVY-ROOT-CAUSE.md](./MOC-PILOT-002B-PRIVY-ROOT-CAUSE.md) | Origin mismatch that produced the Privy error |
| [MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md](./MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md) | Real session steps that were not executed |
| [MOC-PILOT-002B-AUTH-LIFECYCLE.md](./MOC-PILOT-002B-AUTH-LIFECYCLE.md) | Login → logout → relogin without F5 |
| [MOC-PILOT-002B-IDENTITY-GATE.md](./MOC-PILOT-002B-IDENTITY-GATE.md) | Final identity evidence and commit inventory |
| [MOC-PILOT-002B-SESSION-HARDENING.md](./MOC-PILOT-002B-SESSION-HARDENING.md) | Single active MOC session per Actor |
| [MOC-PILOT-002B-ARTIST-STUDIO-READINESS.md](./MOC-PILOT-002B-ARTIST-STUDIO-READINESS.md) | Studio gate without a binding |
| [MOC-PILOT-002B-CHECKOUT-INTEGRATION.md](./MOC-PILOT-002B-CHECKOUT-INTEGRATION.md) | Purchase path left locked |
| [MOC-PILOT-002B-SECURITY-REVIEW.md](./MOC-PILOT-002B-SECURITY-REVIEW.md) | Findings for this cycle |
| [MOC-PILOT-002B-CTO-DECISION.md](./MOC-PILOT-002B-CTO-DECISION.md) | Conditional marker |
