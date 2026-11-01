# MOC-PILOT-002B — Final identity gate & consolidation readiness

| Field | Value |
|-------|-------|
| **Purpose** | Persist anonymized evidence for Actor / binding / session revocation after CTO-confirmed E2E (including post-hardening), and freeze a three-commit inventory without executing commits. |
| **Dependencies** | [Session hardening](./MOC-PILOT-002B-SESSION-HARDENING.md) · [Auth lifecycle](./MOC-PILOT-002B-AUTH-LIFECYCLE.md) · [Auth E2E](./MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md) · [C-BIND](../C-BIND.md) · [002A readiness](./MOC-PILOT-002A-READINESS-REPORT.md) |
| **Status** | Closed — PASS 2026-11-01 |
| **Owner** | Architecture |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Hub](../README.md) · [Pilot index](./README.md) · [CTO decision](./MOC-PILOT-002B-CTO-DECISION.md) · [Security review](./MOC-PILOT-002B-SECURITY-REVIEW.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-IDENTITY-GATE.md -->

## Marker

`MOC_PILOT_002B_IDENTITY_PASS`

Also: `MOC_PILOT_002B_SESSION_HARDENING_PASS`.

CTO confirmed post-hardening E2E (login → Studio → logout → reconnect without F5 → Studio → logout). Read-only Postgres on `127.0.0.1:5434` / `moc_pilot_identity` shows Actor and binding stable vs baseline and **`sessions_active = 0`**. No manual revoke/delete was used to force the metric.

No commit, push, deploy, shared migration, Supabase, or Base Sepolia transaction in this closure.

## Closure evidence — 2026-11-01 (read-only)

Fingerprints = `sha256` hex prefix 12.

| Check | Result |
| --- | --- |
| Actors | **1** · fp `cfb4bf43580e` (= baseline) |
| IdentityBinding vigente | **1** · issuer `privy` · subject fp `2c39327ccfd4` (= baseline) · binding fp `ed1a3c990b8b` |
| Conflicts / duplicate actors | **0** |
| ActorWallet | 1 capability row (`wallet_fp` `d2f91b2a5542`) on same Actor — not primary identity |
| Sessions historical | **20** |
| Sessions revoked | **20** |
| Sessions active | **0** |
| Sessions expired | **0** |

### Revocation narrative (anonymized)

| Event | Evidence |
| --- | --- |
| Six prior orphans cleared | Ordinals 4, 5, 7, 8, 11, 14 all `revokedAt = 2026-11-02T01:12:03.577Z` (first post-hardening logout / revoke-all) |
| First post-hardening login | Ordinal 17 created `01:12:03.654Z` (16 rotated away in ~31 ms) |
| First logout | Ordinal 17 revoked `01:12:17.721Z` |
| Second login | Ordinal 20 created `01:12:58.428Z` (18–19 rotated) |
| Second logout | Ordinal 20 revoked `01:13:03.843Z` |
| Final state | `sessions_active = 0` |

## Security (code + probes)

| Item | Result |
| --- | --- |
| `SINGLE_ACTIVE_MOC_SESSION_PER_ACTOR` | Enforced in `issueActorSession` |
| `SELECT Actor FOR UPDATE` | Present |
| Atomic rotate + concurrent single-active | Covered by ephemeral Postgres tests |
| Logout revokes all actives for Actor only | `revokeAllActorSessionsFromToken` |
| Revoked token never authorizes | `resolveVerifiedActorSession` rejects `revokedAt` |
| Revoked row used only to resolve Actor for cleanup | Logout path only |
| Privy verification required for POST | Unchanged |
| C-BIND/1 | Diff size **0** vs `HEAD` |
| Checkout | **403** with `LIVE_SUBMISSION_BUILD_LOCKED` |

## Regression (closure run)

| Check | Result |
| --- | --- |
| `tsc --noEmit` | OK |
| Vitest auth hardening subset | OK (singleActive + lifecycle + session.privy) |
| Foundry offline | **77** passed |
| ESLint modified auth/UI | OK |
| `docs:validate` | **195** docs OK |
| Secrets / Soroban / Fan Economy / Supabase in status | None |

Full-suite green was also recorded earlier in the hardening cycle (**517** tests).

## Residual risks

- Historical revoked rows remain (by design). TTL still applies if a bug ever left an active row.
- Strict Mode can mint a short-lived second row that is immediately rotated; active count stays ≤ 1.
- Origin allowlist cache TTL (5 minutes) after Privy dashboard changes.

## Proposed three local commits (NOT executed)

See section below. **CTO authorization required** before any `git commit`.

### Commit 1 — MOC-PILOT-002A checkout fail-closed

**Message:** `pilot(002A): fail-closed Base Sepolia checkout preparation`

**Files:**

- `app/api/checkout/base-sepolia/route.ts`
- `lib/domain/payments/sepolia/**` (all)
- `prisma/schema.prisma` (`PilotCheckoutOrder` hunk only)
- `prisma/migrations/20261029190000_pilot_checkout_order/**`
- `scripts/pilot/plan-atomic-purchase.mjs`
- `app/dashboard/release/page.tsx`
- `docs/pilot/MOC-PILOT-002A-*.md`
- Hub index **hunks** for 002A only in `docs/README.md` / `docs/pilot/README.md`

**Depends on:** existing Prisma / payments baseline.
**Risks:** none for live chain (route hard-blocked).
**Validation:** sepolia vitest + Foundry + checkout 403.

### Commit 2 — MOC-PILOT-002B-PRE Privy / JWKS / preactivation

**Message:** `pilot(002B-pre): Privy origins, JWKS classification, studio preactivation`

**Files:**

- `components/WagmiProvider.tsx`
- `lib/auth/privyAppId.ts`
- `lib/auth/privyOrigin.ts` + `privyOrigin.test.ts`
- `lib/auth/privyNodeVerifier.ts` + test
- `lib/auth/privyVerifier.ts`
- `lib/auth/actorSession.anonymous.test.ts` (pre-hardening anonymous GET)
- Partial `lib/auth/actorSession.ts` / `app/api/identity/session/route.ts` **only if** JWKS/session prep hunks are separable; otherwise land JWKS route bits here and leave SINGLE_ACTIVE hunks for commit 3 via `git add -p`
- `docs/pilot/MOC-PILOT-002B-PRE-*.md`
- `docs/pilot/MOC-PILOT-002B-PRIVY-ROOT-CAUSE.md`
- `docs/pilot/MOC-PILOT-002B-ARTIST-STUDIO-READINESS.md`
- `docs/pilot/MOC-PILOT-002B-CHECKOUT-INTEGRATION.md`
- `docs/pilot/MOC-PILOT-002B-SECURITY-REVIEW.md`
- `docs/pilot/MOC-PILOT-002B-CTO-DECISION.md`
- `.gitignore` (backup ignores)
- `package.json` lint script

**Depends on:** Commit 1 optional (independent).
**Risks:** origin cache / JWKS retry timing.
**Validation:** privyOrigin + privyNodeVerifier + session.privy tests.

**Shared-file note:** `actorSession.ts`, `session/route.ts`, `docs/README.md`, `docs/pilot/README.md`, `lib/i18n.ts` require **explicit hunk staging** (`git add -p`) so PRE vs lifecycle/hardening do not share opaque full-file stages.

### Commit 3 — MOC-PILOT-002B auth lifecycle + session hardening + identity gate

**Message:** `pilot(002B): auth lifecycle, single-active sessions, identity gate PASS`

**Files:**

- `lib/auth/authLifecycle.ts` + `authLifecycle.test.ts`
- `lib/auth/useAuth.ts`, `useCBindSession.ts`, `useBoundedWait.ts`, `usePrivyOriginStatus.ts`
- `lib/auth/actorSession.ts` (SINGLE_ACTIVE + revoke-all hunks)
- `lib/auth/actorSession.test.ts`, `actorSession.singleActive.postgres.test.ts`, `session.privy.test.ts` (active-count assertions)
- `app/api/identity/session/route.ts` (issue fail-closed + DELETE revoke-all)
- `components/ConnectArtist.tsx`, `Navigation.tsx`, `studio/StudioSidebar.tsx`
- `lib/i18n.ts` (`auth.loggingOut` and related)
- `docs/pilot/MOC-PILOT-002B-AUTH-LIFECYCLE.md`
- `docs/pilot/MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md`
- `docs/pilot/MOC-PILOT-002B-IDENTITY-GATE.md`
- `docs/pilot/MOC-PILOT-002B-SESSION-HARDENING.md`
- Remaining hub index hunks

**Depends on:** Commit 2 (Privy/session base).
**Risks:** residual Strict Mode double-insert (still ≤1 active).
**Validation:** singleActive postgres + auth lifecycle + human E2E already PASS.

## CTO next step

Authorize execution of the three local commits above (still no push/deploy unless separately approved). Recommend closing the MOC-PILOT-002B identity workstream.
