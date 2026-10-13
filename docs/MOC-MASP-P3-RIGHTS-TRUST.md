# MASP/3 rights persistence and trust

| Field | Value |
|-------|-------|
| **Purpose** | Record the local persistence of versioned rights and disputes, and the external trust rules for export signatures. |
| **Dependencies** | [Documentation Hub](./README.md) · [MASP/2 local sovereignty](./MOC-MASP-P2-LOCAL-SOVEREIGNTY.md) · [C-BIND/1 consumption](./C-BIND.md) · [Economic & Rights Foundation](./MOC-ECONOMIC-RIGHTS-FOUNDATION.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](./README.md) · [MASP/2](./MOC-MASP-P2-LOCAL-SOVEREIGNTY.md) · [MASP/4 Artist Studio](./MOC-MASP-P4-STUDIO.md) · [C-BIND/1](./C-BIND.md) · [ADR index](./backend-architecture/adr/README.md) |

<!-- doc-id: MOC-MASP-P3-RIGHTS-TRUST.md -->

## Decisions

This note does not itself accept the ADRs. Their decision status is [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md).

`DomainRight` stays a separate pointer. It has no version, no consent, and its store overwrites the row. A `RightsClaim` is an attributable assertion. `legalTitle` is constrained to false. A dispute's `settlementEffect` is constrained to `NONE`.

## Trust

The verifier holds key commitments outside the package. `validFrom` is inclusive. `revokedAt` and `validUntil` are exclusive.

A signature that verifies is `VALID_SIGNATURE` even after revocation. Trust at the signature time and trust at the verification time are separate. A later revocation does not rewrite the earlier verdict into `INVALID_SIGNATURE`. A key that is not in the external commitments is `UNKNOWN_TRUST`. No production key is generated here.

## Concurrency

Consent races are proven on PostgreSQL with two backend connections. PGlite is not that evidence. Prisma's interactive transaction, without an explicit isolation level, uses `read committed`.
