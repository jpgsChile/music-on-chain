# Identity H1 — session authority

| Field | Value |
|-------|-------|
| **Purpose** | Record the local audit of `moc_actor_session` authority after MOC-GOV-MASP-001. This note does not set a reauthentication threshold and does not activate one. |
| **Dependencies** | [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [Verified Privy session](./MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) · [C-BIND/1 consumption](./C-BIND.md) |
| **Status** | Active |
| **Owner** | Architecture / Identity |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](./README.md) · [MOC-GOV-MASP-001](./governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP-ADR-007](./backend-architecture/adr/MASP-ADR-007-registry-authority-boundary.md) · [Verified Privy session](./MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) · [C-BIND/1 consumption](./C-BIND.md) |

<!-- doc-id: MOC-IDENTITY-H1-SESSION-AUTHORITY.md -->

## Facts

The production path is `POST /api/identity/session`: read the Privy access token from `Authorization`, `verifyAccessToken`, derive AuthSubject, `provisionThenBind`, then `issueActorSession`. The cookie value is 32 random bytes. The database stores only its SHA-256. The cookie is not a signed token. Artist Studio calls `requireActorSession` before every read and write.

On each sensitive request the server loads the session by hash, rejects `revokedAt` and `expiresAt`, then loads `IdentityBinding` for the session issuer and subject. The binding must exist, its status must be `VIGENTE`, and its `actorRef` must equal the session `actorRef`. A client `x-actor-ref` that differs is 403. Logout sets `revokedAt` on the presented session row only.

`VerifiedPrivyClaim.issuedAt` is returned by the verifier and is not written to `ActorSession`. The session row stores `createdAt` and `expiresAt`. The binding stores `asOf` and `createdAt`. Those four clocks are different events. No browser timestamp is accepted as proof of authentication.

A cookie alone cannot call `POST /api/identity/session`. That route returns 401 before the Privy verifier when `Authorization` is absent, and it does not insert another session row.

C-BIND/1 was not modified. R2 was not activated. No fee, settlement, or contract file was changed for this audit.

## Revocation evidence

`lib/auth/sessionAuthority.postgres.test.ts` uses synthetic subjects on ephemeral PostgreSQL. The verifier is not Privy production.

| Case | Result |
|------|--------|
| Collaborator session, binding `VIGENTE` | Studio GET 200. |
| `engine.revoke` on that subject | Binding `REVOCADO`. Session row `revokedAt` stays null and `expiresAt` stays in the future. The hash still matches. |
| Consent with that cookie | 401 `BINDING_REVOKED`. `RightsConsent` count 0. `RightsAgreement` count 0. Actor refs unchanged. |
| Binding row deleted | 401 `UNBOUND_SUBJECT`. |
| Second subject bind on the same Actor | Engine `CONFLICT`. No second vigente row. A session for the rejected subject is 401 `UNBOUND_SUBJECT`. |
| Session actor differs from the subject’s binding | 401 `SESSION_ACTOR_MISMATCH`. |
| `ttlMs` already elapsed | 401 `UNAUTHENTICATED`. |
| Cookie value altered | 401 `UNAUTHENTICATED`. |

No authorization vulnerability was demonstrated. No application patch was applied.

## Hypotheses

A route that reads `ActorSession` and skips `resolveVerifiedActorSession` would ignore revocation. No current API route does that, except logout, which only marks the presented token revoked.

Placing the session cookie value in `Authorization` would send it to the Privy verifier. This audit did not call that verifier and does not claim the result.

## Gaps

There is no stored evidence of a recent user authentication. Session `createdAt` is the time MOC issued the cookie after a successful server verification. It is not Privy `issuedAt`, not binding `asOf`, and not a later reauthentication. Renewing or reissuing the cookie is not reauthentication by itself.

Binding revoke does not set `ActorSession.revokedAt`. The next sensitive request still fails because the binding is read again. That is sufficient for the tested Studio path. It is not a second invalidation channel.

## Recent-authentication contract

Inactive. No threshold is defined. Do not enforce a maximum age until the CTO approves a number.

When a later decision activates it, the only acceptable evidence is a server-side `verifyAccessToken` result: `issuedAt`, `expiration`, and `sessionId` from `VerifiedPrivyClaim`, plus the server clock at verification. Store those values on the server. Do not accept a timestamp from the browser, the cookie `maxAge`, `ActorSession.createdAt`, or `IdentityBinding.asOf` as a substitute. A new cookie whose Privy `issuedAt` was not verified and stored is not a reauthentication.

Sensitive consent must then require both a vigente binding and that stored Privy evidence inside the approved window. This note does not choose the window and does not implement the check.

## Invalidation options

| Option | Fit | Decision |
|--------|-----|----------|
| Read vigente binding on every sensitive request | Already implemented. No migration. | Keep. Proven above. |
| Set `ActorSession.revokedAt` for every session of a revoked subject | Existing column. Would not change the tested reject outcome. | Not implemented. No demonstrated hole. |
| Add a session generation column | Needs a migration. | Not justified. |
| Re-verify Privy on every sensitive call | New authentication policy. | Blocked until the threshold decision. |

## Concurrency classification

H1 saw one parallel failure in `postgresConcurrency.test.ts`. One actor won the participation. The loser was reported as `CONSENT_VERSION_MISMATCH` instead of `ALREADY_BOUND`. The share, the consent row, and the stored hash were not duplicated. Re-running that file alone passed, so the failure was the error class under `READ COMMITTED`, not a second winner.

Cause: the accept transaction read `Participation` and `ParticipationInvite` as two statements. A commit between them can show `actorRef` still null and the invite hash already written by the other actor. The hash check then ran before a fresh actor read and threw the version error. `updateMany` still admitted only one actor, and a thrown error rolls the loser back. Losing the actor claim already re-read the row and threw `ALREADY_BOUND`. The torn read did not.

Correction: before a version error, the transaction reads `actorRef` again. Another actor produces `ALREADY_BOUND`. The same actor with another hash still produces `CONSENT_VERSION_MISMATCH`. The same actor and the same hash stay idempotent. `POST /api/participations/accept` maps both conflicts to HTTP 409 and returns the domain code in the body. That mapping was not changed.

Evidence on ephemeral PostgreSQL, two connections: sequential order A-then-B and B-then-A, eight concurrent races, and a barrier that holds the first reader between the two selects until the other actor commits. The loser is `ALREADY_BOUND`. Percent, hash, and invite count stay singular. Rollback of a failed statement was already covered in the same file.

Recent authentication: **PENDING**. No threshold is stored or enforced.

Revocation of every session for a subject when the binding is revoked: **PROPOSED, NOT AUTHORIZED**. Not implemented.

R2: **BLOCKED**.

## Residual risk

The seven-day cookie remains usable for non-expired, non-revoked sessions while the binding stays vigente, with no recent-authentication bound. Logout revokes one token and leaves other sessions for the same subject. A distributed rate limiter is still not chosen. Privy was not exercised live. The accept path now classifies a torn read, and it still does not take a lock beyond the conditional `updateMany`.

## CTO decisions still required

- Recent authentication threshold: **PENDING**. Approve or reject a number and a unit.
- Global session revocation on binding revoke: **PROPOSED, NOT AUTHORIZED**.
- R2: **BLOCKED**.
- Privy visual accounts remain unauthorized. Production keys, shared migrations, deployment, and settlement remain unauthorized.
