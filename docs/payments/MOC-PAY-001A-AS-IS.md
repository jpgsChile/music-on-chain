# MOC-PAY-001A — Payment flow AS-IS

| Field | Value |
|-------|-------|
| **Purpose** | Forensic record of the purchase, economic, and participation paths that exist at baseline `ba53bf7`. Defines what a later minimal verifiable payment may rely on. |
| **Dependencies** | [Economic and rights foundation](../MOC-ECONOMIC-RIGHTS-FOUNDATION.md) · [On-chain execution boundary](../MOC-ONCHAIN-EXECUTION-SETTLEMENT-BOUNDARY.md) · [C-BIND/1](../C-BIND.md) · [Gap analysis](./MOC-PAY-001A-GAP-ANALYSIS.md) · [Dependency map](./MOC-PAY-001A-DEPENDENCY-MAP.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Gap analysis](./MOC-PAY-001A-GAP-ANALYSIS.md) · [Dependency map](./MOC-PAY-001A-DEPENDENCY-MAP.md) · [Fee policy in code](../../lib/domain/economics/policy.ts) · [Base settlement contract](../MOC-BASE-ONCHAIN-SETTLEMENT-CONTRACT.md) · [Stellar certification](../MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) |

<!-- doc-id: payments/MOC-PAY-001A-AS-IS.md -->

Read-only audit. No purchase was executed, no contract was deployed, and no migration was applied.

Approved target shape, not implemented as one path: Purchase Intent → Payment Verification → Economic Ledger → Settlement → Reconciliation.

## Baseline

| Check | Result |
|-------|--------|
| HEAD | `ba53bf7d02b5f04f2cca3c58fe00bd4ca7b7f738` |
| Local `main` | Same commit as HEAD |
| Active branch | `integrate/moc-int-001` (same commit; not switched during this audit) |
| `origin/main` | `5212c35e17c3d527c9b448baeb1a86a246efa534` — not updated |
| Integrated commits | 12 commits, `911590d` through `ba53bf7`. Parent of `911590d` is the checkpoint `5212c35` |
| `prisma/dev.db` | Ignored by `.gitignore` line `/prisma/dev.db`. Not in `git ls-files` |
| Working tree before this audit | Untracked only: `.agents/`, `skills-lock.json`, `docs/MOC-FINAL-END-TO-END-WEB3-TRUST-NATIVE-ARCHITECTURE-VALIDATION.md`. The integration matrix already excludes those paths |

The twelve commits, oldest first:

1. `911590d` `feat(economics): record unverified funding and exact share basis points`
2. `07375fa` `feat(economics): show catalog quotes as simulated sales`
3. `0922154` `feat(fan-economy): add a durable publication outbox for evidence`
4. `cd2a499` `feat(participation): snapshot consent and classify a lost race as already bound`
5. `a778b4a` `feat(sovereignty): persist versioned rights claims without legal title`
6. `eeee3a0` `feat(sovereignty): verify exports with an external trust anchor`
7. `1cadcab` `feat(studio): add declaration, consent, and export to Artist Studio`
8. `ad63205` `test(identity): reject studio consent after the binding is revoked`
9. `722408d` `docs(governance): record the accepted MASP decisions and the identity audit`
10. `5cea06d` `docs(integration): add the incremental consolidation plan`
11. `0262124` `chore(security): stop tracking legacy SQLite database`
12. `ba53bf7` `build(soroban): prepare native harness before trust-flow tests`

## Three rails, not one purchase

A wallet operation on the catalog is not a recorded purchase. The code keeps three rails apart.

| Rail | What it does | Persists a verified payment? |
|------|----------------|------------------------------|
| Catalog checkout | Browser sends native value on Base to an artist address and then writes client storage | No |
| Economic kernel | Authenticated owner records gross as `declared`. Settlement runs only through an adapter, and a real Base confirmation refuses revenue that is not `verified` | No production writer sets `verified` |
| Fan Economy redemption | Consumes reward units and records revenue at 0 bps. Soroban publishes evidence | No. Evidence is not a payment |

There is no `Purchase` or `Withdrawal` model in `prisma/schema.prisma`. `packages/application/src/marketplace/use-cases/ConfirmPurchaseUseCase.ts` throws `ConfirmPurchaseUseCase not implemented`.

