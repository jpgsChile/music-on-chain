# MASP-ADR-001 — Hybrid artist registry

| Field | Value |
|-------|-------|
| **Purpose** | Record the accepted hybrid artist registry: PostgreSQL plus a signed export, and no new registry contract. |
| **Dependencies** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [C-BIND/1](../../C-BIND.md) · [MASP/6 governance package](../../MOC-MASP-P6-GOVERNANCE.md) |
| **Status** | Active |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP-ADR-007](./MASP-ADR-007-registry-authority-boundary.md) · [C-BIND/1](../../C-BIND.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |

<!-- doc-id: backend-architecture/adr/MASP-ADR-001-hybrid-artist-registry.md -->

**Decision status:** ACCEPTED — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md), 2026-10-13. The metadata status is Active because the documentation catalog has no separate ACCEPTED value. This acceptance does not authorize deployment or a new contract.

## Context

PostgreSQL already stores Actor, works, releases, participations, rights claims, and economic rows. Stellar/Soroban already carries Fan Economy evidence through a certified contract. That contract is not an artist registry, a copyright system, or a USDC payment rail. C-BIND/1 1.0.0 (CDR-008) already binds one vigente AuthSubject to an ActorRef.

## Decision

The operational registry stays in PostgreSQL. Verifiable sovereignty for the MVP is a signed export, not a new contract. A later commitment contract may publish hashes and version identifiers only, with no personal data and no legal authority. `FanEconomyTrust` is not reused as that registry.

## Alternatives

| Option | Why not chosen in this proposal |
|--------|----------------------------------|
| New Soroban registry now | Larger than the evidence already provided by the export. It would mix Fan Economy with artist identity. |
| No off-chain store | Cannot hold consent, disputes, or private evidence. |
| Wallet-keyed registry | Conflicts with ActorRef and C-BIND/1. |

## Consequences

Studio reads and writes stay on PostgreSQL. Chain evidence remains a reference marked unverified offline. A future commitment contract needs its own ADR and must not modify the certified Fan Economy contract.

## Risks

A reader may treat the database, or a future hash, as legal title. The export and the studio copy already say acceptance is consent, not copyright. That warning has to stay.

## C-BIND compatibility

Compatible. The registry does not add a second vigente AuthSubject, does not reactivate a revoked subject, and does not treat a wallet as identity.

## Resolution

[MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) accepts the PostgreSQL registry and the signed export. A new artist-registry contract is not authorized. Preproduction launch, shared migrations, and deployment stay outside this acceptance.
