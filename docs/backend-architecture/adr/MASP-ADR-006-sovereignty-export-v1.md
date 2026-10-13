# MASP-ADR-006 — Sovereignty export v1

| Field | Value |
|-------|-------|
| **Purpose** | Record the conditional acceptance of export v1. The format and external anchor are approved. Production issuance is not. |
| **Dependencies** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP/5 journey](../../MOC-MASP-P5-JOURNEY.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |
| **Status** | Active |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [ADR index](./README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP-ADR-001](./MASP-ADR-001-hybrid-artist-registry.md) · [MASP/5](../../MOC-MASP-P5-JOURNEY.md) · [MASP/6](../../MOC-MASP-P6-GOVERNANCE.md) |

<!-- doc-id: backend-architecture/adr/MASP-ADR-006-sovereignty-export-v1.md -->

**Decision status:** CONDITIONALLY_ACCEPTED — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md), 2026-10-13. Metadata status Active is the document lifecycle. It does not authorize production issuance.

## Context

`moc-sovereignty-export-v1` is implemented locally. The manifest hashes the files. An offline verifier checks the hash, the signature, and an external key commitment. Integrity does not imply issuer trust, consent, chain existence, or legal validity. Amounts are omitted unless explicitly requested. Account addresses are omitted. Chain rows stay `UNVERIFIED_OFFLINE`. The key inside the package is labeled as not a trust anchor.

## Decision

Keep that package as the portability format. Default export excludes amounts and private contact data. The requester must be the exported Actor. Verification uses a key held outside the package. Historical signatures stay cryptographically valid after a later revocation. Trust at signature time and trust at verification time are reported separately. No production key is created by this proposal.

## Alternatives

| Option | Why not chosen |
|--------|----------------|
| Trust the key shipped in the file | Anyone can attach a key they control. |
| Require a live MOC API to verify | Breaks offline portability. |
| Include amounts by default | Exports private economic data. |

## Consequences

Artists can download evidence. A verifier still needs MOC's published anchor before calling the signer trusted. That anchor does not exist yet.

## Risks

A download can be shown as proof of ownership. The manifest sets `legalValidity` to false.

## C-BIND compatibility

Compatible. The package may list binding status. It does not include the AuthSubject, the Privy token, or a wallet as identity.

## Resolution

[MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) accepts the `moc-sovereignty-export-v1` format, the offline verifier, and the requirement of an external public anchor. Institutional production issuance stays blocked until custody, publication, rotation, revocation, and reliable time evidence are approved. This decision creates no production key and does not publish an anchor.
