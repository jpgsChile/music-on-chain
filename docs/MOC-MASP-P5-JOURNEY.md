# MASP/5 authenticated artist journey

| Field | Value |
|-------|-------|
| **Purpose** | Record the authenticated Artist Studio journey, the threat checks, the signing-trust proposal, and the ephemeral migration rehearsal. |
| **Dependencies** | [Documentation Hub](./README.md) · [MASP/4 Artist Studio](./MOC-MASP-P4-STUDIO.md) · [MASP/3 rights and trust](./MOC-MASP-P3-RIGHTS-TRUST.md) · [C-BIND/1 consumption](./C-BIND.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](./README.md) · [MASP/4](./MOC-MASP-P4-STUDIO.md) · [MASP/3](./MOC-MASP-P3-RIGHTS-TRUST.md) · [MASP/6 governance package](./MOC-MASP-P6-GOVERNANCE.md) · [C-BIND/1](./C-BIND.md) |

<!-- doc-id: MOC-MASP-P5-JOURNEY.md -->

## Decisions

This note does not itself accept the ADRs. Their decision status is [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md).

Studio routes authorize the `moc_actor_session` cookie. A client-supplied ActorRef is not a session. The journey test issues that cookie with `issueActorSession` after `provisionThenBind`. It does not call Privy and it does not read secrets.

The export signer used by the journey is a synthetic key held by the test before the request. `setStudioExportKeyForTests` throws outside `NODE_ENV=test`. The public key inside the package remains not an anchor. The offline verifier receives the pre-held key.

No production signing key is generated. No shared database is migrated.

## Signing trust proposal

The institutional signer is an external key identity, for example `moc-institution-current`. MOC publishes its public key, `validFrom`, optional `validUntil`, and `revokedAt` outside the package.

Rotation adds a new commitment. The retired key stays historically valid until `revokedAt`. `validFrom` is inclusive. `revokedAt` and `validUntil` are exclusive.

A signature that checks is `VALID_SIGNATURE` even after revocation. Trust at `generatedAt` and trust at verification time stay separate. A later revocation does not rewrite the earlier verdict into `INVALID_SIGNATURE`.

Historical packages keep their original signature. They are not re-signed with the new key.

Key loss is an operational procedure. Stop signing. Publish `revokedAt` for the lost key. Distribute the replacement commitment out of band. Issue a new package only when the artist asks for one. There is nothing to decrypt: the package is signed, not encrypted.

## Migration recovery

Prisma does not provide an automatic down migration for these files. Recovery is backup and restore.

1. `pg_dump` the database before applying the five pending migrations.
2. Apply them in filename order on a rehearsal database.
3. If the result is wrong, restore that dump into a new database with `pg_restore`.
4. Do not run this against production, preproduction, or the release candidate.

The rehearsal covers a fresh database and a database that already has synthetic rows. Restoring the pre-migration dump brings back those rows and removes the new tables.
