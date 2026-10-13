# MOC-GOV-MASP-001 — CTO decision on MASP/1 governance

| Field | Value |
|-------|-------|
| **Purpose** | Record the CTO authorization of 13 October 2026 that closes the MASP/1 governance review. Documentation and local verification only. |
| **Dependencies** | [Governance index](./README.md) · [ADR index](../backend-architecture/adr/README.md) · [MASP/6 package](../MOC-MASP-P6-GOVERNANCE.md) · [C-BIND/1 consumption](../C-BIND.md) · [Standards](../_system/STANDARDS.md) |
| **Status** | Active |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Governance index](./README.md) · [Hub](../README.md) · [ADR index](../backend-architecture/adr/README.md) · [MASP-ADR-001](../backend-architecture/adr/MASP-ADR-001-hybrid-artist-registry.md) · [MASP-ADR-002](../backend-architecture/adr/MASP-ADR-002-actor-recovery-governance.md) · [MASP-ADR-003](../backend-architecture/adr/MASP-ADR-003-rights-claim-vs-agreement.md) · [MASP-ADR-004](../backend-architecture/adr/MASP-ADR-004-revenue-participation-independence.md) · [MASP-ADR-005](../backend-architecture/adr/MASP-ADR-005-dispute-governance.md) · [MASP-ADR-006](../backend-architecture/adr/MASP-ADR-006-sovereignty-export-v1.md) · [MASP-ADR-007](../backend-architecture/adr/MASP-ADR-007-registry-authority-boundary.md) · [MASP/6](../MOC-MASP-P6-GOVERNANCE.md) · [Identity H1 session authority](../MOC-IDENTITY-H1-SESSION-AUTHORITY.md) · [C-BIND/1 consumption](../C-BIND.md) |

<!-- doc-id: governance/MOC-GOV-MASP-001-CTO-DECISION.md -->

## Record

| Field | Value |
|-------|-------|
| ID | MOC-GOV-MASP-001 |
| Date | 2026-10-13 |
| Authority | CTO of Music On Chain |
| Subject | Closure of MASP/1 governance |
| Authorization evidence | Express decision stated in the working session of 13 October 2026. This file is the documentary trace. It is not a cryptographic signature by the CTO. |
| Permitted environment | Local workspace or an isolated ephemeral database. |
| Materialization | Documentary. The seven ADR files and this record were updated. No application code was changed for this decision. |

## Operational exclusions

This authorization does not allow deployment, a commit, a push, shared-database migrations, production, preproduction, or release-candidate operations, Stellar or EVM transactions, changes to the certified Soroban contract, changes to C-BIND/1, activation of R2, settlement, production signing keys, reading secrets, functional code changes, activation of the session policy below, or fee changes.

## How decision labels are stored

[STANDARDS](../_system/STANDARDS.md) allows document **Status** values `Draft`, `Active`, `Deprecated`, and `Superseded by <link>` only. That catalog was not extended. `PARTIALLY_ACCEPTED` and `CONDITIONALLY_ACCEPTED` are recorded on each ADR as **Decision status**. The metadata **Status** is `Active` because the file is now the current record of the decision, including the limits written in the same file. `Active` does not mean every sentence of MASP-ADR-002 or MASP-ADR-006 was accepted.

## Resolutions

