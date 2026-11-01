# Signer and treasury separation

| Field | Value |
|-------|-------|
| **Purpose** | Separate the wallets a later Base Sepolia purchase needs, without creating keys. |
| **Dependencies** | [Readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [Deployment plan](./MOC-PILOT-002A-CONTRACT-DEPLOYMENT-PLAN.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [RPC](./MOC-PILOT-002A-RPC-ARCHITECTURE.md) · [CTO gate](./MOC-PILOT-002A-CTO-APPROVAL-GATE.md) |

<!-- doc-id: pilot/MOC-PILOT-002A-SIGNER-AND-TREASURY.md -->

These roles do not share a wallet.

| Role | Does | Must not |
| --- | --- | --- |
| `DEPLOYER` | Sends the one deployment transaction after authorization. | Sign purchase orders or receive fees. |
| `ORDER_SIGNER` | Signs EIP-712 authorizations on the server. | Be shipped to the browser or stored in PostgreSQL. |
| `MOC_TREASURY` | Receives the protocol line. | Deploy or sign orders. |
| `ARTIST_WALLET` | Receives that artist's line. | Be invented for CLEAVER. |
| `FAN_WALLET` | Pays test USDC and is `msg.sender`. | Be the signer. |

The signer is immutable. If it is compromised, the recovery is a new deployment with a new signer and a stop on the old contract address. There is no rotation function to patch.

Custody proposed for a later decision: a KMS or HSM that signs EIP-712 digests and never exports the key to the Next.js process environment in the browser bundle. This cycle does not integrate a vendor and does not sign.

Testnet keys must be created separately from production keys. Revocation is: disable the order route, stop using the address, and require a new authorized deployment. Limits before that deployment should include a maximum gross amount per order and a short expiry. Those limits are not enforceable on chain beyond `expiresAt` and the signed gross amount until a later change, which this cycle does not make.

No private key was generated for Base Sepolia. Local Anvil keys already in the repository remain local-test fixtures.
