# MASP/2 local sovereignty MVP

| Field | Value |
|-------|-------|
| **Purpose** | Record the local implementation of versioned economic-participation consent, a signed sovereignty export, and an offline verifier. |
| **Dependencies** | [Documentation Hub](./README.md) · [C-BIND/1 consumption](./C-BIND.md) · [CDR index](./cdr/README.md) · [Economic & Rights Foundation](./MOC-ECONOMIC-RIGHTS-FOUNDATION.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](./README.md) · [C-BIND/1](./C-BIND.md) · [CDR index](./cdr/README.md) · [ADR index](./backend-architecture/adr/README.md) · [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP/3 rights and trust](./MOC-MASP-P3-RIGHTS-TRUST.md) · [MASP/6 governance package](./MOC-MASP-P6-GOVERNANCE.md) |

<!-- doc-id: MOC-MASP-P2-LOCAL-SOVEREIGNTY.md -->

## Status of decisions

This note does not itself accept the ADRs. Their decision status is [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md). Deployment remains unauthorized.

The full text of CDR-008 is not stored here. MOC consumes the pin in `contracts/c-bind/1/release.json` and the rules in [C-BIND.md](./C-BIND.md). This MVP does not change C-BIND/1.

## What this MVP implements

- A canonical economic-participation payload and its SHA-256 hash, stored on accept. Historical accepts without a hash stay `LEGACY_UNVERIFIED`. Acceptance is not a rights agreement and not copyright.
- `moc-sovereignty-export-v1`, signed with an abstract Ed25519 provider. Test keys are ephemeral. Amounts are omitted unless `includeAmounts` is set. The key inside the package is not a trust anchor.
- An offline verifier in `lib/domain/sovereignty/verify.ts` and `scripts/sovereignty/verify-export.ts`. Chain references remain `UNVERIFIED_OFFLINE`.
- In-memory `RightsClaim`, `RightsConsent`, `RightsAgreement`, and `RightsDispute` contracts. Disputes have no settlement effect. Historical entitlement snapshots cannot be rewritten.
- An in-memory recovery state machine. R1 can reach `TIMELOCKED`. Execution does not replace a wallet.

## What stays blocked

| Path | Reason |
|------|--------|
| R0 execution | `attachWalletToActor` does not prove control of a wallet. |
| R1 wallet replacement | Wait and notification parameters are not approved. |
| R2 revoke/bind | Needs the CDR-008 text and an explicit CTO authorization. No admin route reassigns ActorRef. |
| R3 and R4 | Design only. |
| New economic rules from agreements | Not connected. Unaccepted agreements throw. Accepted agreements do not enable a rule in this MVP. |
| Dispute to settlement | Not connected. |

## Domain modules

`lib/domain/sovereignty/consent.ts`, `export.ts`, `verify.ts`, `keys.ts`, `recovery.ts`, `rights.ts`.

## P2A integrity pass

Local corrections after audit:

- Acceptance claims the participation with `updateMany` where `actorRef` is null, and stamps the invite only while `consentPayloadHash` is null. The hash is computed inside the transaction from the current row. A second actor loses. The same actor and the same hash stay idempotent. A later ActorRef edit does not rewrite the stored hash.
- The export requires `requesterActorRef` to equal the exported Actor. The verifier rejects parent paths, extra files, symlinks, an unknown format, a verified consent without a hash, and a trusted key or key id that the caller marks revoked. Test keys stay in memory.

The Privy session suite sets a 20 second limit on `lib/auth/session.privy.test.ts`. Under a fully parallel `npm test`, TEST 1 once exceeded that limit while opening PGlite. Run alone, the same test finished in about 3 seconds and the file passed 12/12. The timeout was not raised. It is a scheduling flake, not a change to session logic.

R0 stays blocked. R1 does not replace a wallet. R2–R4 stay design-only. No recovery route was added.

Decision status lives in [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md). R2 stays blocked. See [MASP/6](./MOC-MASP-P6-GOVERNANCE.md).
