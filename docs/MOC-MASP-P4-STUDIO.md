# MASP/4 Artist Studio sovereignty

| Field | Value |
|-------|-------|
| **Purpose** | Record the local Artist Studio integration of declarations, consent, agreements, disputes, and verifiable export. |
| **Dependencies** | [Documentation Hub](./README.md) · [MASP/3 rights and trust](./MOC-MASP-P3-RIGHTS-TRUST.md) · [MASP/2 local sovereignty](./MOC-MASP-P2-LOCAL-SOVEREIGNTY.md) · [C-BIND/1 consumption](./C-BIND.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](./README.md) · [MASP/3](./MOC-MASP-P3-RIGHTS-TRUST.md) · [MASP/2](./MOC-MASP-P2-LOCAL-SOVEREIGNTY.md) · [MASP/5 journey](./MOC-MASP-P5-JOURNEY.md) · [ADR index](./backend-architecture/adr/README.md) |

<!-- doc-id: MOC-MASP-P4-STUDIO.md -->

## Decisions

This note does not itself accept the ADRs. Their decision status is [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md).

The required party list of an agreement is the `RightsClaimParty` roster frozen when the declaration enters `PENDING_CONSENT`. The agreement version hash covers that roster and each claim version hash. `ACCEPTED` is written only by `closeAgreement`, after every party has consented to that exact hash. A later edit of the roster is rejected. This is not a second consent system and it does not require another table.

`ACCEPTED` means complete consent. It is not copyright and `legalTitle` stays false. A dispute records history and does not freeze an entitlement or a settlement.

The studio route uses the verified Actor session. A body actor or `onBehalfOf` cannot choose another Actor. Cookie `SameSite=lax` plus a rejected foreign `Origin` is the local CSRF control. The write limiter is 30 requests per actor per minute inside one process. A distributed production limiter is not selected.

Export reads persisted claims, agreements, consents, and disputes the requester is allowed to see. Amounts stay out unless explicitly requested. Account addresses are omitted. The signing key is generated in memory for that package. The included public key is not a trust anchor. No production key is created.

The current publish flow is unchanged.

## Local boundary

PostgreSQL for the multi-party proof is an ephemeral container started and stopped by the test helper. A failure to start or stop is reported. It is not a shared migration. Recovery R2 stays blocked. No settlement and no Soroban publication run from this surface.
