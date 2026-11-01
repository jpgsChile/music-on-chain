# Auth lifecycle — login / logout / relogin without refresh

| Field | Value |
|-------|-------|
| **Purpose** | Diagnose and correct LOGIN → Artist Studio → LOGOUT → LOGIN without a full page reload, without duplicating ActorRef, and without weakening C-BIND/1. |
| **Dependencies** | [Auth E2E evidence](./MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md) · [C-BIND](../C-BIND.md) · [Privy root cause](./MOC-PILOT-002B-PRIVY-ROOT-CAUSE.md) |
| **Status** | Active — human reconnect confirmed; see identity gate |
| **Owner** | Architecture |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Hub](../README.md) · [Pilot index](./README.md) · [Identity gate](./MOC-PILOT-002B-IDENTITY-GATE.md) · [Artist Studio](./MOC-PILOT-002B-ARTIST-STUDIO-READINESS.md) · [CTO decision](./MOC-PILOT-002B-CTO-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-AUTH-LIFECYCLE.md -->

## Marker

`MOC_PILOT_002B_AUTH_LIFECYCLE_FIXED`

CTO confirmed the six-step browser cycle including reconnect without F5. Identity consolidation remains **`MOC_PILOT_002B_IDENTITY_CONDITIONAL`** because orphaned active `ActorSession` rows can remain after cookie-scoped logout — see [IDENTITY-GATE](./MOC-PILOT-002B-IDENTITY-GATE.md).

## Root cause (demonstrated in code)

After a real MOC logout, the connect selector remounted while:

1. **Origin gate** re-entered `checking` / could settle as `unknown`, treating the selector as closed until a full remount (F5).
2. **Studio / connect recovery** offered only `window.location.reload()` on ready timeout and session error, so a post-logout token race surfaced as “reload required”.
3. **Session POST** did not retry a null access token after re-login (`UNAUTHENTICATED` / missing token), leaving `session.error` sticky.
4. **Logout** did not expose a shared `loggingOut` latch, so the UI could offer connect while Privy logout was still in flight.

Boolean transitions of interest (no tokens / PII):

| Moment | `loggingOut` | `ready` | `origin` | `authenticated` | `session.loading` | `session.error` | UI |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Before | false | true | allowed | true | false | null | Studio |
| Logout start | true | true | allowed | true | false | null | Cerrando… |
| Logout end | false | true | allowed (cache) | false | false | null | Selector |
| Re-login | false | true | allowed | true | true → false | null | Studio |

## Correction (minimal)

| Area | Change |
| --- | --- |
| `lib/auth/authLifecycle.ts` | Pure gates, retry policy, origin cache, logout latch |
| `useAuth` | Shared `loggingOut`; DELETE timeout; Privy logout always attempted |
| `usePrivyOriginStatus` | Cache last allow/block for same href (TTL) so remount does not block |
| `useCBindSession` | Retry once on missing token / transport / INVALID_TOKEN / JWKS |
| `ConnectArtist` | Soft ready-wait reset; no document reload |
| `StudioAuthGate` / `Navigation` | Logout latch; session/timeout recovery via logout, not F5 |

C-BIND/1, Privy verification, and checkout lock are unchanged.

## Human validation (CTO)

1. Login.
2. Open Artist Studio.
3. Logout.
4. Reconnect **without** F5.
5. Re-enter dashboard.
6. Refresh once.
7. Logout again.

Then PostgreSQL local (`moc_pilot_identity`):

- Actor = 1
- Binding vigente = 1
- No duplicate subjects
- Prior sessions revoked
- One active session after re-entry
- Zero active sessions after final logout

## Residual risks

- Privy client internal modal state after a failed `privyLogout` may still require a soft reconnect path (logout latch + retry).
- Origin cache TTL can briefly keep an `allowed` decision if the Privy allowlist changes under five minutes (fail-open only for a previously allowed href; blocked remains blocked after revalidation).