## Catalog sequence (AS-IS)

```mermaid
sequenceDiagram
  actor Fan
  participant Page as Artist page or mock catalog
  participant Modal as PurchaseModal
  participant Quote as calculatePurchaseBreakdown
  participant Pay as useNativePayment.payWithNative
  participant Wallet as Privy wallet
  participant Chain as Base via eth_sendTransaction
  participant Store as localStorage or module memory

  Fan->>Page: Buy
  Page->>Modal: open with track price and artist address
  Modal->>Quote: policy v2 quote, funding simulated
  Note over Quote: Display only. Transfer does not use the quote units
  Fan->>Modal: Confirm
  Modal->>Pay: to = artist wallet, amount = trackPrice
  Pay->>Wallet: wallets[0], parseEther, value transfer
  Wallet->>Chain: eth_sendTransaction, chainId = appChain.id
  Chain-->>Pay: transaction hash, not a mined receipt
  Pay-->>Modal: hash
  Modal->>Page: onSuccess(hash)
  Page->>Store: ownership or mock sale
  Note over Store: No server revenue, no entitlement, no content ACL
```

### Surfaces that call `payWithNative`

| Surface | Entry | After the hash |
|---------|--------|----------------|
| Public artist page | `app/artist/[slug]/page.tsx` → `TrackList` → `TrackPlayer` → `PurchaseModal` | `useTrackOwnership.addOwnership` in `localStorage` key `music_on_chain_ownership`. Chain label hardcoded `base-sepolia` |
| Mock catalog | `app/artists/[id]/page.tsx` → `ArtistCatalog` → `TrackCard` → `PurchaseModal` | `addMockSale` in process memory (`lib/mockSales.ts`) and `useOwnership` key `moc-owned-tracks` |
| Crowdfunding | `ContributeModal` | `addContribution` in client storage. Amount is chosen by the fan |
| Tickets | `TicketPurchaseModal` | `addTicketOwnership` in client storage. `lib/contracts/ticketNft.ts` can return a stub hash in other paths |

`PurchaseModal.handleConfirm` (`components/PurchaseModal.tsx`) sends `breakdown.trackPrice` and comments that the transfer does not withhold the protocol fee and does not settle an entitlement.

## Answers

### 1. Who starts the purchase

The fan, in the browser, after a connected Privy wallet.

- `TrackPlayer` requires `useWallets().wallets[0]`. It does not call `requireActorSession`.
- `TrackCard.handleBuyClick` calls `useAuth().login()` when the Privy client is not authenticated, then opens the modal.
- Artist Studio does not start this transfer. Studio records a declared gross from `components/economics/EconomicLedger.tsx` `simulate()`, which POSTs `/api/economics/revenue`.

### 2. Who sets the price

Static data, not the kernel and not the buyer.

- Public catalog: `data/artists.ts`. Cleaver tracks are `price: 1` and `price: 2`, `currency: "USDC"`.
- Mock catalog: `data/mock.ts` prices such as `15.99`, labeled USDC in comments.
- Tickets and crowdfunding: event or campaign fields, or the amount typed in `ContributeModal`.
- Studio declaration: the client sends `grossUnits: "1000000"` (1.000000 of a 6-decimal asset) from `EconomicLedger.simulate`. The server does not read a catalog price.

`MusicRelease.priceUsdc` is a `Float` with default `0`. The catalog checkout does not read it.

### 3. Who sets the currency

The UI label says USDC. The transfer does not send USDC.

- `data/artists.ts` types `currency: "USDC"`.
- `lib/i18n.ts` purchase copy and `formatUSDC` present the figure as USDC with two decimal places.
- `useNativePayment` (`lib/blockchain/useUsdcPayment.ts`) comments `Demo transfer on Base; product copy labels settlement as USDC` and calls `parseEther`, which is 18-decimal native value.
- Kernel money is `{ units, scale, asset }` and defaults asset `"USDC"` and scale `6` on `POST /api/economics/revenue`. That asset string is not a token transfer.
- Base settlement, when configured, uses a 6-decimal token and rejects other scales in `requireBaseSettlementEnv` (`tokenDecimals !== 6`).

