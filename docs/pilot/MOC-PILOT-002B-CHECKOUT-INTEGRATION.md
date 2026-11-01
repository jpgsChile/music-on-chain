# Checkout integration

| Field | Value |
|-------|-------|
| **Purpose** | Confirm the Base Sepolia purchase path stayed closed while the artist session was investigated. |
| **Dependencies** | [State machine](./MOC-PILOT-002A-CHECKOUT-STATE-MACHINE.md) · [Activation manifest](./MOC-PILOT-002B-PRE-ACTIVATION-MANIFEST.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-30 |
| **Related Documents** | [Hub](../README.md) · [Security](./MOC-PILOT-002B-SECURITY-REVIEW.md) · [CTO decision](./MOC-PILOT-002B-CTO-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-CHECKOUT-INTEGRATION.md -->

`GET /api/checkout/base-sepolia` and `POST /api/checkout/base-sepolia` still return 403 from `evaluateSepoliaActivation`. `LIVE_SUBMISSION_BUILD_LOCKED` remains. This cycle did not sign an order, request an allowance, broadcast a transaction, deploy `MOCAtomicPurchase`, set `fundingVerified`, or write `EconomicRevenue`.

`PilotCheckoutOrder` behavior is unchanged: idempotency, version compare-and-swap, and the checks that keep funding and accounting false. Those checks belong to the ephemeral PostgreSQL suite, not to a Base Sepolia transaction.

The release screen copy says purchase is closed. A local wizard is not a testnet purchase.

BASE_SEPOLIA_READY is not met. The contract is not deployed, the two RPC operators are not configured, and the signer and treasury addresses are not set. Checkout stays blocked until approval F, which this document does not grant.
