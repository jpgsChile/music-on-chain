# MOC-PILOT-002C — D6-G5-B2 Private Media R2 Evidence

| Field | Value |
|-------|-------|
| **Purpose** | Evidence for authorized G5-B2 live DEV verification: dual-artist READY MASTER/PREVIEW (G5-06/07), cross-profile deny (G5-08), MASTER privacy (G5-09), exact-key cleanup. |
| **Dependencies** | [G5 incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) · [G5 test matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) · [G2 evidence](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) · [G3 evidence](./MOC-PILOT-002C-D6-G3-EVIDENCE.md) · [G5-A](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md) · [B3A](./MOC-PILOT-002C-D6-G5-B3A-CLIENT-AUTHORITY-EVIDENCE.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G5_B2_TECHNICAL_PASS`** |
| **Owner** | Architecture / Application Security / QA |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [G5-B1+B3](./MOC-PILOT-002C-D6-G5-B1-B3-EVIDENCE.md) · [R2 DEV setup](./MOC-PILOT-002C-D6-G2-R2-DEV-SETUP.md) · [Hub](../README.md) · [Pilot hub](./README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G5_B2_TECHNICAL_PASS`**

G5-06, G5-07, G5-08, G5-09 **PASS**. Exact-key R2 cleanup verified. Run-owned DB residuals **zero**. Pre-existing media intact (24→24).

Does **not** emit `MOC_PILOT_002C_D6_G5_B_MULTIARTIST_PASS`.  
Does **not** authorize G5-10, B4, B5, G5-C, G5-D, or G6.  
Does **not** change historical **`MOC_PILOT_002C_D6_G5_B1_B3_PARTIAL`**.

Preserved: `MOC_PILOT_002C_D6_G4_ACCEPTED_DEV` · `MOC_PILOT_002C_D6_G5_A_HARNESS_PASS` · `MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS` · `MOC_PILOT_002C_D6_G5_B1_B3_PARTIAL` · `MOC_PILOT_002C_D6_G5_B3A_TECHNICAL_PASS` · G5-14 PASS.

---

## 1. CTO authorization marker

| Item | Value |
| --- | --- |
| Date | 2026-11-10 |
| Marker | **`MOC_PILOT_002C_D6_G5_B2_IMPLEMENTATION_AUTHORIZED`** |
| Scope | G5-06/07/08/09 only — Node-side presigned PUT; no browser/CORS (G5-10 excluded) |

---

## 2. Preflight findings

| Check | Result |
| --- | --- |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d5` |
| Dirty tree | Pre-existing dirty worktree preserved; only B2 harness/docs/hubs added |
| `HTTP_PUBLISH_DEV_ACTIVATION` | **`false`** |
| PostgreSQL | `127.0.0.1:5434` / `moc_pilot_identity` |
| R2 bucket | **`moc-media-dev`** |
| R2 endpoint host | `*.r2.cloudflarestorage.com` (DEV account) |
| Credentials | Present server-side (values not logged) |
| Fail-closed | Empty env → missing config (not ok) |
| Key inventory | Via `MediaAsset.storageKey` after intent |
| Cleanup capability | `DeleteObject` + Head absence on exact keys |
| Production | Not selected |

---

## 3. Branch / dirty-tree preservation

Unrelated Studio/economics/i18n edits were not modified for B2. New/authorized paths only under `scripts/pilot/g5b2-*.mjs` and pilot evidence/hubs.

---

## 4. Confirmed DEV targets (no secrets)

| Target | Value |
| --- | --- |
| App | `http://127.0.0.1:3000` (temporary Next; torn down) |
| DB | `127.0.0.1:5434` / `moc_pilot_identity` |
| R2 | Bucket `moc-media-dev`; path-style S3-compatible endpoint |
| Upload mode | Application-issued `presigned_put` → Node `fetch` PUT |
| Browser CORS | **Not executed** |

---

## 5. Harness files created

| Path | Role |
| --- | --- |
| `scripts/pilot/g5b2-run.mjs` | Full G5-06…09 run + inventory + cleanup |
| `scripts/pilot/g5b2-cleanup.mjs` | Recovery from `manifest.json` (exact keys only) |

Reuses `scripts/pilot/g5a-lib.mjs` (env, DB guard, Prisma, session helpers).

---

## 6. Synthetic fixture inventory (redacted)

| Run id | **`g5b2-1794339948507-d75743`** |
| Artifacts | `/tmp/moc-g5a-runs/g5b2-1794339948507-d75743/` |

| Role | Actor (suffix truncated) | Profile id (prefix) |
| --- | --- | --- |
| A | `moc:actor:g5b2-a-…-d08b` | `cmwb3odtb…` |
| B | `moc:actor:g5b2-b-…-d08b` | `cmwb3odu5…` |

| Asset | Kind | Owner | Key fingerprint | Status | SHA match |
| --- | --- | --- | --- | --- | --- |
| `ma_26a91b457…` | MASTER | A | `cf7d43de2ef5` | READY | yes |
| `ma_46d60770a…` | PREVIEW | A | `4f0e6ea9393a` | READY | yes |
| `ma_2e1dd435f…` | MASTER | B | `bdbbc9146729` | READY | yes |
| `ma_351ba7cc3…` | PREVIEW | B | `512e26a83c48` | READY | yes |

Key pattern preserved: `profiles/<profileId>/<kind>/<assetId>/v1/<nonce>` — four distinct keys.  
Tokens / cookies / presigned URLs **not** stored in evidence.

---

## 7. G5-06 / G5-07 / G5-08 / G5-09 results

| Case | Disposition |
| --- | --- |
| G5-06 | **PASS** — A MASTER + PREVIEW READY |
| G5-07 | **PASS** — B MASTER + PREVIEW READY; distinct keys |
| G5-08 | **PASS** — all cross/anon/forged probes |
| G5-09 | **PASS** — MASTER privacy + short-lived PREVIEW grant |

---

## 8. HTTP status / error-code matrix (G5-08)

| Probe | Status | Error |
| --- | ---: | --- |
| A intent on Profile B | 403 | `PROFILE_FORBIDDEN` |
| B intent on Profile A | 403 | `PROFILE_FORBIDDEN` |
| B complete A MASTER | 403 | `MEDIA_FORBIDDEN` |
| A complete B MASTER | 403 | `MEDIA_FORBIDDEN` |
| B playback A PREVIEW | 404 | `MEDIA_NOT_FOUND` |
| A playback B PREVIEW | 404 | `MEDIA_NOT_FOUND` |
| B DRAFT bind A MASTER | 403 | `MEDIA_CROSS_PROFILE` |
| Anon intent / complete / grant | 401 | `UNAUTHENTICATED` |
| Forged mediaAssetId complete | 404 | `MEDIA_NOT_FOUND` |

No denied response returned a presigned URL. A MASTER row unchanged after cross probes. Cross-bind left `masterMediaAssetId = null` on B’s DRAFT track.

---

## 9. Four READY assets and distinct keys

Confirmed: 4/4 READY; 4 unique `storageKey` values; ownership matches profile A/B respectively.

---

## 10. SHA-256 integrity

For each asset: declared (client) = verified (complete) = re-hashed GetObject bytes (authorized DEV GetObject). All four matched.

---

## 11. MASTER privacy and anonymous access (G5-09)

| Check | Result |
| --- | --- |
| PREVIEW playback policy on MASTER | 404 `MEDIA_NOT_FOUND`; no URL |
| Anonymous grant | 401; no URL |
| Anonymous GET exact MASTER object URL | **400** (not ok) |
| Authorized PREVIEW grant | 200; TTL ≈ **60s**; `Cache-Control: private, no-store` |
| DRAFT release JSON | No `storageKey`, no R2 host, no `X-Amz-*` |
| MediaAsset row | No signed URL persisted; `storageKey` is opaque object key |

---

## 12. Cross-profile denial evidence

See §8. Additionally: media state for A unchanged (`mediaUnchangedAfterCross: true`).

---

## 13. Exact-key cleanup evidence

| Step | Count |
| --- | ---: |
| R2 `DeleteObject` (exact keys) | 4 |
| Head absence verified | 4 |
| R2 residual | **0** |
| Releases / works / media / profiles / sessions / bindings / actors deleted | 2 / 2 / 4 / 2 / 2 / 2 / 2 |

Cleanup authority = inventaried `MediaAsset.storageKey` only. No prefix/wildcard delete. Plan prefix `dev-verify/g5/` **not** used.

---

## 14. Database before / after counts

| Metric | Before | After requests | Residual (post-cleanup) |
| --- | ---: | ---: | ---: |
| MediaAsset | 24 | 28 | **0** run-owned; global **24** |
| Actors | 11 | 13 | **0** run-owned |
| Profiles | 11 | 13 | **0** run-owned |
| Releases | 0 | 2 | **0** |

---

## 15. R2 object absence verification

All four run keys: deleted then Head → absent. No residual keys reported.

---

## 16. HTTP publish OFF

| Check | Result |
| --- | --- |
| Source constant | `false` |
| Live `POST .../publish` | **403** `PUBLISH_HTTP_INACTIVE` |

---

## 17. Commands executed

```bash
git branch --show-current && git rev-parse --short HEAD
# R2 HeadBucket / DB guard (no secret print)
npx next dev -H 127.0.0.1 -p 3000   # temporary
node scripts/pilot/g5b2-run.mjs
npm run docs:validate
git diff --check
# Next torn down
```

No commit. No push. No new dependencies. No Prisma migration. G5-10 not run.

---

## 18. Residual risks

| Risk | Note |
| --- | --- |
| Browser CORS / G5-10 | Still unverified in this package (explicitly excluded) |
| Historical soft-delete orphans | Outside this run; B2 used hard DB delete + R2 delete |
| AWS SDK Node 20 warning | Non-blocking deprecation notice |

---

## 19. Final technical disposition

| Item | Value |
| --- | --- |
| Marker | **`MOC_PILOT_002C_D6_G5_B2_TECHNICAL_PASS`** |
| G5-B acceptance | **Not claimed** |
| Next | **STOP — AWAIT CTO REVIEW** |
