# MOC-PAY-001A — Dependency map

| Field | Value |
|-------|-------|
| **Purpose** | Show what a minimal verifiable payment depends on in this repository, and which existing rails must stay independent. |
| **Dependencies** | [AS-IS](./MOC-PAY-001A-AS-IS.md) · [Gap analysis](./MOC-PAY-001A-GAP-ANALYSIS.md) · [C-BIND/1](../C-BIND.md) · [Execution boundary](../MOC-ONCHAIN-EXECUTION-SETTLEMENT-BOUNDARY.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [AS-IS](./MOC-PAY-001A-AS-IS.md) · [Gap analysis](./MOC-PAY-001A-GAP-ANALYSIS.md) · [Integration graph](../integration/MOC-INT-001-DEPENDENCY-GRAPH.md) · [Stellar certification](../MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) |

<!-- doc-id: payments/MOC-PAY-001A-DEPENDENCY-MAP.md -->

This map is an audit output. It does not authorize a deploy, a migration, or a transaction.

## Target sequence

```mermaid
flowchart LR
  intent[Purchase intent]
  verify[Payment verification]
  ledger[Economic ledger]
  settle[Settlement]
  recon[Reconciliation]

  intent --> verify --> ledger --> settle --> recon
```

Today the arrows are broken between the catalog wallet call and the ledger. Settlement and a partial reconciliation exist only on the executor rail, and only for revenue that is already `verified`. Nothing in the product API produces that status.

## What the minimum may call

| Need | Existing module | Must stay true |
|------|-----------------|----------------|
| Buyer and seller identity | `Actor`, `IdentityBinding`, `ActorSession`, `requireActorSession` | ActorRef is not a wallet. Session re-reads the binding |
| Seller wallet as a capability | `ActorWallet`, `getWalletAddressForActor` | Used as a destination, not as the beneficiary id |
| Protocol beneficiary | `requireExistingTreasuryActor`, env `MOC_TREASURY_ACTOR_REF` | Must already exist. Not created by the fee function. Not a `0x` address |
| Fee math | `currentSalesFeePolicy`, `assessFees`, `recordRevenue` | New sales: 1000 bps of gross. Do not overwrite v1 rows at 500 bps |
| Share math | `percentToBps`, `distributionRuleFromRelease`, `allocateByBps` | Shares sum to 10000 of the net pool. Treasury is a separate entitlement |
| Idempotent revenue | `recordRevenueOnce`, unique `(originKind, originId)` | Same id returns the first row. A verifier must not treat a payload mismatch as a new sale |
| Verified gate | `RevenueFunding`, `DECLARED_REVENUE_NOT_SETTLEABLE` | Only server evidence may set `verified`. `declared`, `simulated`, and null stay unsettleable on Base |
| Payout | `openSettlementIntent`, `executeSettlementIntent`, `prepareSessionSettlement` | Client cannot choose the destination or the `SETTLED` bit |
| Base USDC execution | `createBaseSettlementAdapter`, `MOCSettlement.settle` | Base Sepolia, 6 decimals, executor-funded `transferFrom`, `executed[intentRef]` |
| Receipt match | `settlementEvidenceMismatch`, `assertUsdcIdentity` | Symbol `USDC` without an issuer is not evidence |
| Redemption isolation | `MOC_REDEMPTION_FEE_POLICY_V1` at 0 bps | A fan-support redemption is not a catalog sale and is not charged 1000 bps again |

## What it must not depend on

| Module | Why it stays out of the purchase minimum |
|--------|------------------------------------------|
| Soroban outbox, `EconomicChainEvidence`, `assertStellarPaymentsDisabled` | Evidence for Fan Economy. Stellar payments are disabled. Not a migration of MOC checkout |
| `useNativePayment` / `parseEther` | Wrong asset and wrong scale for the USDC quote. Replacing this call is the point of the minimum, not a dependency to keep |
| `localStorage` ownership keys `music_on_chain_ownership` and `moc-owned-tracks` | Client grants. Not evidence |
| `lib/mockSales.ts` | Process memory |
| Mock settlement adapter | Allowed for tests and `MOC_ECONOMIC_DEMO=1`. A mock receipt must not verify a purchase |
| `ConfirmPurchaseUseCase` | Unimplemented skeleton |
| `runDomainSettlementOnSepolia` | In-memory proof with protocol bps forced to 0 |
| Circle ADR, crowdfunding Solidity notes, song NFT stub | Not on the live checkout path |
| `prisma/dev.db` | Ignored SQLite file. Production mapping is PostgreSQL |

## Catalog versus Artist Studio

Artist Studio already sits on the kernel and, when configured, on Base settlement:

- `components/economics/EconomicLedger.tsx` posts declared revenue and posts settlement for an entitlement id.
- `settlementAdapterMode` is `base` only when `MOC_SETTLEMENT_ADAPTER=base`. That path uses Base Sepolia USDC and the executor key. It refuses mainnet.
- The fan pages `app/artist/[slug]` and `app/artists/[id]` do not call those routes. They call `payWithNative` on `appChain`, which can be Base mainnet.

A minimal verifiable purchase should attach the fan payment to the kernel the studio already uses. It should not retarget studio settlement to Stellar, and it should not treat the studio's declared simulation as the fan payment.

## Identity dependency

```mermaid
flowchart TD
  privy[Privy session]
  bind[IdentityBinding C-BIND/1]
  actor[ActorRef]
  wallet[ActorWallet]
  intent[Purchase intent]
  treasury[Treasury ActorRef]

  privy --> bind --> actor
  actor --> wallet
  actor --> intent
  treasury --> intent
  wallet --> intent
```

The fan must be an Actor before a purchase intent is authoritative. A connected wallet alone is the current catalog authority, and it is not sufficient for a verified sale. The treasury actor is configuration plus an existing row, not a share inside `Participation`.

## Data the intent has to cite

These fields already exist and should be referenced, not redefined:

- Work and release: `MusicalWork`, `MusicRelease` (`priceUsdc` is still a float; the intent should store integer units at scale 6 rather than reuse the float as the charge).
- Track recording: `MusicTrack`. The public catalog ids (`cleaver-track-1`, mock `track` ids) are not these rows.
- Participation: `Participation.actorRef`, `revenueSharePercent`, invite consent hash. Unbound rows already fail distribution.
- Money: `grossUnits`, `scale`, `asset`, `policyId`, `policyVersion`, `protocolFeeBps` on `EconomicRevenue`.
- Funding: `fundingStatus`.

No purchase-intent table exists. Adding one later is a schema change. This audit does not add it.

## Observation dependency

A bare native transfer cannot be reconciled, because it carries no intent id and uses 18-decimal ether while the ledger scale for USDC is 6.

The settlement contract is the wrong observation point for the fan payment: `settle` pulls tokens from the executor after an entitlement exists. The fan payment has to be observed before `recordRevenue`, otherwise the ledger is still a declaration.

Until that observation exists, `funding` remains `declared` or absent, and `applyExecutionReceipt` will not complete a Base settlement.

## Reconciliation dependency

| Input | Compared with | Existing code |
|-------|----------------|---------------|
| Intent units, asset, scale, chain, recipient | Receipt value, token contract, chain id, `to` or event beneficiary | Pattern in `eventMismatch` and `settlementEvidenceMismatch` for settlement, not for catalog |
| Revenue `originId` | Intent id | Unique origin can be the idempotency key if the verifier chooses it |
| Entitlement sum plus protocol | Gross, when convenience is 0 | `GROSS_NOT_CONSERVED` |
| `executed[intentRef]` | Settlement receipt | Base adapter `readExisting` |
| Soroban tx | Redemption id | Outbox. Disjoint from the sale |

Catalog hashes in the browser are not an input to this comparison.

## Operational boundaries

- Do not deploy `MOCSettlement` as part of closing this gap. The contract is already in the tree. A purchase verifier does not need a new deployment to be specified.
- Do not send a transaction to prove the gap. The fork is the missing server observation, visible by reading `PurchaseModal` and `POST /api/economics/revenue`.
- `origin/main` is still `5212c35`. Any implementation belongs on a later change, not on a push of this audit.
