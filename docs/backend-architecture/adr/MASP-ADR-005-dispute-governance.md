# MASP-ADR-005 — Dispute governance

| Field | Value |
|-------|-------|
| **Purpose** | Record the accepted dispute history for the MVP, with no settlement effect, freeze, or confiscation. |
| **Dependencies** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP-ADR-003](./MASP-ADR-003-rights-claim-vs-agreement.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |
| **Status** | Active |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP-ADR-003](./MASP-ADR-003-rights-claim-vs-agreement.md) · [MASP-ADR-004](./MASP-ADR-004-revenue-participation-independence.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |

<!-- doc-id: backend-architecture/adr/MASP-ADR-005-dispute-governance.md -->

**Decision status:** ACCEPTED — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md), 2026-10-13. MVP `settlementEffect` remains `NONE`.

## Context

A dispute is its own record, with states `OPEN`, `UNDER_REVIEW`, `AWAITING_PARTIES`, `RESOLVED`, `CLOSED_UNRESOLVED`, and `APPEALED`. Events are append-only. The database check constraint forces `settlementEffect` to `NONE`. The claim author or a named party may open a dispute. An outsider may not. MOC is not a court.

## Decision

Record the dispute and the history. Do not erase the claim. Do not freeze entitlements, settlements, or received funds. Do not confiscate. A future pause of only new settlements on a disputed amount is an open question. It is not authorized by this proposal and is not implemented.

## Alternatives

| Option | Why not chosen |
|--------|----------------|
| Delete or rewrite the claim | Destroys the audit trail. |
| Freeze all of the artist's money | Punishes undisputed funds and exceeds the product's authority. |
| Operator decides title | Makes MOC a court. |

## Consequences

The studio can show a contested declaration. Royalty balances do not move because a dispute was opened.

## Risks

Parties may expect a freeze that does not exist. The interface has to show the dispute state without implying a hold on funds.

## C-BIND compatibility

Compatible. Standing uses the session Actor. An operator cannot open a dispute as the artist.

## Resolution

[MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) accepts auditable disputes with `settlementEffect` `NONE`. A freeze and confiscation are not authorized. Any later freeze needs a new written decision and must exclude undisputed funds, received payments, and withdrawals already made.