| ADR | Decision status | What was authorized |
|-----|-----------------|---------------------|
| [MASP-ADR-001](../backend-architecture/adr/MASP-ADR-001-hybrid-artist-registry.md) | ACCEPTED | Hybrid registry: PostgreSQL plus signed export. No new registry contract. |
| [MASP-ADR-002](../backend-architecture/adr/MASP-ADR-002-actor-recovery-governance.md) | PARTIALLY_ACCEPTED | Conceptual separation of R0–R4, and a ban on executing sensitive recovery without a further authorization. R2 stays `R2_BLOCKED_PENDING_CDR008_REVIEW`. Deadlines, quorums, and reassignment procedures are not approved. |
| [MASP-ADR-003](../backend-architecture/adr/MASP-ADR-003-rights-claim-vs-agreement.md) | ACCEPTED | A RightsClaim is not a RightsAgreement and is not legal title. |
| [MASP-ADR-004](../backend-architecture/adr/MASP-ADR-004-revenue-participation-independence.md) | ACCEPTED | Rights and economic participations stay independent. No retroactive rewrite. Protocol fee remains 90/10. Fan Economy redemption remains 0 bps. |
| [MASP-ADR-005](../backend-architecture/adr/MASP-ADR-005-dispute-governance.md) | ACCEPTED | Disputes stay auditable. MVP `settlementEffect` is `NONE`. No freeze and no confiscation. |
| [MASP-ADR-006](../backend-architecture/adr/MASP-ADR-006-sovereignty-export-v1.md) | CONDITIONALLY_ACCEPTED | Format `moc-sovereignty-export-v1`, the offline verifier, and an external public anchor are approved. Institutional production issuance stays blocked until custody, publication, rotation, revocation, and reliable time evidence are approved. |
| [MASP-ADR-007](../backend-architecture/adr/MASP-ADR-007-registry-authority-boundary.md) | ACCEPTED | The Actor is the authority. Operators must not impersonate the artist. Consent of every required party stands. |

## Session policy

Documented. Not implemented and not activated in this phase.

Consent and other sensitive operations require a recent reauthentication and a vigente C-BIND binding. A valid `moc_actor_session` cookie is not sufficient by itself. The time threshold for “recent” is not decided. This record does not choose a number of minutes or hours.

| Risk | What remains true until a later decision implements the policy |
|------|----------------------------------------------------------------|
| Revocation | A cookie can exist after a binding is revoked unless every sensitive request rechecks the vigente binding. |
| Expiration | The current cookie lifetime is not the missing reauthentication threshold. That threshold is still open. |
| Session compromise | A stolen cookie could be presented until it expires or is revoked. Recent reauthentication is the intended control and is not active. |
| Binding change | A session issued for one vigente subject must not survive a revoked or replaced binding. Reassignment itself stays unauthorized. |

## Block register

| Item | State |
|------|-------|
| R2 | BLOCKED. `R2_BLOCKED_PENDING_CDR008_REVIEW`. |
| Sensitive recovery | Not activated. |
| Privy visual walk | PRIVY_VISUAL_BLOCKED. |
| Institutional production keys | Pending custody, publication, rotation, revocation, and reliable time evidence. |
| Distributed rate limiter | Pending. |
| Shared-database migrations | BLOCKED. |
| Deploy to production, preproduction, or the release candidate | BLOCKED. |
| Real settlement | BLOCKED. |
| New Soroban artist registry | Not authorized. |
| Certified release candidate and `FanEconomyTrust` | Preserved. Not modified by this decision. |

## Still open

These items are not approved by this record:

- Any deadline or quorum for recovery.
- Any procedure that reassigns an AuthSubject, including R2.
- The reauthentication time threshold, and any code that would enforce it.
- Distributed rate limiting.
- Authorized Privy test accounts and the visual walk.
- Backup and application of the five local SQL migrations to a named shared database.
- Publishing a production or test institutional key.
- Deployment.

## C-BIND/1

The pin at `contracts/c-bind/1/release.json` remains release 1.0.0, status ACCEPTED, CDR-008. This decision does not edit that pin or `docs/C-BIND.md`. Consumed rules already in that consumption note stay the compatibility boundary: one vigente AuthSubject per ActorRef, a second vigente subject is `CONFLICT`, and a revoked subject does not reactivate. The full CDR-008 text is not in this repository. Nothing in this record invents the missing clauses.

## Materialization

The ADR files now cite this ID. This record cites the seven ADRs. Application code, Prisma, contracts, the economic kernel, the outbox, authentication, and deployment configuration were not edited to carry out this decision. Earlier uncommitted work in those areas remains in the working tree and is not part of this formalization.
