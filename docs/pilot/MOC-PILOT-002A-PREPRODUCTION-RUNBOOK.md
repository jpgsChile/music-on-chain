# Preproduction runbook

| Field | Value |
|-------|-------|
| **Purpose** | Sequence the external resources for an isolated preproduction purchase, without performing them. |
| **Dependencies** | [Readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [CTO gate](./MOC-PILOT-002A-CTO-APPROVAL-GATE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Privy](./MOC-PILOT-002A-PRIVY-INTEGRATION.md) · [RPC](./MOC-PILOT-002A-RPC-ARCHITECTURE.md) · [Deployment](./MOC-PILOT-002A-CONTRACT-DEPLOYMENT-PLAN.md) |

<!-- doc-id: pilot/MOC-PILOT-002A-PREPRODUCTION-RUNBOOK.md -->

Production is out of scope. Nothing in this runbook was executed on Vercel, Supabase, or Base Sepolia.

## Isolated resources

| Resource | Rule |
| --- | --- |
| Vercel | A preview or a separately named preprod project. Do not change production env. |
| PostgreSQL | A new preprod database. Apply `prisma/migrations` only after CTO authorization. Do not use the shared Supabase project. |
| Privy | A development application. See the Privy note. |
| Chain | Base Sepolia, chain id 84532. |
| RPC | Two operators. URLs outside git. |
| Signer | Server custody. Not a browser key. Not a database column. |
| Treasury and artist wallets | Addresses the owners control. Not invented here. |
| USDC | Proxy `0x036CbD53842c5426634e7929541eC2318f3dCF7e` only after the CTO accepts the observation. |
| Purchase contract | Empty until a deployment receipt exists. |
| Audio | Masters stay outside `public/`. `MOC_CONTENT_URL_SECRET` is per environment and untracked. |
| Logs | Log order id, chain id, and reason codes. Do not log signatures, app secrets, or RPC URLs. |

## Activation order

1. Accept the USDC observation, including the implementation hash.
2. Create the Privy development app and the preprod database.
3. Apply migrations to that database only.
4. Create two RPC accounts and the signer custody.
5. Authorize one deployment. Verify bytecode. Record the address outside git.
6. A later change must explicitly remove `LIVE_SUBMISSION_BUILD_LOCKED`. Flags in this build cannot do that.
7. Publish one release with real consent and a real receiving wallet.
8. One fan purchase, then quorum finality, then reconciliation.
9. Only a matched reconciled order may be considered for content access. Accounting stays off until a separate authorization.

If deployment fails, do not point the app at a guessed address. If the two RPCs disagree, leave the order blocked. If PostgreSQL is unavailable, leave access withheld.
