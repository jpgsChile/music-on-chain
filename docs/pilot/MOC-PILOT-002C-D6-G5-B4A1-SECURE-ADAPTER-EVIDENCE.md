# MOC-PILOT-002C — D6-G5-B4A1 Secure Synthetic Studio Adapter Evidence

| Field | Value |
|-------|-------|
| **Purpose** | Evidence for authorized B4A1 secure DEV-only synthetic Studio authentication adapter: fail-closed guards, session verification, security-negative tests, cleanup. |
| **Dependencies** | [G5-B4A design](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) · [G5-A](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md) · [G5-A1](./MOC-PILOT-002C-D6-G5-A1-AUTHZ-EVIDENCE.md) · Media harness guard pattern |
| **Status** | Active — **`MOC_PILOT_002C_D6_G5_B4A1_TECHNICAL_PASS`** |
| **Owner** | Architecture / Application Security / QA |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [B4 G5-13](./MOC-PILOT-002C-D6-G5-B4-STUDIO-ISOLATION-EVIDENCE.md) · [B2](./MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md) · [B3A](./MOC-PILOT-002C-D6-G5-B3A-CLIENT-AUTHORITY-EVIDENCE.md) · [Hub](../README.md) · [Pilot hub](./README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G5-B4A1-SECURE-ADAPTER-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G5_B4A1_TECHNICAL_PASS`**

Security adapter and negative tests **PASS**. G5-13 **not executed**. G5-B4 **not claimed**.

Does **not** emit `MOC_PILOT_002C_D6_G5_B_MULTIARTIST_PASS`.  
Does **not** authorize browser catalog isolation execution.

Preserved: G4 ACCEPTED_DEV · G5-A · G5-A1 · B1+B3 PARTIAL · B3A/B2 CTO accepted · G5-14 PASS · G5-09 observation (HTTP 400 anonymous MASTER) unresolved.

---

## 1. CTO authorization and scope

| Item | Value |
| --- | --- |
| Design | **`MOC_PILOT_002C_D6_G5_B4A_DESIGN_ACCEPTED_BY_CTO`** |
| Implementation | **`MOC_PILOT_002C_D6_G5_B4A1_IMPLEMENTATION_AUTHORIZED`** |
| Scope | Adapter + guards + security tests + evidence — **no G5-13** |

---

## 2. Branch, HEAD, worktree

| Item | Value |
| --- | --- |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d5` |
| Dirty tree | Pre-existing dirty worktree preserved; B4A1 changes limited to authorized paths |
| PostgreSQL | `127.0.0.1:5434` / `moc_pilot_identity` |
| R2 | **Not accessed** |
| `HTTP_PUBLISH_DEV_ACTIVATION` | **`false`** |

---

## 3. Changed-file inventory

| Path | Role |
| --- | --- |
| `lib/pilot/studioSyntheticHarnessGuard.ts` | Fail-closed activation + synthetic actor/run rules |
| `lib/pilot/studioSyntheticHarnessAccess.ts` | Guard + `resolveVerifiedActorSession` composition |
| `lib/pilot/studioSyntheticHarnessGuard.test.ts` | Activation / actor / override unit tests |
| `lib/pilot/studioSyntheticHarness.http.postgres.test.ts` | Session security matrix via whoami access path |
| `app/api/pilot/studio-harness/whoami/route.ts` | Server identity echo (no mint) |
| `app/pilot/studio-harness/page.tsx` | Isolated entrypoint (server guard first) |
| `app/pilot/studio-harness/StudioHarnessClient.tsx` | Server-verified `StudioIdentityProvider` + shared catalog |
| `components/studio/StudioReleaseCatalog.tsx` | Shared catalog (same fetch path as music) |
| `app/dashboard/music/page.tsx` | Uses shared catalog (no duplicate list logic) |
| `.env.example` | Documents harness flag names only |
| This evidence + hubs | Registration |

**Unchanged (verified by non-edit):** `StudioAuthGate` Privy path · `app/api/identity/session` Privy verify · C-BIND contracts · `requireProfileAdmin` · publish activation.

---

## 4. Architecture and entrypoint

```
Synthetic cookie (pre-issued)
  → GET /api/pilot/studio-harness/whoami  OR  /pilot/studio-harness
       → guardStudioSyntheticHarness (flag+non-prod+loopback+host+DB+runId; reject x-forwarded-host)
       → resolveVerifiedActorSession (cookie)
       → isAuthorizedSyntheticHarnessActor (moc:actor:g5* + runId; no CLEAVER)
       → { actorRef, runId } only
  → StudioIdentityProvider(actorRef, wallet=null)
  → StudioReleaseCatalog → GET /api/releases?artistProfileId= (requireProfileAdmin)
```

Production remains: Privy → C-BIND → `StudioAuthGate` → `/dashboard/music`.

---

## 5. Activation guard conditions

All required:

1. `MOC_STUDIO_SYNTHETIC_HARNESS=1`
2. `NODE_ENV !== production`
3. `MOC_DEV_LOOPBACK_LISTENER=1`
4. Host ∈ {localhost, 127.0.0.1, ::1}
5. **No** `x-forwarded-host`
6. `DATABASE_URL` → `127.0.0.1|localhost`:**5434**/`moc_pilot_identity`
7. `MOC_STUDIO_SYNTHETIC_RUN_ID` (≥8, charset-safe)
8. Valid session + synthetic actor containing run id

Flag alone is **insufficient**.

---

## 6. Server session verification

Reuses `resolveVerifiedActorSession`: cookie/bearer → hash → not revoked → not expired → binding `VIGENTE` → actor match. Rejects `x-actor-ref` mismatch and query `actorRef` / `artistProfileId` overrides at harness access layer.

Does **not** call `provisionThenBind`. Does **not** mint sessions.

---

## 7. Synthetic Actor / run restrictions

- Prefix `moc:actor:g5…`
- Must include `MOC_STUDIO_SYNTHETIC_RUN_ID`
- CLEAVER substring denied
- Other-run synthetic actors denied

---

## 8. Production exclusion

| Check | Result |
| --- | --- |
| `NODE_ENV=production` | **403** `PRODUCTION_FORBIDDEN` |
| Flag off | **503** `HARNESS_DISABLED` |
| Forwarded host | **403** `FORWARDED_HOST_REJECTED` |
| Privy POST `/api/identity/session` | Unchanged (still requires Privy JWT) |

---

## 9–10. Security-negative matrix and results

Command:

```bash
MOC_SETTLEMENT_ADAPTER=mock npx vitest run \
  lib/pilot/studioSyntheticHarnessGuard.test.ts \
  lib/pilot/studioSyntheticHarness.http.postgres.test.ts \
  lib/pilot/mediaUploadHarnessGuard.test.ts
```

**19/19 PASS**

| Case | Result |
| --- | --- |
| Flag absent / `0` | DENY `HARNESS_DISABLED` |
| Production + flag 1 | DENY `PRODUCTION_FORBIDDEN` |
| Nonlocal host | DENY `HOST_NOT_LOCAL` |
| Forwarded host | DENY `FORWARDED_HOST_REJECTED` |
| Loopback unconfirmed | DENY `LOOPBACK_LISTENER_UNCONFIRMED` |
| Bad DB host/port/name | DENY |
| Missing/short run id | DENY |
| Valid synthetic session | **ALLOW** `{ actorRef, runId }` only |
| Missing/invalid/expired/revoked cookie | DENY 401 |
| Binding revoked | DENY `BINDING_REVOKED` |
| Non-synthetic actor | DENY `SYNTHETIC_ACTOR_NOT_AUTHORIZED` |
| Other-run synthetic | DENY `SYNTHETIC_ACTOR_NOT_AUTHORIZED` |
| Query/header actor override | DENY `IDENTITY_OVERRIDE_FORBIDDEN` |

---

## 11. Identity consistency

Allowed response includes only `actorRef` / `runId` / `expiresAt` from verified session. No client-selected actor. Catalog continues to use `requireProfileAdmin` via existing `/api/releases`.

---

## 12. No C-BIND/1 or Privy modifications

No edits to `contracts/c-bind`, `provisionThenBind`, or Privy verification in `app/api/identity/session/route.ts`.

---

## 13. HTTP publish OFF

`HTTP_PUBLISH_DEV_ACTIVATION = false` confirmed in source.

---

## 14. Fixtures and cleanup

HTTP postgres tests use **isolated PGlite** via `openIsolatedPrisma` / `closeIsolatedPrisma` (no live DEV residual actors). No media/R2. No release fixtures required for adapter security.

---

## 15. Residual risks

| Risk | Note |
| --- | --- |
| G5-13 not run | Adapter ready; browser catalog still requires CTO auth |
| Ops must set three env vars + loopback | Documented; fail-closed if missing |
| G5-09 ACL observation | Still open |
| Music progress UX | Catalog shared; CLEAVER `ArtistTrackConfig` remains on dashboard only (not harness) |

---

## 16. Exact STOP disposition

| Item | Value |
| --- | --- |
| Marker | **`MOC_PILOT_002C_D6_G5_B4A1_TECHNICAL_PASS`** |
| G5-13 | **NOT EXECUTED** |
| G5-B4 | **Not claimed** |
| Next | **STOP — AWAIT CTO REVIEW** |
