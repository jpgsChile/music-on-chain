# RPC quorum

| Field | Value |
|-------|-------|
| **Purpose** | Define two independent read providers for Base Sepolia finality without storing endpoints in git. |
| **Dependencies** | [Readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [PAY-002D finality policy](../payments/MOC-PAY-002D4-RECONCILIATION-VALIDATION.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Signer](./MOC-PILOT-002A-SIGNER-AND-TREASURY.md) · [Evidence](./MOC-PILOT-002A-TEST-EVIDENCE.md) |

<!-- doc-id: pilot/MOC-PILOT-002A-RPC-ARCHITECTURE.md -->

Finality uses both operators or it does not confirm. A failure of one source does not fall back to the other. Same `operatorId` is `SAME_OPERATOR`. The existing evaluator in `lib/domain/payments/evidence/finality/policy.ts` already returns `FINALITY_CONFLICT` in that case.

## Configuration names

These names are not assigned in the repository:

- `MOC_RPC_PRIMARY_OPERATOR`
- `MOC_RPC_PRIMARY_ENDPOINT_ID`
- `MOC_RPC_SECONDARY_OPERATOR`
- `MOC_RPC_SECONDARY_ENDPOINT_ID`

Endpoint URLs stay outside git. `parseOperatorRef` does not read a URL. A value that contains `http://`, `https://`, or a secret-shaped token is rejected.

Timeouts already defined for the payment port: 5 seconds, 2 retries, 250 ms backoff. Those retries repeat the same operator. They do not replace a missing second operator.

## Proposed operators

Use two companies. Two hostnames of one company are not independence.

| Role | Candidate | Notes |
| --- | --- | --- |
| Primary | Alchemy Base Sepolia | Separate account from production. |
| Secondary | QuickNode or Infura Base Sepolia | Must not be an Alchemy endpoint. |

Public `https://sepolia.base.org` was used once for the USDC read. It is not an operator pair and it is not a finality quorum.

## Cost sketch

Public list prices change. This is not a purchase. A testnet developer plan is often USD 0–49 per operator per month. Budget two accounts. Do not buy them in this cycle.

## Finality label

A Base `finalized` head is an L2 observation. It is not a claim of Ethereum L1 irreversibility. Confirmed finality in this design still leaves `fundingVerified` false.
