# MOC-PILOT-002C — D6-G5-A harness evidence

| Field | Value |
|-------|-------|
| **Purpose** | Evidence for G5-A Harness & Identity Isolation (G5-01…04 + symmetric denials). |
| **Dependencies** | [G5 incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) · [G5 technical scope](./MOC-PILOT-002C-D6-G5-TECHNICAL-SCOPE.md) · [G5 test matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) · [G4 acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G5_A_HARNESS_PASS`** |
| **Owner** | Architecture / QA / Application Security |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [G5-A1 AuthZ](./MOC-PILOT-002C-D6-G5-A1-AUTHZ-EVIDENCE.md) · [G1 evidence](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) · [Hub](../README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G5_A_HARNESS_PASS`**

This is a **technical** gate marker for G5-A only. It does **not** authorize G5-B, G5-C, G5-D, or G6. It does **not** accept G5.

## 1. Human authorization

| Item | Value |
| --- | --- |
| Decision date | 2026-11-10 (Chile) |
| Marker | **`MOC_PILOT_002C_D6_G5_A_IMPLEMENTATION_AUTHORIZED`** |
| Scope | G5-A only — harness & identity isolation |
| G4 | Remains **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`** |

## 2. Preflight

| Check | Result |
| --- | --- |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d5` (`71b49d547809169c938ac7b70a6e754c707fcbc0`) |
| Working tree | Pre-existing local changes preserved (G1–G4 / docs). Not committed. |
| PostgreSQL | `127.0.0.1:5434` / `moc_pilot_identity` (container `moc-pilot-postgres`) |
| Production resources | Not used |
| `HTTP_PUBLISH_DEV_ACTIVATION` | **`false`** (`lib/domain/release/publishActivation.ts`) |
| R2 | Not required and not used for G5-A |
| Reusable browser scripts | `scripts/pilot/browser-cors-upload.mjs`, `browser-g3-playback.mjs`, `seed-cors-harness-session.mjs` (patterns reused) |
| Playwright npm package | **Absent** from `node_modules` / not a project dependency |
| Chromium | System **`/usr/bin/google-chrome-stable`** via CDP; `ws` already in the tree |

## 3. Files added (this gate)

| Path | Role |
| --- | --- |
| `scripts/pilot/g5a-lib.mjs` | DB guard, seed/cleanup, Chrome CDP dual contexts, admin evaluate mirror |
| `scripts/pilot/g5a-run.mjs` | Authorized G5-A orchestrator (G5-01…04 + symmetric) |
| `scripts/pilot/g5a-cleanup.mjs` | Recovery cleanup from run manifest |
| This evidence file | Results |

No application, Prisma, migration, package.json, or activation changes.

## 4. Commands executed

```bash
node scripts/pilot/g5a-run.mjs
```

Successful run id: **`g5a-1794336691507-80c3cf`**  
Artifacts: `/tmp/moc-g5a-runs/g5a-1794336691507-80c3cf/{manifest.json,results.json}`  
`secrets.json` wiped after cleanup.

## 5. Case results

| Case | Result | Notes |
| --- | --- | --- |
| G5-01 | **PASS** | Actor A administers Profile A |
| G5-02 | **PASS** | Actor B → Profile A → `PROFILE_FORBIDDEN` |
| G5-03 | **PASS** | Anonymous session + admin → `UNAUTHENTICATED` |
| G5-04 | **PASS** | Two Chrome user-data contexts; distinct `sessionFp`; cookie name `moc_actor_session` only |
| SYM-B-owns-B | **PASS** | Actor B administers Profile B |
| SYM-A-denied-B | **PASS** | Actor A → Profile B → `PROFILE_FORBIDDEN` |

G5-05 and later were **not** executed.

## 6. Dual-context evidence (no secrets)

From run `g5a-1794336691507-80c3cf`:

| Context | Cookie names | sessionFp (SHA-256 prefix) |
| --- | --- | --- |
| A | `moc_actor_session` | `37726a6312c8` |
| B | `moc_actor_session` | `9918b534259f` |

Fingerprints differ. Full tokens were never printed to the console or evidence.

## 7. HTTP publish

`HTTP_PUBLISH_DEV_ACTIVATION = false` before and after the run. G5-20 remains **`DEFERRED_BY_CTO`**.

## 8. Inventory and cleanup

| Item | Value |
| --- | --- |
| Fixture pattern | `moc:actor:g5a-{a\|b}-<run>` / `profile-g5a-{a\|b}-<run>` |
| Cleanup report | sessionsRevoked 2 · bindingsDeleted 2 · profilesDeleted 2 · actorsDeleted 2 |
| Post-cleanup DB counts (`g5a-%`) | actors 0 · profiles 0 · sessions 0 |
| Cleanup verified | **true** |

## 9. Residual risks

1. Seeded synthetic sessions do **not** prove complete Privy UI login (accepted under D-G5-01).
2. Playwright package was unavailable; G5-A used system Chrome + CDP instead of `import { chromium } from "playwright"`. Behavior matches dual isolated contexts; script shape differs from G2/G3 imports.
3. `evaluateProfileAdmin` in the harness mirrors `lib/auth/requireProfileAdmin.ts` (not a runtime import of the TS module).
4. Pre-existing dirty worktree from prior gates remains uncommitted.

## 10. Regressions

No full `npm test` re-run was required or authorized for G5-A. Authority logic reuses the G1 evaluation contract under new dual fixtures. No app code changed.

## 11. Explicit non-authorizations

G5-B · G5-C · G5-D · G6 · HTTP publish · R2 media · checkout/deposits/Fan/mint · C-BIND/1 · Prisma/migrations · production · commit/push/merge/deploy

## STOP

**AWAIT CTO REVIEW.**  
`MOC_PILOT_002C_D6_G5_A_HARNESS_PASS` does not authorize G5-B and does not accept G5.
