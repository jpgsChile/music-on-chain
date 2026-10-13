# MASP-ADR-004 — Revenue participation independence

| Field | Value |
|-------|-------|
| **Purpose** | Record the accepted independence of economic participation from rights title, without retroactive rewrite and without fee changes. |
| **Dependencies** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [Economic and rights foundation](../../MOC-ECONOMIC-RIGHTS-FOUNDATION.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |
| **Status** | Active |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP-ADR-003](./MASP-ADR-003-rights-claim-vs-agreement.md) · [ADR-005](./ADR-005-base-usdc-settlement.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |

<!-- doc-id: backend-architecture/adr/MASP-ADR-004-revenue-participation-independence.md -->

**Decision status:** ACCEPTED — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md), 2026-10-13. No retroactivity. Protocol fee stays 90/10. Fan Economy redemption stays 0 bps.

## Context

Sale economics use policy v2 at 1000 basis points for the protocol fee. Fan Economy redemption uses `moc-redemption-fee-v1` at 0 basis points. Participation acceptance stores a hash of the current percent, role, release, and actor. Changing the percent does not rewrite a stored hash. Entitlement units are not rewritten in place. Catalog purchase still sends the quoted amount to the artist and is not this kernel's 90/10 settlement.

## Decision

A revenue participation is snapshotted when its own consent is accepted. It is not a rights claim and not a copyright share. Later edits create a new version. They do not recalculate historical entitlements. A rights agreement does not post revenue, does not settle, and does not change the 90/10 or the 0 basis-point redemption fee.

## Alternatives

| Option | Why not chosen |
|--------|----------------|
| Derive the split from an accepted rights agreement | Couples consent about credit to money already recorded. |
| Recalculate old entitlements | Breaks the ledger. |
| Put the protocol fee into the Fan Economy contract | That contract is certified evidence, not the fee engine. |

## Consequences

Rights screens and royalty screens stay separate. Export omits amounts unless a later accepted policy says otherwise.

## Risks

Operators may still describe an accepted agreement as a right to be paid. The copy and this proposal say otherwise.

## C-BIND compatibility

Compatible. The payee is an ActorRef. A wallet is a destination capability, not the participation identity.

## Resolution

[MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) accepts this independence. It does not change fee policy and does not authorize settlement.
