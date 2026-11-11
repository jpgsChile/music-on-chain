# MOC-PILOT-002C — D6-G5-A1 AuthZ evidence

| Field | Value |
|-------|-------|
| **Purpose** | Complementary evidence that dual Chrome sessions hit production `requireProfileAdmin` via `GET /api/releases`. |
| **Dependencies** | [G5-A harness evidence](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md) · [G5 incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) · [G5 technical scope](./MOC-PILOT-002C-D6-G5-TECHNICAL-SCOPE.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS`** |
| **Owner** | Architecture / QA / Application Security |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [G5 test matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) · [G1 evidence](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) · [Hub](../README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G5-A1-AUTHZ-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS`**

This gate is **complementary** to G5-A. The historical marker **`MOC_PILOT_002C_D6_G5_A_HARNESS_PASS`** is preserved and not replaced.

This does **not** authorize G5-B / G5-C / G5-D / G6 and does **not** accept G5.

## 1. Human authorization

| Item | Value |
| --- | --- |
| Date | 2026-11-10 |
| Marker | **`MOC_PILOT_002C_D6_G5_A1_IMPLEMENTATION_AUTHORIZED`** |
| Scope | G5-A1 only — real HTTP AuthZ via Chrome/CDP |

## 2. Preflight

| Check | Result |
| --- | --- |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d5` |
| Working tree | Pre-existing dirty tree preserved |
| PostgreSQL | `127.0.0.1:5434` / `moc_pilot_identity` |
| Next DEV | Started for this run at `http://127.0.0.1:3000` with `.env.local` (no `MOC_HTTP_PUBLISH_DEV`) |
| Route probe | `GET /api/releases` without profile → **400** (live handler) |
| `HTTP_PUBLISH_DEV_ACTIVATION` | **`false`** |
| Production resources | Not used |
| App code / dependencies | Not changed for AuthZ behavior; no new packages |

## 3. Run

| Item | Value |
| --- | --- |
| Run id | **`g5a1-1794337398029-ada8e7`** |
| Artifacts | `/tmp/moc-g5a-runs/g5a1-1794337398029-ada8e7/{manifest.json,results.json}` |
| Origin | `http://127.0.0.1:3000` |
| Route | `GET /api/releases?artistProfileId=` |
| Auth path | cookie `moc_actor_session` → `requireActorSession` → `getProfileById` → `evaluateProfileAdmin` inside **`requireProfileAdmin`** |
| Chrome | `/usr/bin/google-chrome-stable` (CDP), isolated user-data dirs |

## 4. HTTP matrix results

| Test | Session | Target | Expected | Got | Result |
| --- | --- | --- | --- | --- | --- |
| A1-01 | Actor A | Profile A | 200 | 200, `ok: true`, `value: []` | **PASS** |
| A1-02 | Actor B | Profile B | 200 | 200, `ok: true`, `value: []` | **PASS** |
| A1-03 | Actor A | Profile B | 403 `PROFILE_FORBIDDEN` | 403, `PROFILE_FORBIDDEN` | **PASS** |
| A1-04 | Actor B | Profile A | 403 `PROFILE_FORBIDDEN` | 403, `PROFILE_FORBIDDEN` | **PASS** |
| A1-05 | Anonymous | Profile A | 401 `UNAUTHENTICATED` | 401, `UNAUTHENTICATED`, no session cookie | **PASS** |

Cross denials returned no release arrays. Allowed calls returned empty arrays (no DRAFT/PUBLISHED rows created).

## 5. Integrity

| Check | Result |
| --- | --- |
| `MusicRelease` count before → after requests | 0 → 0 |
| `MediaAsset` count before → after requests | 24 → 24 (pre-existing; unchanged) |
| DRAFT / publish / R2 | Not used |
| Secrets in logs | Tokens not printed; evidence uses fingerprints only in G5-A pattern; A1 results omit token values |

## 6. Fixtures and cleanup

Synthetic actors/profiles under `moc:actor:g5a-*` / `profile-g5a-*` for this run.

| Cleanup | Count |
| --- | --- |
| sessionsRevoked | 2 |
| bindingsDeleted | 2 |
| profilesDeleted | 2 |
| actorsDeleted | 2 |
| Post-cleanup `g5a-%` actors/profiles | 0 / 0 |
| cleanupVerified | **true** |

## 7. Files modified / added

| Path | Change |
| --- | --- |
| `scripts/pilot/g5a-lib.mjs` | Added `fetchJson` on Chrome CDP context (status + JSON) |
| `scripts/pilot/g5a1-run.mjs` | **Added** — G5-A1 orchestrator |
| This evidence file | **Added** |
| Hub indexes | Registration |

No Prisma, migration, `publishActivation`, or application route logic changes.

## 8. Commands

```bash
npx next dev -H 127.0.0.1 -p 3000
node scripts/pilot/g5a1-run.mjs
```

## 9. Residual risks

1. Seeded sessions still do not prove Privy UI login (unchanged D-G5-01 residual).
2. Next DEV was started for this gate; operators should ensure it is not left with publish flags (none were set).
3. Pre-existing `MediaAsset` rows (24) on DEV were untouched; not part of G5-A1 fixtures.

## 10. Explicit non-authorizations

G5-B · G5-C · G5-D · G6 · HTTP publish · R2 upload · DRAFT/publish · commerce · C-BIND/1 · production · commit/push/merge/deploy

## STOP

**AWAIT CTO REVIEW.**  
`MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS` does not authorize G5-B and does not accept G5.  
Historical **`MOC_PILOT_002C_D6_G5_A_HARNESS_PASS`** remains valid.
