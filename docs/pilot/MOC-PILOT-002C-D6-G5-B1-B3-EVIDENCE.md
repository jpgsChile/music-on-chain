# MOC-PILOT-002C — D6-G5-B1+B3 evidence

| Field | Value |
|-------|-------|
| **Purpose** | Evidence for authorized B1 dual onboarding (G5-05) and B3 dual DRAFT HTTP (G5-11, G5-12, G5-14). |
| **Dependencies** | [G5 incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) · [G5-A](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md) · [G5-A1](./MOC-PILOT-002C-D6-G5-A1-AUTHZ-EVIDENCE.md) · [G5 test matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G5_B1_B3_PARTIAL`** |
| **Owner** | Architecture / QA |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [G4 acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) · [Hub](../README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G5-B1-B3-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G5_B1_B3_PARTIAL`**

G5-05, G5-11 and G5-12 **PASS**. G5-14 remains **`GAP`** (explicit `CLIENT_AUTHORITY_REJECTED` not implemented on DRAFT POST/PATCH).

Does **not** emit `MOC_PILOT_002C_D6_G5_B_MULTIARTIST_PASS`.  
Does **not** authorize B2, B4, B5, G5-C, G5-D, or G6.

Preserved: `MOC_PILOT_002C_D6_G4_ACCEPTED_DEV` · `MOC_PILOT_002C_D6_G5_A_HARNESS_PASS` · `MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS`.

## 1. Human authorization

| Item | Value |
| --- | --- |
| Date | 2026-11-10 |
| Marker | **`MOC_PILOT_002C_D6_G5_B1_B3_IMPLEMENTATION_AUTHORIZED`** |
| Scope | B1+B3 only — no media/R2, no browser catalog B4 |

## 2. Run and preflight

| Item | Value |
| --- | --- |
| Run id | **`g5b13-1794338223442-2dfd4b`** |
| Branch | `feature/moc-pilot-002a` @ `71b49d5` |
| Working tree | Pre-existing dirty tree preserved |
| PostgreSQL | `127.0.0.1:5434` / `moc_pilot_identity` |
| Next DEV | `http://127.0.0.1:3000` (started for this run; torn down after) |
| `HTTP_PUBLISH_DEV_ACTIVATION` | **`false`** |
| R2 | **Not used** |
| Artifacts | `/tmp/moc-g5a-runs/g5b13-1794338223442-2dfd4b/` |

## 3. DRAFT without READY media

| Proof | Result |
| --- | --- |
| `assertMediaOwnedByProfile` | Returns immediately when `mediaAssetId` is null/undefined (`draftService.ts`) |
| HTTP create body | `tracks: [{ title }]` with no `masterMediaAssetId` / `previewMediaAssetId` |
| Observed | DRAFT created; track media ids null; `MediaAsset` count unchanged (24→24) |
| R2 | Not contacted |

## 4. Production routes exercised

- `PUT /api/artist/profile` — onboarding (`requireActorSession` + `upsertProfile`)
- `GET /api/releases?artistProfileId=` — Chrome/CDP + cookie (`requireProfileAdmin`)
- `POST /api/releases` — DRAFT create / idempotency
- `GET /api/releases/:id` — cross-profile read
- `PATCH /api/releases/:id` — cross-profile modify + G5-14 probe

## 5. Case results

| Case | Result | Notes |
| --- | --- | --- |
| G5-05 | **PASS** | Dual PUT onboarding; ownership correct; anon 401; Chrome cross-list 403 `PROFILE_FORBIDDEN`; no CLEAVER |
| G5-11 | **PASS** | Actor A DRAFT; replay `idempotent: true`; same id; no media |
| G5-12 | **PASS** | Actor B independent DRAFT/work; cross GET 404; foreign profile 403; PATCH foreign 404; anon 401 |
| G5-14 | **GAP** | See §6 — **not PASS** |

## 6. G5-14 criterion vs observed behavior

**Matrix criterion:** explicit `CLIENT_AUTHORITY_REJECTED` (400) when client sends authority fields on DRAFT POST/PATCH (and versions).

**Observed on DRAFT POST/PATCH (this run):**

| Call | Status | `CLIENT_AUTHORITY_REJECTED`? | Server outcome |
| --- | --- | --- | --- |
| POST with `actorRef`/`status`/`tokenId`/`version`/`supersedesReleaseId`/`publishedAt` | 200 | **No** | Row stays `DRAFT`; `actorRef` = session actor; `version` = 1; `tokenId` null |
| PATCH with same forged fields | 200 | **No** | Title updates; status remains `DRAFT`; forged fields not applied |

**Versions route** implements explicit rejection but was **not** executed (out of B1+B3 / reserved for G5-C).

**Disposition:** `GAP`. Requires a **separate CTO decision** (accept ignore-as-server-authoritative, or authorize an application change to reject explicitly). G5-14 is **not** labeled PASS.

## 7. Inventory and cleanup

| Metric | Value |
| --- | --- |
| Releases before → after requests | 0 → 3 (A, B, authority-probe) |
| MediaAsset | 24 → 24 |
| Cleanup | releases 3 · works 3 · profiles 2 · sessions 2 · bindings 2 · actors 2 |
| Residual run-owned | **0** |
| cleanupVerified | **true** |

## 8. Files changed

| Path | Change |
| --- | --- |
| `scripts/pilot/g5b13-run.mjs` | **Added** — B1+B3 orchestrator |
| `scripts/pilot/g5a-lib.mjs` | `fetchJson` accepts method/body |
| This evidence + hub indexes | Registration |

No application behavior, Prisma, migration, or dependency changes.

## 9. Commands

```bash
npx next dev -H 127.0.0.1 -p 3000
node scripts/pilot/g5b13-run.mjs
```

## 10. Residual risks / blockers

1. **G5-14 GAP** — blocks full `TECHNICAL_PASS` for B1+B3 until CTO decides.
2. Seeded sessions still ≠ Privy UI login.
3. B2 media/R2, B4 browser catalog, B5 closure — not authorized.
4. Pre-existing dirty worktree remains.

## STOP

**AWAIT CTO REVIEW.**  
Do not start B2, B4, or B5. Partial result does not accept G5-B.