### 4. Which network executes the payment

Catalog: `appChain` in `lib/wagmi.ts`. Base Sepolia unless `NEXT_PUBLIC_BASE_CHAIN=mainnet`, in which case the same `eth_sendTransaction` targets Base mainnet. Transports are `http()` with no explicit RPC URL in that file.

Settlement adapter: only Base Sepolia. `lib/domain/economics/execution/base/sepoliaGuard.ts` sets `BASE_SEPOLIA_CHAIN_ID = 84532` and `assertNotMainnetChainId` throws `MAINNET_FORBIDDEN`. This adapter is not on the catalog path.

Stellar is not a payment network. `assertStellarPaymentsDisabled` in `lib/domain/economics/assetIdentity.ts` throws `STELLAR_PAYMENTS_NOT_ENABLED`.

### 5. Which address receives the funds

Catalog, tickets, and contributions: the artist string passed as `to`.

- Public page: `artist.wallet` from `data/artists.ts`, overridable for slug `cleaver` by `NEXT_PUBLIC_CLEAVER_WALLET` in `app/artist/[slug]/page.tsx`. `buildTrackForPurchase` copies that string into `artist.walletAddress` and into the only split.
- Mock catalog: `artist.walletAddress` from `data/mock.ts`.
- Empty `to` throws before the RPC call.

The protocol treasury address is not the recipient. Settlement, on the other rail, pays `destinationCapability` loaded from `ActorWallet` by `settlementDestinationForActor` (`lib/domain/economics/execution/sessionSettlement.ts`). The client cannot supply that address. The on-chain `MOCSettlement.settle` pulls the token from the executor, not from the fan.

### 6. Does MOC receive its commission

On the catalog transfer: no. The full quoted major-unit price is the `value`. The fee line in the modal is a quote.

On a kernel recording: yes, as an entitlement, not as cash received. `recordRevenue` in `lib/domain/economics/engine.ts` requires `protocolBeneficiary` when protocol units are positive, rejects a wallet-shaped beneficiary, and appends an entitlement with `source.kind === "protocol"`. `POST /api/economics/revenue` resolves that beneficiary with `requireExistingTreasuryActor` (`MOC_TREASURY_ACTOR_REF` must already exist). The creative shares must not include that actor (`PROTOCOL_BENEFICIARY_NOT_COLLABORATOR`).

That entitlement stays `accrued`. A non-mock confirmation refuses to settle it unless `revenue.funding === "verified"` (`DECLARED_REVENUE_NOT_SETTLEABLE` in `applyExecutionReceipt`). The revenue route always writes `funding: "declared"`. No application route writes `"verified"`.

### 7. Collaborator participations

They exist on the kernel and on the mock quote. They are not paid by the catalog transfer.

- `Participation.revenueSharePercent` is a `Float`. Identity is `actorRef`, not a wallet (`prisma/schema.prisma`).
- `distributionRuleFromParticipations` (`lib/domain/economics/fromParticipation.ts`) converts percent with `percentToBps`, requires every row bound to `moc:actor:…`, and requires the sum `10000`.
- `POST /api/economics/revenue` uses that rule when `releaseId` is present. Otherwise it uses posted shares or a solo `10000` bps rule for the session actor.
- Fan Economy redemption uses the same participation rule inside the redemption transaction (`lib/fan-economy/service.ts`).
- Catalog public page forces one split at 100 percent to the artist wallet (`buildTrackForPurchase`). The displayed split amounts are not transferred.
- Mock tracks carry wallet splits. `calculatePurchaseBreakdown` allocates the net pool across them for display. `payWithNative` still sends one payment to `track.artist.walletAddress`.

Shares are basis points of the net pool after the protocol fee, and they sum to `10000` of that pool. MOC is not one of those shares.

### 8. What evidence persists

