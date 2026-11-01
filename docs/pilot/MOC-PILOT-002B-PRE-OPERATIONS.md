# MOC-PILOT-002B-PRE operations

| Field | Value |
|-------|-------|
| **Purpose** | Record the operational checks prepared after MOC-PILOT-002A, without a public purchase. |
| **Dependencies** | [002A readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [Privy note](./MOC-PILOT-002A-PRIVY-INTEGRATION.md) · [Order persistence](./MOC-PILOT-002A-PURCHASE-ORDER-PERSISTENCE.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Manifest](./MOC-PILOT-002B-PRE-ACTIVATION-MANIFEST.md) · [Approvals](./MOC-PILOT-002B-PRE-CTO-APPROVALS.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-PRE-OPERATIONS.md -->

Marker: `MOC_PILOT_002B_PRE_CONDITIONAL`. `LIVE_SUBMISSION_BUILD_LOCKED` remains. No commit, deploy, or shared migration was made.

## Consistency with 002A

`payableQuoteFromRelease` still builds the local harness quote on chain 31337. A consented release can be restated with `draftSepoliaQuoteFromConsentedRelease`. That draft uses chain 84532 and the pinned USDC proxy, sets `submission: BLOCKED`, and does not count as a Privy session. Missing consent still throws `CONSENT_MISSING`. CLEAVER in `FIVE_BANDS` still has a null wallet and missing consent.

`GET /api/checkout/base-sepolia` still returns 403. The body now includes the activation manifest. The manifest copies no environment value.

`npm run lint` no longer calls `next lint`. Next.js 16 treats that word as a project directory. The script now runs ESLint with the existing `next/core-web-vitals` config. Fourteen errors and two warnings remain in files outside this pilot. They were classified and left unchanged.

## Privy

`diagnosePrivyConfig` reports `MISSING`, `PLACEHOLDER`, or `PRESENT_UNVERIFIED`. A server secret is `ABSENT` or `PRESENT_REDACTED`. The function does not return the app id or the secret. `sessionValidated` stays false. Allowed origins and callback URLs are `MISSING` until the CTO sets them in the development dashboard. C-BIND/1 was not edited. `ActorRef` is still not a wallet.

The CTO provides: a development app id that is not the production app, the local origin, the preprod origin, and the callback URLs for both. This repository must not receive the app secret.

## PostgreSQL

Migration order is the sorted directory names under `prisma/migrations`. `20261029190000_pilot_checkout_order` is last. `down.sql` drops only `PilotCheckoutOrder`. The up migration does not insert into `EconomicRevenue`. `sharedApplyPermitted` is false.

Before any future preprod apply: confirm the URL is a new database, take a backup, apply the existing migration list in order, check the funding and accounting checks, and prove a duplicate idempotency key does not create a second order. Rollback of this table is `down.sql`. The concurrency proof already ran on ephemeral PostgreSQL 16. Supabase shared was not contacted. A URL containing `supabase` is classified `SHARED_SUPABASE_BLOCKED`.

## USDC and RPC

A second read-only call to `https://sepolia.base.org` at 2026-10-29T22:49:20Z, block 51961454, still shows chain 84532, proxy `0x036CbD53842c5426634e7929541eC2318f3dCF7e`, decimals 6, implementation `0xd74cc5d436923b8ba2c179b4bca2841d8a52c5b5`, and implementation SHA-256 `9e410c49b2c8f98e4924d5cab8f07e734625c650c940a7ed600b376f010eba77`. That is one source. `compareUsdcToPin` therefore returns `SINGLE_SOURCE_MATCHES_PIN` and `quorum: false`. A changed implementation hash with two sources returns `IMPLEMENTATION_BYTECODE_CHANGED`.

`decideQuorum` refuses one operator. Disagreeing receipts return `RECEIPT_DISAGREEMENT`. Agreeing headers without a parent-hash walk on both sides do not confirm finality. `fundingVerified` stays false.

## Signer and treasury

Roles stay separate: deployer, order signer, treasury, artist wallet, fan wallet. The module accepts a public address as `ADDRESS_PRESENT_UNVERIFIED`. A 32-byte hex key or a 12-word phrase returns a rejection and the value is not stored. No key was generated. The signer inside `MOCAtomicPurchase` is immutable, so a later compromise requires a new deployment. Custody options for a later approval are a KMS or an HSM that signs the digest and does not export the key to the browser or to PostgreSQL. No vendor was connected.

## Checkout and policy

`prepareBlockedCheckoutHandoff` can build an EIP-712 digest only after a contract address exists. Without that address the digest is null. The result is unsigned, not broadcast, allowance `NOT_REQUESTED`, access withheld, and second settlement false. Test USDC is not money. Productive accounting stays disabled. A browser mark does not grant a master.

## Checks in this cycle

`tsc --noEmit` exited 0. `npm test` passed 79 files and 482 tests, including the ephemeral PostgreSQL order test. `forge test --offline` passed 77 tests. `docs-validate` passed 186 documents. `npm run lint` now runs ESLint and exits 1 on the same 14 pre-existing errors and 2 warnings. None of those findings are in the files added for this preparation.
