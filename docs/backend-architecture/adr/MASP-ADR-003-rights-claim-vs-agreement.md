# MASP-ADR-003 — Rights claim versus agreement

| Field | Value |
|-------|-------|
| **Purpose** | Record the accepted separation of a rights claim, an agreement, and legal title. |
| **Dependencies** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP/4](../../MOC-MASP-P4-STUDIO.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |
| **Status** | Active |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP-ADR-004](./MASP-ADR-004-revenue-participation-independence.md) · [MASP-ADR-005](./MASP-ADR-005-dispute-governance.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |

<!-- doc-id: backend-architecture/adr/MASP-ADR-003-rights-claim-vs-agreement.md -->

**Decision status:** ACCEPTED — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md), 2026-10-13. A RightsClaim is not a RightsAgreement and is not legal title.

## Context

`DomainRight` has no version and its store overwrites a row. Participation consent is an economic split, not a rights agreement. The local studio now stores `RightsClaim`, parties, consents, and `RightsAgreement`. `legalTitle` is constrained to false.

## Decision

A claim is an attributable assertion. States are `DRAFT`, `DECLARED`, `PENDING_CONSENT`, `ACCEPTED`, `REJECTED`, `DISPUTED`, and `SUPERSEDED`. The party list freezes when consent is requested. Each consent binds to that version hash. A party consents only for itself. `ACCEPTED` means every required party consented to that hash. It does not create copyright or legal title. Supersede writes a new version and does not rewrite the old statement.

An agreement references those frozen claims. It becomes `ACCEPTED` only after each linked claim is accepted and the roster still matches the agreement hash.

## Alternatives

| Option | Why not chosen |
|--------|----------------|
| Reuse `DomainRight` as the claim | It cannot represent version, consent, or history. |
| Treat participation accept as the agreement | That consent is an income split, not a rights roster. |
| Auto-generate copyright | The product must not imply legal title. |

## Consequences

The studio can show declared, pending, accepted, and disputed states. Historical economic entitlements stay untouched.

## Risks

`ACCEPTED` can still be misread as ownership. The interface has to keep the non-legal warning.

## C-BIND compatibility

Compatible. Parties are ActorRefs. Consent does not bind a second AuthSubject and does not use a wallet as the signer of identity.

## Resolution

[MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) accepts this separation. Acceptance of a claim is consent of the required parties. It is not copyright. This record does not authorize a preproduction launch.
