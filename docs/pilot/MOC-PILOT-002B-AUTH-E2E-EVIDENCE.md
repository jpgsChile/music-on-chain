# Auth end-to-end evidence

| Field | Value |
|-------|-------|
| **Purpose** | Separate the real Privy session result from local mocks. |
| **Dependencies** | [Root cause](./MOC-PILOT-002B-PRIVY-ROOT-CAUSE.md) · [C-BIND](../C-BIND.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-30 |
| **Related Documents** | [Hub](../README.md) · [Artist Studio](./MOC-PILOT-002B-ARTIST-STUDIO-READINESS.md) · [Auth lifecycle](./MOC-PILOT-002B-AUTH-LIFECYCLE.md) · [CTO decision](./MOC-PILOT-002B-CTO-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md -->

## Real Privy

| Step | Result |
| --- | --- |
| Open `http://127.0.0.1:3461/` | Product UI. App id class PRESENT. Value not printed. |
| Start login | Privy dialog opened after `ready === true`. |
| Authenticate | NOT_EXECUTED. `oauth/init` returned 403. |
| AuthSubject | NOT_EXECUTED. |
| ActorRef via C-BIND/1 | NOT_EXECUTED. |
| Artist Studio after login | NOT_EXECUTED. |
| Refresh, logout, re-entry | NOT_EXECUTED. |
| Duplicate Actor | NOT_EXECUTED. No actor was created. |

Login real: **NOT_EXECUTED**. Marker for this slice: **HUMAN_ACTION_REQUIRED**. A mocked session is not a pass.

`useCBindSession` still posts the Privy access token to `/api/identity/session`. That path was not reached. No development bypass was added.

## Closure recheck, 2026-10-30

The development app now allows `http://127.0.0.1:3461` and `http://localhost:3461`. The public config returned 200 with five domains. `http://localhost:3000` remains. `http://localhost:3010` is no longer present. At least one `https` host remains. The app id was not printed.

In the Cursor browser the selector first reported that the address could not be checked, then **Reintentar** produced **Conectar cuenta**. The login was not submitted. No credential, cookie, or token was read.

| Step | Result |
| --- | --- |
| Client origin | ALLOWED after the config read succeeded. |
| Privy login submitted | NOT_EXECUTED. HUMAN_ACTION_REQUIRED. |
| `POST /api/identity/session` with an invalid bearer | 401 `INVALID_TOKEN`. No Actor was created. |
| `PRIVY_APP_SECRET` | Present locally. The value was not read into the report. Basic auth against the same App ID returned 200 and the returned id matched. |
| `DATABASE_URL` | Local PostgreSQL `127.0.0.1:5434`, database `moc_pilot_identity`. Ten migrations applied. Identity tables are empty. |
| AuthSubject, ActorRef, logout, re-entry, duplicate Actor | NOT_EXECUTED. A real Privy token was not submitted. HUMAN_ACTION_REQUIRED. |
| Anonymous `GET /api/identity/session` | 401 `UNAUTHENTICATED`. |

A mocked session is not a pass. C-BIND/1 was not changed.

## Identity debug, 2026-10-30

After a real Privy login the nav showed logout, but Artist Studio showed the session error. Server logs recorded two `POST /api/identity/session` calls at **401** with `INVALID_TOKEN`, each lasting **5.0s**. PostgreSQL still had zero `Actor`, `IdentityBinding`, and `ActorSession` rows.

Classification: **PRIVY_TOKEN_VERIFICATION**. The 5.0s matches the jose remote JWKS default timeout. Privy maps that transport failure to “Failed to verify authentication token”, and MOC previously collapsed it into a terminal `INVALID_TOKEN` with no retry. The correction retries verification once on the server for that class of failure, returns `JWKS_UNAVAILABLE` (503) when the transport signal is explicit, and retries the client session POST once. Signature verification, issuer, and audience checks are unchanged. An invalid bearer still returns 401 `INVALID_TOKEN` and creates no Actor.

Real login → refresh → logout → re-entry remains **HUMAN_ACTION_REQUIRED** before PASS.

## Studio access recheck, 2026-10-30

CTO reported visual access to Artist Studio. Local `moc_pilot_identity` showed anonymized counts: Actor 1, IdentityBinding vigente 1, ActorSession active 1, revoked 0, duplicate subjects 0. Issuer on the binding and session is `privy`. The active session aligns to the vigente binding on issuer, subject, and ActorRef. Anonymous `GET`/`POST` `/api/identity/session` return 401. Checkout remains 403 with `LIVE_SUBMISSION_BUILD_LOCKED`.

Idempotency gate: baseline actor fingerprint `cfb4bf43580e` and subject fingerprint `2c39327ccfd4` remained unchanged for ~3 minutes of polling. `sessions_revoked` stayed at 0 and `sessions_active` stayed at 1, so logout → re-entry was not observed on this database. Marker remains conditional until a revoked prior MOC session and a single realigned active session are present without a second Actor.

## Auth lifecycle fix, 2026-10-30

CTO later confirmed logout (Actor 1, binding vigente 1, sessions_active 0, sessions_revoked 1) and reported that reconnect required a manual refresh. The client lifecycle fix is documented in [AUTH-LIFECYCLE](./MOC-PILOT-002B-AUTH-LIFECYCLE.md). Reconnect without F5 remains **HUMAN_ACTION_REQUIRED** before declaring FIXED.

## Final E2E + identity gate, 2026-11-01

CTO confirmed the six steps: login, Artist Studio, logout, reconnect without F5, dashboard + refresh, second logout. Lifecycle marker: **FIXED**. Read-only Postgres on 2026-11-01 still showed Actor `cfb4bf43580e` ×1, binding vigente ×1, subject `2c39327ccfd4`, and **6** orphan active sessions alongside **9** revoked (cookie-scoped DELETE). Identity marker: **CONDITIONAL**. Full evidence: [IDENTITY-GATE](./MOC-PILOT-002B-IDENTITY-GATE.md).

## Post-hardening closure, 2026-11-01

CTO re-ran E2E after `SINGLE_ACTIVE_MOC_SESSION_PER_ACTOR`. Postgres: Actor/binding baseline unchanged; sessions **20** historical / **20** revoked / **0** active; six orphans cleared at first logout. Markers: **`MOC_PILOT_002B_IDENTITY_PASS`** · **`MOC_PILOT_002B_SESSION_HARDENING_PASS`**. See [IDENTITY-GATE](./MOC-PILOT-002B-IDENTITY-GATE.md) · [SESSION-HARDENING](./MOC-PILOT-002B-SESSION-HARDENING.md).
