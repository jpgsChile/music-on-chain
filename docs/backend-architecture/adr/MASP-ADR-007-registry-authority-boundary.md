# MASP-ADR-007 — Registry authority boundary

| Field | Value |
|-------|-------|
| **Purpose** | Record the accepted rule that the Actor authorizes registry changes and operators must not impersonate the artist. |
| **Dependencies** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [C-BIND/1](../../C-BIND.md) · [MASP-ADR-001](./MASP-ADR-001-hybrid-artist-registry.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |
| **Status** | Active |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP-ADR-001](./MASP-ADR-001-hybrid-artist-registry.md) · [MASP-ADR-002](./MASP-ADR-002-actor-recovery-governance.md) · [C-BIND/1](../../C-BIND.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |

<!-- doc-id: backend-architecture/adr/MASP-ADR-007-registry-authority-boundary.md -->

**Decision status:** ACCEPTED — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md), 2026-10-13. Operators must not impersonate the artist. Required-party consent stands.

## Context

Studio routes take the Actor from `moc_actor_session`. A body `actorRef` or `onBehalfOf` cannot choose another Actor. There is no public transaction endpoint for the Soroban outbox. The certified contract is not an authorization source for artist records.

## Decision

Only the session Actor who owns the record, or a party named on that record for an action defined for parties, may mutate it. An operator cannot publish, consent, export, or recover as the artist. On-chain publication of artist registry data is not authorized. Fan Economy evidence publication stays a separate path and is not this registry.

## Alternatives

| Option | Why not chosen |
|--------|----------------|
| Admin impersonation | Breaks the authority boundary. |
| Wallet signature as registry authority | Wallet is a capability, not ActorRef. |
| Contract admin as the artist registry | The certified contract has a different purpose. |

## Consequences

Support staff cannot repair a declaration by acting as the artist. [MASP-ADR-002](./MASP-ADR-002-actor-recovery-governance.md) does not grant that power.

## Risks

Operational pressure will ask for an override. This proposal says no.

## C-BIND compatibility

Compatible. Session authority follows the vigente binding. It does not add a binding, revoke one, or link a second issuer.

## Resolution

[MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) accepts Actor authority and forbids operator impersonation. Consent of every required party remains mandatory. A support override needs its own decision and still cannot appropriate the Actor. [MASP-ADR-002](./MASP-ADR-002-actor-recovery-governance.md) does not grant that override.
