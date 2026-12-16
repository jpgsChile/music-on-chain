# Stellar Fan Flow integration

| Field | Value |
|-------|-------|
| **Purpose** | Record what of the Instawards Stellar fan flow is now in Music On Chain, what the automated tests cover, and what still needs a live Privy session or a Testnet send. |
| **Dependencies** | [C-BIND/1](../C-BIND.md) · [Stellar trust-native certification](../MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) · [Sprint index](./README.md) |
| **Status** | Active |
| **Owner** | Engineering |
| **Last Updated** | 2026-12-13 |
| **Related Documents** | [Hub](../README.md) · [Persistent ledger](../MOC-PERSISTENT-ECONOMIC-LEDGER-VERIFIED-ACTOR-SESSION.md) · [Privy session](../MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) |

<!-- doc-id: sprints/stellar-fan-flow.md -->

## Matrix

| Slice | In MOC | Proven by automated tests | Still open |
|-------|--------|---------------------------|------------|
| User-owned Stellar account | Session actor, SEP-53 proof, no demo database | Valid and rejected signatures, expiry, wrong chain, cross-actor, restart | A human Privy `createWallet` / `signRawHash` session |
| Provider association | Separate from cryptographic ownership. The server can query the authenticated Privy subject when `MOC_STELLAR_PRIVY_DIRECTORY=true` | Directory filters verified session subject and Privy embedded Stellar accounts. Metadata does not mark ownership verified | Live Privy session against the isolated development app |
| Account and trustline | Separate read facets. Horizon must identify the Stellar Testnet, and a configured issuer identifies the USDC trustline | Missing configuration, wrong network and issuer-specific trustline | Check the reading with the live fan wallet |
| Campaign, participation, evidence, reward | Existing fan-economy services | Week 1 campaign path and fan-economy slice | — |
| Payout reservation | Atomic `reservedUnits` on the same reward row as Apoyar música. The product rejects new reservations while submission is closed | Idempotency, concurrency with local support, cross-actor, restart. Direct Soroban writes are blocked when the reward has a pending reservation | Coordinate reservations with the Soroban write lifecycle before enabling public requests |
| Stellar submission and reconciliation | Persistent intent stays `NOT_SUBMITTED`. Historical Testnet evidence is a different lane | Submission command rejected. Reconciliation does not read chain evidence | An authorization to submit, then a Testnet execution |

Artist Studio, Base settlement, navigation, and the ES/EN selector stay as they are. No migration is applied to production from this change.
