# MASP-ADR-002 — Actor recovery governance

| Field | Value |
|-------|-------|
| **Purpose** | Record the partial acceptance of recovery governance. R2 stays blocked. Deadlines, quorums, and reassignment are not approved. |
| **Dependencies** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [C-BIND/1](../../C-BIND.md) · [MASP/6 governance package](../../MOC-MASP-P6-GOVERNANCE.md) |
| **Status** | Active |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [C-BIND/1](../../C-BIND.md) · [MASP-ADR-007](./MASP-ADR-007-registry-authority-boundary.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |

<!-- doc-id: backend-architecture/adr/MASP-ADR-002-actor-recovery-governance.md -->

**Decision status:** PARTIALLY_ACCEPTED — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md), 2026-10-13. **R2: BLOCKED.** Metadata status Active is the document lifecycle only. It does not accept deadlines, quorums, or reassignment.

## Context

`lib/c-bind/engine.ts` allows one vigente AuthSubject per ActorRef. A second vigente subject is `CONFLICT`. A revoked subject does not reactivate. `lib/domain/sovereignty/recovery.ts` does not call that engine. R0 stops because attaching a wallet does not prove control. R1 can be marked timelocked and then refuses execution. R2 throws `R2_BLOCKED_PENDING_CDR008_REVIEW`. The waits of 24 hours and 72 hours, and a quorum of 2 of 3, were never approved. The full CDR-008 text is not in this repository.

## Decision

The accepted part is the separation of R0–R4 as concepts, and the rule that sensitive recovery does not execute without a later authorization. No product route may revoke or rebind under this decision. Recovery, if a later decision authorizes it, must keep the same ActorRef, must not move participations, rights, entitlements, or external funds, and must not let an operator take the Actor.

The sketch “revoke, then bind a new subject of the same issuer” is not a procedure approved here. A second vigente subject remains forbidden. Changing issuer needs a formal CDR review and is not part of this decision. Deadlines and quorums are not approved.

## R2

R2 (lost authentication and lost wallet, or any path that would seat a second vigente subject) stays **BLOCKED** as `R2_BLOCKED_PENDING_CDR008_REVIEW`. [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) does not unblock it. The full CDR-008 text is still absent from this repository.

## Alternatives

| Option | Why not chosen |
|--------|----------------|
| Second vigente AuthSubject | Conflicts with the consumed C-BIND cardinality. |
| Reactivate a revoked subject | The engine returns `REVOKED` and does not reactivate. |
| Operator override | Would appropriate the Actor. |

## Consequences

Artists cannot recover a lost login through this product. The partial acceptance does not activate recovery.

## Risks

A later implementer may treat the in-memory state machine as permission to execute. The code throws before `EXECUTED`. That throw stays. This partial acceptance does not remove it.

## C-BIND compatibility

The blocked R2 path would be incompatible if it bound another subject while one remained vigente. The proposal refuses that path. No change to C-BIND/1 is requested.

## Resolution

[MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) accepts only the conceptual R0–R4 separation and the prohibition on executing sensitive recovery without a further authorization. Waits, quorums, and reassignment procedures remain open. R2 remains blocked until the CDR-008 text is available and a separate decision authorizes a compatible design.