| Event | Evidence |
|-------|----------|
| Catalog pay | Hash returned by the wallet provider. Not stored on the server. `TrackPlayer` stores buyer, artist slug, track id, hash, `chain: "base-sepolia"`, and `purchasedAt` in `localStorage`. No receipt, log index, or chain id from the node |
| Mock catalog sale | `lib/mockSales.ts` array, gone when the process reloads. Owned ids in `localStorage` key `moc-owned-tracks` |
| Kernel revenue | `EconomicRevenue` plus `EconomicEntitlement`. Unique `(originKind, originId)`. `fundingStatus` `declared`, `simulated`, `verified`, or null. Null is not verified |
| Settlement | `SettlementIntent`, `ExecutionRequestRecord`, `SettlementReceiptRecord`, then `EconomicSettlement` and `EconomicPayment` only after a non-simulated `CONFIRMED` receipt whose evidence matches |
| Base contract | `executed[intentRef]` and `SettlementExecuted` in `contracts/src/MOCSettlement.sol`. The contract does not decide who is owed |
| Fan Economy | `Redemption.revenueId` unique. `EconomicChainEvidence` and `SorobanPublicationIntent` are evidence of an already committed redemption, not a payment |
| Content | No server entitlement. Audio URL is in the page. `GatedAudioPlayer` pauses after `PREVIEW_SECONDS` unless `isOwned` |

`RevenueFunding` in `lib/domain/economics/types.ts`: `declared` is an owner statement; `simulated` is a demo quote; `verified` is reserved for server code that holds payment evidence. The catalog quote sets `funding: "simulated"` in memory only (`lib/purchase.ts`).

### 9. If the payment fails

`payWithNative` throws if there is no wallet, no recipient, a non-finite amount, or `getAddress` rejects the recipient. A wallet rejection or RPC error hits `catch` in the modal and shows `t.purchase.paymentError`. `isProcessing` returns to false. Nothing is written.

The call does not wait for a receipt. A hash means the wallet accepted `eth_sendTransaction`. A later revert, drop, or replacement is still treated as success by `setIsSuccess(true)`.

Crowdfunding and tickets use the same pattern.

### 10. If the chain accepts and the application fails

Catalog: funds can leave and the local record can still be missing.

- `TrackCard.handlePurchaseSuccess` returns immediately when `user?.wallet?.address` is absent. The modal already treated the hash as success.
- `TrackPlayer` returns before `addOwnership` when `walletAddress` is empty.
- `localStorage` failure is uncaught after the transfer.
- There is no server compensation, no purchase id, and no retry key.

Kernel settlement is a different path. `createBaseSettlementAdapter.waitAndConfirm` (`lib/domain/economics/execution/base/adapter.ts`) waits for a receipt. Timeout becomes `UNKNOWN`, not `FAILED`. A later `execute` or `reconcile` can read `executed(intentRef)`. A crash after the chain and before `putReceipt` is recoverable on that rail only. The catalog rail has no equivalent.

Mock adapter `CONFIRMED` is not a settlement. `isSimulatedMockReceipt` returns before `settleEntitlementOnce`, so the entitlement stays accrued.

## Economic amounts that do exist

Policy constants in `lib/domain/economics/policy.ts`:

| Policy | Id | Protocol bps | Convenience bps | Use |
|--------|----|--------------|-----------------|-----|
| v1 | `moc-product-fee-v1` | 500 | 0 | Historical sales. Replay keeps the bps stored on the row |
| v2 | `moc-product-fee-v2` | 1000 | 0 | `currentSalesFeePolicy()` for new sales quotes and `POST /api/economics/revenue` |
| Redemption | `moc-redemption-fee-v1` | 0 | 0 | `lib/fan-economy/service.ts` and `lib/fan-economy/trust/flow.ts` |

`assessFees` takes protocol units as `gross * protocolFeeBps / 10000`, integer division. Those units leave the creator pool (`borneBy: "creator-pool"`). Convenience, currently zero, is `borneBy: "buyer"` and is added to `buyerPays`; it is not subtracted from `netDistributable`. When convenience units are zero, protocol entitlements plus creative entitlements must equal gross (`GROSS_NOT_CONSERVED`).

The monetary base of the commission is gross. The 90 percent figure is the creator pool before any later classified cost. The policy comment states it is not a guaranteed net. This audit does not add another fee.

`priceToMinorUnits` rejects a price that is not exact at scale 6. The catalog transfer never calls it. `parseEther(amount.toString())` interprets the same major number as native ether.

