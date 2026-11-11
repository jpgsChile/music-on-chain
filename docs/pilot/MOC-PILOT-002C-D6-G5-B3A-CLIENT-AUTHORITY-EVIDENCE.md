# MOC-PILOT-002C — D6-G5-B3A Client Authority Evidence

| Field | Value |
|-------|-------|
| **Purpose** | Evidence for authorized B3A implementation: explicit `CLIENT_AUTHORITY_REJECTED` on DRAFT POST/PATCH; shared helper; G5-14 re-verification. |
| **Dependencies** | [G5 incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) · [G5-B1+B3 evidence](./MOC-PILOT-002C-D6-G5-B1-B3-EVIDENCE.md) · [G5 test matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) · [G4-B8 remediation](./MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G5_B3A_TECHNICAL_PASS`** · **G5-14 = PASS** |
| **Owner** | Architecture / Application Security / QA |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [G5-A](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md) · [G5-A1](./MOC-PILOT-002C-D6-G5-A1-AUTHZ-EVIDENCE.md) · [Hub](../README.md) · [Pilot hub](./README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G5-B3A-CLIENT-AUTHORITY-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G5_B3A_TECHNICAL_PASS`**

**G5-14 = PASS** (separate closure of the G5-14 GAP from B1+B3).

Does **not** emit `MOC_PILOT_002C_D6_G5_B_MULTIARTIST_PASS`.  
Does **not** authorize B2, B4, B5, G5-C, G5-D, or G6.  
Does **not** retroactively change **`MOC_PILOT_002C_D6_G5_B1_B3_PARTIAL`**.

Preserved: `MOC_PILOT_002C_D6_G4_ACCEPTED_DEV` · `MOC_PILOT_002C_D6_G5_A_HARNESS_PASS` · `MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS` · `MOC_PILOT_002C_D6_G5_B1_B3_PARTIAL`.

---

## 1. CTO authorization marker

| Item | Value |
| --- | --- |
| Date | 2026-11-10 |
| Marker | **`MOC_PILOT_002C_D6_G5_B3A_IMPLEMENTATION_AUTHORIZED`** |
| Scope | G5-B3A only — shared helper, Auth-first POST/PATCH reject, versions helper reuse, regressions, G5-14 re-verify |

---

## 2. Preflight findings

| Item | Result |
| --- | --- |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d5` |
| Working tree | Pre-existing dirty tree preserved (unrelated Studio/docs edits untouched except authorized B3A files + hubs) |
| G5-14 prior | **GAP** — POST/PATCH ignored forged authority (200 DRAFT) per B1+B3 |
| POST handler | Auth via `requireProfileAdmin` already present; lacked explicit authority reject |
| PATCH handler | Same Auth-first shape; lacked explicit authority reject |
| Versions handler | Already rejected seven fields with local `CLIENT_AUTHORITY_FIELDS` + `key in body` before AuthZ |
| Seven reserved fields | `actorRef`, `version`, `supersedesReleaseId`, `status`, `tokenId`, `publishedAt`, `artistProfileIdOwner` |
| Studio callers | `lib/upload/useSongUploadWizard.ts` — top-level body omits reserved fields; sends nested `tracks[].version` |
| `HTTP_PUBLISH_DEV_ACTIVATION` | **`false`** |
| Test config | Vitest + `openIsolatedPrisma` (PGlite) for handler regressions; live harness against `127.0.0.1:5434` / `moc_pilot_identity` |

No material conflict with the approved design. Versions validation order preserved (authority → selector → idempotency → AuthZ → domain).

---

## 3. Files modified

| Path | Change |
| --- | --- |
| `lib/domain/release/clientAuthority.ts` | **New** — seven fields + `hasClientAuthorityFields` (`Object.hasOwn`, top-level only) |
| `app/api/releases/route.ts` | Auth-first then `CLIENT_AUTHORITY_REJECTED` before media/business/idempotency/create |
| `app/api/releases/[id]/route.ts` | Auth-first then reject before media/mutation |
| `app/api/releases/[id]/versions/route.ts` | Reuse helper; **order unchanged** |
| `lib/domain/release/clientAuthority.test.ts` | **New** — unit helper tests |
| `lib/domain/release/clientAuthority.http.postgres.test.ts` | **New** — authorized regression matrix via route handlers |
| `scripts/pilot/g5b3a-run.mjs` | **New** — live DEV G5-14 re-verification + cleanup |
| `docs/pilot/MOC-PILOT-002C-D6-G5-B3A-CLIENT-AUTHORITY-EVIDENCE.md` | This evidence |
| `docs/pilot/README.md` · `docs/README.md` · incremental plan | Hub registration / G5-14 note |

---

## 4. Exact reserved-field policy

```typescript
export const RELEASE_CLIENT_AUTHORITY_FIELDS = [
  "actorRef",
  "version",
  "supersedesReleaseId",
  "status",
  "tokenId",
  "publishedAt",
  "artistProfileIdOwner",
] as const;
```

- Inspect **top-level own properties only** (`Object.hasOwn`).
- Reject on **key presence**, any value (`null` / `false` / `0` / `""` / non-empty).
- **No** recursive nested inspection.
- **No** blanket unknown-field rejection.
- **Not** authority: `artistProfileId` (resource selector + AuthZ).
- **Not** rejected: `tracks[].version`, `collaborators[].actorRef`.

---

## 5. Auth-first POST/PATCH implementation

### POST `/api/releases`

1. Parse JSON / require `artistProfileId`.
2. `requireProfileAdmin` (401 / 403 / 404 preserved).
3. `hasClientAuthorityFields` → **400** `{ ok: false, error: "CLIENT_AUTHORITY_REJECTED" }`.
4. Existing media-ref, idempotency, DRAFT create.
5. Existing success contract.

Session-derived `actorRef`; server `DRAFT` / version init unchanged. No DB mutation before step 3.

### PATCH `/api/releases/:id`

1. Parse JSON / resolve `artistProfileId`.
2. `requireProfileAdmin`.
3. Authority reject (same 400).
4. Existing get / PUBLISHED immutability / editable allowlist / update.

Cross-profile denial remains 403/404 **before** authority reject when AuthZ fails — no `CLIENT_AUTHORITY_REJECTED` disclosure for foreign profiles.

---

## 6. Versions compatibility

| Check | Result |
| --- | --- |
| Helper reuse | Yes — local array removed |
| Validation order | Unchanged (authority before AuthZ) |
| HTTP status / error shape | Unchanged `400 CLIENT_AUTHORITY_REJECTED` |
| G4-B8 successor HTTP test | **PASS** |
| Successor logic / G4 invariants | Untouched |

`Object.hasOwn` vs prior `key in body` is equivalent for the seven reserved keys on plain JSON bodies.

---

## 7. Regression matrix and results

### Vitest (actual route handlers + PGlite)

Command:

```bash
MOC_SETTLEMENT_ADAPTER=mock npx vitest run \
  lib/domain/release/clientAuthority.test.ts \
  lib/domain/release/clientAuthority.http.postgres.test.ts \
  lib/domain/release/successor.http.postgres.test.ts \
  lib/domain/release/releases.http.postgres.test.ts
```

| # | Case | Result |
| --- | --- | --- |
| 1 | Valid POST DRAFT | PASS |
| 2 | Valid PATCH DRAFT | PASS |
| 3 | POST idempotency / replay | PASS |
| 4 | Nested `tracks[].version` | PASS |
| 5 | Nested `collaborators[].actorRef` | PASS |
| 6–7 | Each of 7 fields POST + PATCH → 400 | PASS |
| 8 | Multiple reserved → 400 | PASS |
| 9–12 | `null` / `false` / `0` / `""` → 400 | PASS |
| 13 | Anonymous → 401 | PASS |
| 14 | Cross-profile → 403/404 | PASS |
| 15 | Rejected POST: no new release/work | PASS |
| 16 | Rejected PATCH: row unchanged | PASS |
| 17 | Clean POST after reject | PASS |
| 18 | Versions authority unchanged | PASS |
| 19 | HTTP publish disabled | PASS |

**12/12** tests across the four files passed.

### Live DEV harness

`node scripts/pilot/g5b3a-run.mjs` → marker **`MOC_PILOT_002C_D6_G5_B3A_TECHNICAL_PASS`** (see §8).

---

## 8. G5-14 re-verification

| Item | Value |
| --- | --- |
| Run id | **`g5b3a-1794339118044-b670b3`** |
| Artifacts | `/tmp/moc-g5a-runs/g5b3a-1794339118044-b670b3/results.json` |
| App | `http://127.0.0.1:3000` (started for run; torn down after) |
| DB | `127.0.0.1:5434` / `moc_pilot_identity` |

For **each** of the seven reserved fields on authorized POST and PATCH:

| Assertion | Observed |
| --- | --- |
| HTTP status | **400** |
| Error code | **`CLIENT_AUTHORITY_REJECTED`** |
| DB mutation on reject | **None** (release/work counts stable; clean DRAFT title unchanged) |
| Positive path | Valid POST DRAFT **200**; nested `tracks[].version` **200**; clean POST after reject **200** |

**Disposition: G5-14 = PASS.**

---

## 9. Database before/after counts (live run)

| Metric | Before | After requests (pre-cleanup) | Residual (post-cleanup) |
| --- | --- | --- | --- |
| Global releases | 0 | 3 | — |
| Global works | 0 | 3 | — |
| Global media | 24 | 24 (unchanged) | — |
| Run-owned releases | — | — | **0** |
| Run-owned works | — | — | **0** |
| Run-owned profiles | — | — | **0** |
| Run-owned sessions | — | — | **0** |

---

## 10. Fixture cleanup attestation

| Item | Result |
| --- | --- |
| Scope | Only `moc:actor:g5b3a-*` run pair |
| Deleted | 3 releases, 3 works, 2 profiles, 2 sessions, 2 bindings, 2 actors |
| Residuals | **Zero** run-owned |
| Pre-existing media | Preserved (24 unchanged) |
| Incomplete cleanup | **None** |

---

## 11. HTTP publish OFF verification

| Check | Result |
| --- | --- |
| Source constant | `HTTP_PUBLISH_DEV_ACTIVATION = false` |
| Live POST `.../publish` | **403** `PUBLISH_HTTP_INACTIVE` |
| Vitest publish probe | **403** `PUBLISH_HTTP_INACTIVE` |

---

## 12. Commands executed

```bash
git branch --show-current && git rev-parse --short HEAD
rg -n "HTTP_PUBLISH_DEV_ACTIVATION: boolean = false" lib/domain/release/publishActivation.ts
MOC_SETTLEMENT_ADAPTER=mock npx vitest run \
  lib/domain/release/clientAuthority.test.ts \
  lib/domain/release/clientAuthority.http.postgres.test.ts \
  lib/domain/release/successor.http.postgres.test.ts \
  lib/domain/release/releases.http.postgres.test.ts
npx next dev -H 127.0.0.1 -p 3000   # temporary; torn down
node scripts/pilot/g5b3a-run.mjs
npm run docs:validate
git diff --check
```

No commit. No push. No deploy. No new npm dependencies.

---

## 13. Residual risks

| Risk | Note |
| --- | --- |
| Versions vs DRAFT order | Versions still rejects authority **before** AuthZ (intentional preserve). DRAFT uses Auth-first. Documented asymmetry. |
| Unknown non-authority fields | Still ignored/allowlisted as before — not in B3A scope. |
| Full G5-B | Still incomplete without B2/B4/B5. |

---

## 14. Final technical disposition

| Item | Value |
| --- | --- |
| Marker | **`MOC_PILOT_002C_D6_G5_B3A_TECHNICAL_PASS`** |
| G5-14 | **PASS** |
| G5-B acceptance | **Not claimed** |
| Next | **STOP — AWAIT CTO REVIEW** |
