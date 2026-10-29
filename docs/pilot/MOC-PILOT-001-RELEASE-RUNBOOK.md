# MOC-PILOT-001 — Runbook de release

| Field | Value |
|-------|-------|
| **Purpose** | GO/NO-GO and rollback for a later CLEAVER testnet demo and a five-band pilot. This document does not execute a deploy. |
| **Dependencies** | [Configuration](./MOC-PILOT-001-BASE-SEPOLIA-CONFIGURATION.md) · [CTO decisions](./MOC-PILOT-001-CTO-DECISIONS.md) · [Sepolia runbook](../MOC-BASE-SEPOLIA-RUNBOOK.md) |
| **Status** | Draft |
| **Owner** | Release |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Gap matrix](./MOC-PILOT-001-E2E-GAP-MATRIX.md) · [Five bands](./MOC-PILOT-001-FIVE-BAND-READINESS.md) |

<!-- doc-id: pilot/MOC-PILOT-001-RELEASE-RUNBOOK.md -->

## Hito A — CLEAVER testnet demo

GO only when every row is true:

- One invited artist, one release, consent recorded, receiving wallet bound to the ActorRef.
- `MOCAtomicPurchase` deployed on 84532 and the bytecode compared with the reviewed source.
- Circle test USDC address confirmed on-chain, including decimals and that it is not mainnet USDC.
- Signer custody approved. The key is not in git.
- Two independent RPCs. Finality policy passes on both.
- One test purchase shows 90/10 on the test token, one transaction id, server verification, and a short-lived audio URL.
- The UI still says test USDC and not real money.
- Admin can see pending, failed, and confirmed without a second payout.

NO-GO if any HIGH or CRITICAL is open, if the checkout sends native value, if the master is under `public/`, or if `fundingVerified` is set from the browser.

## Hito B — five bands

GO only after Hito A, plus five distinct ActorRefs, five catalogs, validated wallets and consents, fan libraries backed by grants, logs for order and evidence, and a support path that can revoke a capability without paying again.

## Rollback

- Disable the public purchase route. It is already disabled.
- Stop issuing capabilities by unsetting `MOC_CONTENT_URL_SECRET`.
- Do not delete evidence rows to hide a purchase.
- Do not run a second settlement to “undo” an atomic transfer. A mistaken testnet transfer needs an incident note, not another payout.
- Application rollback is a previous Vercel deployment, which this cycle does not perform.
- Database rollback of a shared Supabase project is out of scope. Use an isolated preprod database.

## Suggested commits for a later cycle

Do not commit from this execution. A later split could be:

1. Checkout fail-closed and copy for test USDC.
2. Move masters out of `public/` and add the capability route.
3. Local atomic purchase order, authorization, and tests.
4. Pilot documents and the hub link.
