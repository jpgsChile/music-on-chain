# MOC-PILOT-002B — Session hardening (single active per Actor)

| Field | Value |
|-------|-------|
| **Purpose** | Enforce `SINGLE_ACTIVE_MOC_SESSION_PER_ACTOR` with atomic rotation on issue and full Actor-scoped revocation on logout. |
| **Dependencies** | [Identity gate](./MOC-PILOT-002B-IDENTITY-GATE.md) · [Auth lifecycle](./MOC-PILOT-002B-AUTH-LIFECYCLE.md) · [C-BIND](../C-BIND.md) |
| **Status** | Closed — PASS 2026-11-01 |
| **Owner** | Architecture |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Hub](../README.md) · [Pilot index](./README.md) · [Auth E2E](./MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-SESSION-HARDENING.md -->

## Marker

`MOC_PILOT_002B_SESSION_HARDENING_PASS`

CTO completed post-hardening E2E on 2026-11-01. Postgres final state: **20** historical sessions, **20** revoked, **0** active. The six pre-hardening orphans were revoked together at first logout (`2026-11-02T01:12:03.577Z` UTC). See [IDENTITY-GATE](./MOC-PILOT-002B-IDENTITY-GATE.md).

## Root cause (audit)

`POST /api/identity/session` inserted `ActorSession` without revoking prior actives. Remount / Strict Mode / refresh / re-login accumulated actives. `DELETE` only revoked the cookie token hash, leaving orphans that an old cookie could authorize until expiry.

## Policy

`SINGLE_ACTIVE_MOC_SESSION_PER_ACTOR` (`lib/auth/actorSession.ts`).

| Rule | Implementation |
| --- | --- |
| Max one active session per Actor | `SELECT … FOR UPDATE` on `Actor`, then `UPDATE` prior actives, then `INSERT` |
| Atomic rotation | Single Prisma `$transaction` |
| Concurrent POSTs | Row lock serializes issuers; loser token is revoked |
| Logout | Resolve Actor from cookie token (even if already revoked), revoke **all** actives for that Actor only |
| Fail-closed issue | Missing Actor → no insert (`SESSION_ACTOR_MISSING` → HTTP 503) |
| Fail-closed logout claim | `mocSessionsRevoked: true` only when Actor was resolved |
| No Privy token for revoke target | Actor comes from MOC session row only |
| Cookie clear | Same path / sameSite / secure / httpOnly as creation |

C-BIND/1 unchanged. Wallet remains a capability.

## Concurrency tests

`lib/auth/actorSession.singleActive.postgres.test.ts` on ephemeral PostgreSQL: first login, second login, concurrent issue, rotation, revoked reuse, multi-active logout, repeated logout, A/B isolation, missing Actor, cookie cases, Strict Mode double-issue.

## Human validation

LOGIN → Artist Studio → LOGOUT → LOGIN (no F5) → Artist Studio → LOGOUT — **PASS (CTO)**.

## Residual risks

Short-lived rotated rows under Strict Mode remain in history as revoked. Active invariant holds.
