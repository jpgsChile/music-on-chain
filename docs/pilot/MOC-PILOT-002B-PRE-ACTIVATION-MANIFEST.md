# Activation manifest

| Field | Value |
|-------|-------|
| **Purpose** | State each external resource as READY, MISSING, UNVERIFIED, or BLOCKED without secrets. |
| **Dependencies** | [Operations](./MOC-PILOT-002B-PRE-OPERATIONS.md) · [002A checkout states](./MOC-PILOT-002A-CHECKOUT-STATE-MACHINE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Approvals](./MOC-PILOT-002B-PRE-CTO-APPROVALS.md) · [USDC observation](./MOC-PILOT-002A-BASE-SEPOLIA-VERIFICATION.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-PRE-ACTIVATION-MANIFEST.md -->

Built from an empty environment in this worktree. A present address would be `UNVERIFIED`. A private key in a role variable is `BLOCKED` and is not printed. `liveSubmissionPermitted` is false.

| Resource | State | Meaning |
| --- | --- | --- |
| Privy app id | MISSING | Development app id not in the environment. |
| Privy origins and callbacks | MISSING | Dashboard values are not in git. |
| Base Sepolia chain | UNVERIFIED | One public read matches 84532. That is not a quorum. |
| USDC proxy | UNVERIFIED | Pinned address. One source matched. |
| USDC implementation | UNVERIFIED | Hash matches the pin on one source. |
| RPC primary | MISSING | Operator id not configured. |
| RPC secondary | MISSING | Operator id not configured. |
| MOCAtomicPurchase | MISSING | Not deployed. |
| Deployer | MISSING | No address. |
| Order signer | MISSING | No address. A key would be rejected. |
| Treasury | MISSING | No address. |
| Artist wallet | MISSING | Not invented. |
| Fan wallet | MISSING | Supplied by the fan at purchase time, later. |
| Preprod database | MISSING | No isolated database URL in this worktree. |
| Migration artifact | READY | `PilotCheckoutOrder` migration and `down.sql` exist. |
| Shared database migration | BLOCKED | Supabase shared is out of scope. |
| Audio URL secret | MISSING | Masters stay outside `public/`. |
| Consent | MISSING | No band packet has been accepted. |
| Checkout | BLOCKED | Submission lock remains. |
| Productive accounting | BLOCKED | Testnet policy keeps recognition off. |

The machine-readable copy is `buildActivationManifest`. `GET /api/checkout/base-sepolia` returns it with status 403.
