# MOC-PILOT-001 — Decisiones CTO

| Field | Value |
|-------|-------|
| **Purpose** | List decisions that stay closed until the CTO authorizes MOC-PILOT-002. |
| **Dependencies** | [PAY-002A.2 matrix](../payments/MOC-PAY-002A2-CTO-DECISION-MATRIX.md) · [PAY-002D risks](../payments/MOC-PAY-002D-REMAINING-RISKS.md) · [Accounting ADR](../payments/MOC-PAY-002D4-ACCOUNTING-SEMANTICS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Configuration](./MOC-PILOT-001-BASE-SEPOLIA-CONFIGURATION.md) · [Runbook](./MOC-PILOT-001-RELEASE-RUNBOOK.md) |

<!-- doc-id: pilot/MOC-PILOT-001-CTO-DECISIONS.md -->

The four approved economic rules stay in force: new eligible sales 1000 bps, historical snapshots keep their bps including 500, redemption 0 bps, and an atomic purchase is not a second settlement. MOC-FIN-001 is not implemented here.

| # | Decision | This cycle |
| --- | --- | --- |
| 1 | Deploy `MOCAtomicPurchase` on Base Sepolia | Not done. Required before a public test purchase. |
| 2 | Accept the Circle test USDC address after an on-chain bytecode and decimals check | Address is documented and inactive. |
| 3 | Choose signer custody outside the repository | No key created. |
| 4 | Name treasury and beneficiary wallets for the demo | Not set. |
| 5 | Choose two independent RPC operators | Not set. |
| 6 | Allow `fundingVerified` only after the finality policy passes on those RPCs | Remains false. |
| 7 | Allow `ACCOUNTING_RECOGNIZED` for an already-executed transfer, without `SettlementIntent` | Gate exists in pure code and is not passed by the purchase flow. |
| 8 | Apply evidence migrations on an isolated preprod database | Not run against a shared database. |
| 9 | Set `MOC_CONTENT_URL_SECRET` for short-lived audio URLs | Absent. The route returns 503. |
| 10 | Authorize a CLEAVER testnet demo with real consent and a real receiving wallet | Not authorized by this document. |
| 11 | Provide a development Privy App ID for the artist session | Not present in this worktree. Do not copy a production secret into it. |

## Privy checklist

Artist Studio login uses the existing Privy session and C-BIND/1. This cycle does not add a simulated login and does not change the identity canon.

Before a browser session can pass the current gate:

1. Create a development app in the Privy dashboard. Do not reuse a production app id in this tree.
2. Set `NEXT_PUBLIC_PRIVY_APP_ID` only in an untracked env file. This worktree has no `.env.local`.
3. Confirm the session resolves an ActorRef through C-BIND/1. A wallet address is not the artist profile.
4. Confirm logout deletes the session.
5. Studio routes already return 403 when the requested ActorRef is not the session actor.

Until that app id exists, `/` stops on the missing-configuration screen. That screen is not an authenticated artist.

Next minimum step for a real test purchase: MOC-PILOT-002 with items 1–6 and 9 approved, then one broadcast purchase. Do not start that from this cycle.
