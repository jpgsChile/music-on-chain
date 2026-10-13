# MASP/6 governance package

| Field | Value |
|-------|-------|
| **Purpose** | Keep the Privy audit, the signing notes, and the release-candidate plan. Decision status is recorded in MOC-GOV-MASP-001. This package does not authorize deployment. |
| **Dependencies** | [Documentation Hub](./README.md) · [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [ADR index](./backend-architecture/adr/README.md) · [C-BIND/1](./C-BIND.md) · [MASP/5 journey](./MOC-MASP-P5-JOURNEY.md) · [Verified Privy session](./MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](./README.md) · [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [ADR index](./backend-architecture/adr/README.md) · [C-BIND/1](./C-BIND.md) · [MASP/5](./MOC-MASP-P5-JOURNEY.md) · [Verified Privy session](./MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) |

<!-- doc-id: MOC-MASP-P6-GOVERNANCE.md -->

## Decision status

The CTO decision is [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md), dated 2026-10-13. It is a conversational authorization recorded in that file. It is not a cryptographic signature.

| ADR | Decision status |
|-----|-----------------|
| MASP-ADR-001 | ACCEPTED |
| MASP-ADR-002 | PARTIALLY_ACCEPTED. R2 remains BLOCKED. Deadlines, quorums, and reassignment are not approved. |
| MASP-ADR-003 | ACCEPTED |
| MASP-ADR-004 | ACCEPTED. Fees unchanged. |
| MASP-ADR-005 | ACCEPTED. `settlementEffect` stays `NONE`. |
| MASP-ADR-006 | CONDITIONALLY_ACCEPTED. Production issuance stays blocked. |
| MASP-ADR-007 | ACCEPTED |

Preproduction deployment is not authorized.

**PRIVY_VISUAL_BLOCKED.** No authorized Privy test credentials were used. The visual walk was not executed.

Sensitive consent now has a documented reauthentication rule in the decision record. The time threshold is open. The rule is not implemented.

## Privy integration audit

Intended path:

```text
Privy authentication
  → server validation of the access token
  → C-BIND provision, if needed, then Bind
  → ActorRef
  → moc_actor_session
  → Artist Studio
```

| Check | Evidence | Result |
|-------|----------|--------|
| Token origin | Client sends `getAccessToken()`. Body `authSubject` is not authority. `docs/MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md`. | Matches the design. |
| Validation | `createPrivyNodeVerifier` checks issuer, app id, and user id after `verifyAccessToken`. | Unit-tested with a fake client. Live Privy was not called. |
| Expiration | Expired Privy tokens fail verification. `moc_actor_session` expires after seven days and is rejected at `expiresAt`. | Session expiry tested on ephemeral PostgreSQL in MASP/5. |
| Revocation | Session row `revokedAt` rejects the cookie. A revoked C-BIND binding rejects the session. | Covered by session tests. There is no product screen that revokes a binding. |
| Actor binding | One vigente AuthSubject per ActorRef. A second is `CONFLICT`. | C-BIND engine. Not changed here. |
| Cookie | `httpOnly`, `SameSite=lax`, `Secure` when `NODE_ENV` is production. | `actorSessionCookie`. |
| Other Actor | `x-actor-ref` or body `actorRef` different from the session is 403. `onBehalfOf` is 403. | MASP/5 threat test. |
| Reauthentication | A later login keeps the same Actor. | Privy suite TEST 10, with a fake verifier. |
| CSRF | Foreign `Origin` on studio writes is 403. Cookie is `SameSite=lax`. Requests without `Origin` are still accepted. | MASP/5. |

Visual plan, not executed:

1. CTO names a non-production Privy application and three synthetic users.
2. Credentials stay with the operator. They are not pasted into the repository, tickets, or logs.
3. In separate browsers: A signs in, declares a work, and invites B and C.
4. B and C sign in, read the same version hash, and consent.
5. A sees `ACCEPTED` and the non-legal warning.
6. B opens a dispute. A reads the history and downloads the export.
7. An operator verifies the file with the pre-published test anchor, not with the key inside the file.

Until those accounts exist, the visual result stays **PRIVY_VISUAL_BLOCKED**. No authentication bypass was added.

## Signing trust policy

MASP-ADR-006 accepts the format, the offline verifier, and an external public anchor. The operating rules below are not approved as a production ceremony. Institutional production issuance stays blocked until custody, publication, rotation, revocation, and reliable time evidence are approved. This section creates no key.

| Topic | Rule |
|-------|------|
| Identity | A named institutional key id, held outside the application repository. |
| Custody | Private key in a holder the application cannot read. Two-person control before any preproduction publication. |
| Anchor publication | Public key, `validFrom`, optional `validUntil`, and `revokedAt` distributed out of band. The package copy is not the anchor. |
| Rotation | New key with a new `validFrom`. Old key remains historically valid until `revokedAt`. |
| Revocation | `revokedAt` is exclusive. Current trust becomes `REVOKED_KEY`. The signature stays `VALID_SIGNATURE`. |
| Reliable time | `generatedAt` in the manifest is the signature time. Verification time is the verifier's clock, supplied as `verifiedAt`. |
| Historical verification | Do not re-sign old manifests. Report historical trust and current trust separately. |
| Compromise | Stop signing. Publish `revokedAt`. Distribute the replacement. Issue a new package only if the artist asks. Nothing in the package is encrypted. |

Synthetic tests already show revocation and a mismatched successor key. They are not a production ceremony.

## Release-candidate readiness

No release candidate was deployed. The certified Fan Economy contract and the certified RC were not modified.

### Change inventory

Uncommitted local work, not a release:

- Economic integrity and studio ledger surfaces.
- Durable Soroban publication outbox. Not a payment.
- Sovereignty domain, studio routes, and export verifier.
- Five unapplied SQL migrations.
- Spanish and English studio copy.
- These governance documents.

### Dependencies

PostgreSQL, the existing Privy server verifier, and C-BIND/1 1.0.0 as already pinned. No new chain contract. No production signing key.

### Feature flags

Not implemented. Before a preproduction cut, studio sovereignty routes and navigation should stay off unless `MOC_SOVEREIGNTY_STUDIO` is explicitly enabled for that environment. The local tree does not have that switch yet. Adding it is future work, not this package.

### Smoke tests

Automated, already run in prior local gates: session cookie journey, threat cases, ephemeral migration rehearsal, `npm test`, `npm run test:e2e`, `tsc`, and docs validation. They do not replace the visual Privy walk.

### Monitoring

Log actor reference and error code. Do not log access tokens, session cookies, emails, private keys, or amounts. Alert on repeated 401, 403, and 429, and on export verification failure. Outbox confirmation is evidence, not settlement.

### Application reversal

Deploy the previous application build. Do not invent a down migration. The five SQL files are additive, so an older application can still read the previous columns after they are applied. Removing the new tables requires the database restore below, not a Prisma rollback.

## Migration deployment plan

Pending, in order, after the three migrations already in the repository history:

1. `20261012190000_revenue_funding_status`
2. `20261012210000_soroban_publication_intent`
3. `20261012223000_soroban_publication_recovery_count`
4. `20261012233000_participation_consent_hash`
5. `20261012240000_rights_persistence`

Do not apply them to production, preproduction, or the release candidate as part of this package.

Before any future apply:

1. `pg_dump` the target database and store it outside the application host.
2. Apply the five files in the order above, on a restored copy first.
3. Run the sovereignty PostgreSQL tests against that copy.
4. Only then apply to the chosen environment and deploy the application that expects the new tables.

Restore: create a new database and `pg_restore` the dump taken in step 1. Prisma has no down migration for these files. MASP/5 rehearsed this on an ephemeral server: historical amounts survived, new columns started null, and the restore removed `RightsClaim` and `fundingStatus`.

## Security findings

| Topic | Finding |
|-------|---------|
| Authorization | Session Actor is the authority. Cross-actor reads, consent, and export were rejected in MASP/5. |
| Rate limit | 30 studio writes per actor per minute in one process. A distributed limiter is still not chosen. |
| Export | Amounts and account addresses stay out by default. Another actor's declaration was absent. The embedded key is not trusted. |
| Consent | Bound to the version hash. Reuse and roster changes after the first consent are rejected. |
| Disputes | `settlementEffect` stays `NONE`. No financial freeze. |
| Sessions | Cookie flags as audited above. Expired and tampered cookies return 401. |
| Migrations | Rehearsed only on ephemeral PostgreSQL. Shared databases were not migrated. |
| Sensitive logs | Studio routes return error codes and do not write the package or the token. Keep new logs on that side of the line. |
| Economic evidence | Outbox `CONFIRMED` is not a payment. `fundingStatus` null is not verified. |
| Settlement | Rights commands do not call settlement. Kernel fees were not changed. |

## CTO approval checklist

Resolved by [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md). The authorization is conversational, not a cryptographic signature.

- [x] MASP-ADR-001 accepted. No new registry contract.
- [x] MASP-ADR-002 partially accepted. R2 remains blocked. Deadlines, quorums, and reassignment are not approved.
- [x] MASP-ADR-003 accepted.
- [x] MASP-ADR-004 accepted. 90/10 and 0 bps redemption stay unchanged.
- [x] MASP-ADR-005 accepted. No financial freeze.
- [x] MASP-ADR-006 conditionally accepted. Production issuance remains blocked.
- [x] MASP-ADR-007 accepted.

Still open:

- [ ] Choose whether a distributed rate limiter is required before preproduction.
- [ ] Name the non-production Privy application and three test users, or keep the visual walk blocked.
- [ ] Choose the reauthentication time threshold. Do not treat a valid cookie as sufficient for sensitive consent once that policy is implemented.
- [ ] Authorize a database backup and the five migrations for one named environment.
- [ ] Approve custody, publication, rotation, revocation, and reliable time evidence before any institutional key is issued.
- [ ] Authorize deployment. This package does not.

## Recommendation

The governance review recorded in MOC-GOV-MASP-001 is closed for the items that record marks accepted, partially accepted, or conditionally accepted.

**BLOCKED** for preproduction deployment, for a visual Privy pass, for production signing keys, for R2, and for applying migrations to any shared database.
