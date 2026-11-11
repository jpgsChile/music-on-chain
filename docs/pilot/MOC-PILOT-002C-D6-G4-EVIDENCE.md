# MOC-PILOT-002C — D6-G4 final verification

| Field | Value |
|-------|-------|
| **Purpose** | Consolidate G4-A through G4-B6B and record whether the thirteen G4 acceptance criteria are demonstrated. |
| **Dependencies** | [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [G4-B6B](./MOC-PILOT-002C-D6-G4-B6B-LIVE-HTTP-EVIDENCE.md) |
| **Status** | Historical B7 marker **`G4_BLOCKED`**. Gate later **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`** — [acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) |
| **Owner** | Architecture / Application Security |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [G4-A](./MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md) · [CTO acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) · [G4-B8A](./MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_BLOCKED`**

This marker is the B7 result. [B8](./MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md) later closed G-1 and G-2. [B8A](./MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md) added the unique index. After that evidence, the CTO accepted the gate for DEV: **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`** ([acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md)). HTTP publish stays inactive. G5 and G6 stay unauthorized.

## 1. Scope of this pass

Branch `feature/moc-pilot-002a`, HEAD `71b49d5`. Worktree remains uncommitted. Checked on 2026-11-05:

- `HTTP_PUBLISH_DEV_ACTIVATION` is `false`.
- Next DEV on `127.0.0.1:3000` (pid 511869) has `NODE_ENV=development` and no `MOC_HTTP_PUBLISH_DEV`.
- `.env.local` has no `MOC_HTTP_PUBLISH_DEV` assignment.
- Domain decisions `D_G4_DECISION_STATUS = "ACCEPTED"` in `publishPolicy.ts`.
- `npx tsc --noEmit` exit 0. `npx prisma validate` valid.

D-G4-01…07 were accepted for DEV on 2026-11-05. That decision, by itself, did not close G4. The gate acceptance came later, after B8A, in [CTO acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md).

## 2. Decision trace

| Decision | Implementation observed | Evidence |
| --- | --- | --- |
| D-G4-01 MASTER READY | Policy denies missing or not-READY MASTER | `publishPolicy.test.ts`; activation HTTP cases 2–7 |
| D-G4-02 PREVIEW READY | Same for PREVIEW | same |
| D-G4-03 Individual consent | Durable `ParticipationConsentRecord`; admin proxy denied; invite issued ≠ accepted | `consentService.postgres.test.ts`, `consentReconcile.test.ts` |
| D-G4-04 Exact 10_000 bps | Non-exact float rejected; sum must be 10_000 | `bpsExact.test.ts`, `publishPolicy.test.ts` |
| D-G4-05 Immutability | PATCH of PUBLISHED returns `PUBLISHED_IMMUTABLE` | `releases.http.postgres.test.ts`, `draftService.postgres.test.ts` |
| D-G4-05 New version | Schema self-FK only. See gap G-1 | `g4b1.schema.postgres.test.ts` |
| D-G4-06 Historical preserve | Legacy PUBLISHED without profile is not rewritten; ambiguous profile is not assigned | `publishService.postgres.test.ts` case 15; HTTP cases 16–18 |
| D-G4-07 DRAFT before mint | Wizard save does not call `mintSongNFT`. Publish does not set `tokenId` | `useSongUploadWizard.ts`; B6B live HTTP |

`mintSongNFT` and `savePublishedRelease` have no callers outside their own modules.

## 3. Acceptance matrix

| # | Criterion | Result | Proof |
| --- | --- | --- | --- |
| 1 | Create → DRAFT, idempotent, no commercial unlock | **Demonstrated** | `draftService.postgres.test.ts`; `releases.http.postgres.test.ts` cases 1–4; deposits/checkout assertions in B6/B6A/B6B |
| 2 | Publish without READY MASTER denied | **Demonstrated** | Policy case 1; service revalidation; activation HTTP 422 |
| 3 | Publish without READY PREVIEW denied | **Demonstrated** | Policy case 2; activation HTTP 422 |
| 4 | Σ bps ≠ 10_000 or non-exact float denied | **Demonstrated** | Policy cases 5–8; `bpsExact.test.ts` |
| 5 | Publish without per-participant consent denied | **Demonstrated** | Policy cases 9–11; consent service cases 6–13; service case 17 |
| 6 | Duplicate create / publish idempotent | **Demonstrated** | DRAFT replay; service replay; B6B second POST `idempotent: true`, one row |
| 7 | PATCH PUBLISHED denied; changes via new version | **Gap G-1** | Deny path demonstrated (`PUBLISHED_IMMUTABLE`). Successor DRAFT is not an API |
| 8 | Historical PUBLISHED preserved; selective backfill | **Demonstrated** | Schema backfill test; HTTP cases 16–18; service case 15 |
| 9 | No mint before DRAFT; mint off critical path | **Demonstrated** | Wizard contract test; B6B `tokenId` null; no mint call in `publishRelease` |
| 10 | No `blob:` / `data:` durable audio refs | **Demonstrated** | `releaseHttp.ts`; HTTP cases 9 and 11–14 |
| 11 | MASTER not anonymously public; no permanent master URL | **Demonstrated** | Client sanitizer strips `storageKey`; B6B read grant was presigned; response had no R2 host |
| 12 | Cross-profile / unauthenticated denied | **Demonstrated** | HTTP 401 on create; foreign profile 404 on publish (B6B and activation case) |
| 13 | G1–G3 green; Fan / checkout / deposits locked | **Demonstrated for that sentence** | G1–G3 and G4 packs passed inside `npm test`. Commerce flags stayed false. Full-suite gap G-2 is separate |

Concurrency already recorded: B6 two Prisma clients, one `PUBLISHED` row; B6B two HTTP posts, one transition. Not re-executed here. HTTP was not turned back on.

## 4. Gaps that block G4

### G-1 — No successor version command

`MusicRelease.version` and `supersedesReleaseId` exist. `g4b1.schema.postgres.test.ts` can insert a second row that points at a prior PUBLISHED row without changing that row.

`createDraftRelease` and `updateDraftRelease` do not accept `supersedesReleaseId`. `POST /api/releases` and `PATCH /api/releases/:id` do not create a new release version. Track `version` in the draft payload is a track label, not the release version.

D-G4-05 requires edits of a published release to be a new DRAFT version. The deny half is in place. The write half is not.

### G-2 — Full `npm test` is not green

Run outside the sandbox on 2026-11-05:

| Result | Count |
| --- | --- |
| Test files passed | 105 |
| Test files failed | 2 |
| Test files skipped | 2 |
| Tests passed | 593 |
| Tests failed | 1 |
| Tests skipped | 28 |

`lib/domain/payments/sepolia/sepolia.readiness.test.ts` expects `readMigrationReadiness().pilotCheckoutIsLast === true`. The migration directory now ends at `20261105180000_g4_b5_participation_consent`, after `20261101230000_media_asset` and `20261105120000_g4_b1_release_draft_foundation`. `sharedApplyPermitted` remains `false`, and the activation manifest still marks shared database migration and checkout `BLOCKED`. The assertion that checkout is the last migration is false.

`lib/domain/payments/simulation/simulation.postgres.test.ts` aborted in `beforeAll` with `SIMULATION_DATABASE_FORBIDDEN`. `assertSimulationTarget` refuses a process `DATABASE_URL` whose database is not the ephemeral `moc_p<digits>` name. This workstation loads the DEV identity database URL. The guard behaved as written. The suite did not reach its assertions.

G1–G3 media tests and the G4 policy/HTTP/consent packs in that same run passed. Live B6/B6B files stayed skipped because their env gates were unset.

## 5. Inherited writers

No route under `app/api` assigns `status: "PUBLISHED"`. The HTTP publish route calls `publishRelease` only after `isHttpPublishEndpointEnabled()`.

These writers still persist `PUBLISHED` without `evaluatePublishPolicy`:

| Writer | Reachable from HTTP | Note |
| --- | --- | --- |
| `publishRelease` | Only when the HTTP gate is on | Policy + row lock + single `updateMany` where status is DRAFT |
| `persistMusicRelease` | No current `app/` caller | Used by in-process economics and pilot tests. Comment records the bypass |
| `scripts/hackathon-rc/seed-certified-proof.ts` | No | Script can insert PUBLISHED |

`lib/release/storage.ts` writes only to `localStorage` and has no importers.

## 6. Commercial isolation

Publish does not create a token, a checkout order, a deposit, or a Fan grant. `assessUsdcDepositPolicy` stays `depositsEnabled: false`. `evaluateSepoliaActivation` stays `accessGranted: false` even when a declarative checkout flag is set. B6B compared checkout-order and economic-revenue counts before and after the live publish; they did not change.

## 7. Historical document drift

Left as contemporaneous snapshots (not rewritten):

- G4-B1 through G4-B4 evidence still say D-G4-01…07 are **PROPOSED**. That was true when those files were written, before the 2026-11-05 acceptance.
- G4-B2 evidence says the public API was not wired yet. B3 later wired DRAFT HTTP.

At the close of this B7 file, G4 was **BLOCKED**. D-G4-01…07 were already ACCEPTED for DEV. The later human acceptance of the gate is [CTO acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md).

## 8. Residual risks if the gaps close later

1. No authenticated browser E2E of Artist Studio publish. G5 is the planned home for that and was not started.
2. `persistMusicRelease` can still mint a catalog row as PUBLISHED for in-process callers.
3. Re-enabling HTTP publish still requires the server constant and `MOC_HTTP_PUBLISH_DEV=1` together, and production still returns false first.
4. The DEV server on port 3000 is the process started after B6B, bound to `127.0.0.1`.

## 9. Validation commands

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0 |
| `npx prisma validate` | valid |
| `npm test` | 593 passed, 1 failed, 28 skipped; 2 files failed (section 4) |
| `npm run docs:validate` | 223 docs, 0 warnings |
| `git diff --check` | clean |