Redemption gross is the reward amount (`asset` and `scale` from `RewardEntitlement`). The policy comment says those units are not USDC and are not cash. The redemption call does not set `funding`, so `fundingStatus` is null. Null is not `verified`.

Sepolia proof helper `runDomainSettlementOnSepolia` writes `funding: "verified"` into an in-memory store with protocol bps forced to 0. That is a harness, not the product fee and not the catalog.

## Identity and authority

| Action | Authority in code |
|--------|-------------------|
| Catalog transfer | First Privy wallet (`wallets[0]`). No Actor, no C-BIND check |
| Record revenue | `requireActorSession` plus `resolveOwnedMusicalContext`. Cookie `moc_actor_session` or bearer token. Binding re-read in `resolveVerifiedActorSession` (`lib/auth/actorSession.ts`). `funding` is hardcoded `"declared"`; the body cannot set it |
| Open or execute settlement | Same session. `intent.actorRef` must equal the session. Destination comes from `ActorWallet`, not from the body |
| Confirm settlement | The adapter. The route comment says the client cannot declare `SETTLED` (`app/api/economics/settlements/route.ts`) |
| Redeem a reward | Fan must own the `RewardEntitlement`. Same payload and id replays; a different payload conflicts |

`Actor.actorRef` is the domain identity. `ActorWallet.address` is a capability. `IdentityBinding` is unique on `(issuer, subject)`. `ArtistProfile.wallet` is documented as a capability, not the actor id.

A buyer cannot POST their own payment as `verified`. An owner can POST a declared gross with no payment evidence. A buyer can also write `localStorage` and treat that as ownership. Those are different acts. Only the first matches the rule that a user must not self-verify a payment. The other two are unilateral and unverified.

`recordRevenueOnce` returns the existing row for the same `revenueId` without comparing the new payload. Settlement intent is unique per entitlement. The contract key `executed[intentRef]` blocks a second `settle` for that intent. The catalog has no idempotency key.

## Blockchain and providers

| Integration | Classification |
|-------------|----------------|
| Catalog `eth_sendTransaction` native value | Functional client code. Not USDC. No receipt check |
| `useUsdcPayment` | Alias of `useNativePayment`. The name is not the asset |
| `MOCSettlement` V1 + Base adapter | Functional for executor-funded USDC `transferFrom` on Base Sepolia when `MOC_SETTLEMENT_ADAPTER=base` and env is complete. Default unset mode throws `SETTLEMENT_ADAPTER_UNCONFIGURED`. Mock is allowed only in tests or `MOC_ECONOMIC_DEMO=1` |
| Mock settlement adapter | In-process. `simulated: true`. Does not move funds and does not settle the entitlement |
| `ConfirmPurchaseUseCase` | Skeleton |
| `lib/contracts/songNft.ts` | Stub hash comment, not a catalog purchase |
| Crowdfunding Solidity notes in `docs/crowdfunding-contract-base.md` | Documented contract behavior. The live contribute button uses `payWithNative`, not that contract |
| Stellar / Soroban | Evidence outbox and certification path. `EconomicChainEvidence` comments: not revenue and not settlement |
| RPC | Settlement reads `BASE_SEPOLIA_RPC_URL` or `MOC_SETTLEMENT_RPC_URL`. Catalog wagmi transport has no pinned URL in `lib/wagmi.ts` |
| Explorer | Not used to confirm catalog payments |
| Circle | `docs/backend-architecture/adr/ADR-007-circle-payments.md` is an ADR. No Circle client is on the catalog path |

`waitForTransactionReceipt` in the Base adapter uses one receipt. There is no confirmation-depth or reorg watcher in that function.

Gas on the catalog path is native gas paid by the fan, separate from the `value`, and it is not recorded. Gas on settlement is paid by the executor (`gas: 500_000n` in `lib/domain/economics/execution/base/viemPort.ts`). The economic amount is token units, not gas.

## Content delivery

`GatedAudioPlayer` sets `<audio src={src}>` to the full `audioUrl` (public files such as `/assets/cleaver/mirrors.wav`). The preview limit is a client timer. `TrackCard.handleMockDownload` builds a text blob that says `Mock download`. Ownership flags are local and editable.

No route checks a verified payment before serving the file.
