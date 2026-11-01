# Separate CTO approvals

| Field | Value |
|-------|-------|
| **Purpose** | Split the next authorizations so one approval does not open the rest. |
| **Dependencies** | [Operations](./MOC-PILOT-002B-PRE-OPERATIONS.md) · [Manifest](./MOC-PILOT-002B-PRE-ACTIVATION-MANIFEST.md) · [002A CTO gate](./MOC-PILOT-002A-CTO-APPROVAL-GATE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-30 |
| **Related Documents** | [Hub](../README.md) · [Signer](./MOC-PILOT-002A-SIGNER-AND-TREASURY.md) · [Five bands](./MOC-PILOT-001-FIVE-BAND-READINESS.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-PRE-CTO-APPROVALS.md -->

Each letter is a separate decision. Granting one does not grant the next.

| Letter | Decision | Still required from the CTO | This cycle |
| --- | --- | --- | --- |
| A | Development Privy app | Confirm the existing app is not production, then add `http://127.0.0.1:3461` and `http://localhost:3461`. The app id is already present locally and was not printed. | Origin missing; login not executed |
| B | Isolated PostgreSQL PREPROD | A new database URL outside git, a backup, and permission to apply the existing migration list there | Not applied |
| C | Two RPC operators | Two company names, endpoint ids, and URLs stored outside git | Not purchased |
| D | Testnet identities | Public addresses for deployer, order signer, and treasury, plus the custody system that will sign | No key created |
| E | Deploy `MOCAtomicPurchase` | Written permission for one transaction on chain 84532, with the USDC proxy and the order signer as constructor arguments | Planner still refuses |
| F | First test USDC purchase | Permission to remove `LIVE_SUBMISSION_BUILD_LOCKED` in a later change, after E is verified | Lock remains |
| G | Content access after reconciliation | Permission to issue a master URL only after quorum, snapshot match, and the same actor | Access stays withheld |

A does not deploy a contract. B does not open checkout. C does not set `fundingVerified`. D does not put a key in PostgreSQL or in the browser. E does not execute a fan purchase. F does not recognize revenue. G does not run before F has a matched reconciliation.

The signer is immutable. Approval E must name the signer address, because replacing it later means another deployment. Test USDC is not money. Productive accounting is not part of A through G.
