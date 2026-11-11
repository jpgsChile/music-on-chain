# MOC-PILOT-002C — D6-G4-B1 evidence (Schema & DRAFT foundation)

| Field | Value |
|-------|-------|
| **Purpose** | Evidence for D6-G4-B1 additive schema evolution, controlled backfill, and transition-safety audit — without B2 publish policy. |
| **Dependencies** | [G4-A audit](./MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md) · [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [G2/G3 evidence](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_B1_PASS`** |
| **Owner** | Architecture / Backend / Domain |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [Media data model](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) · [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B1-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_B1_PASS`**

Emitted 2026-11-05 after additive DEV migration, schema/FK verification, controlled backfill dry-run (empty catalog), G4-B1 + G1–G3 regression packs, typecheck, and `docs:validate`.

**B2 not started.** No commit / push / merge / production deploy in this cycle.

Baseline: `feature/moc-pilot-002a` @ `71b49d547809169c938ac7b70a6e754c707fcbc0` + local G1–G3 / G4-A / UX-001 / B1 worktree.

| Criterion | Status |
| --- | --- |
| Pre-flight branch / HEAD / preserved prior work | **Pass** |
| Baseline G1–G3 before edits | **Pass** (34 tests) |
| Prisma validate + generate | **Pass** |
| DEV `migrate deploy` additive | **Pass** (`20261105120000_g4_b1_release_draft_foundation`) |
| Historical PUBLISHED rows intact | **Pass** (0 catalog rows; default change only) |
| Backfill dry-run | **Pass** (0 links; nothing rewritten) |
| B1 schema/FK/backfill tests | **Pass** (7) |
| Post G1–G3 + B1 pack | **Pass** (41) |
| `tsc --noEmit` | **Pass** |
| `docs:validate` | **Pass** |
| `git diff --check` | **Pass** |

## 1. Pre-flight

| Check | Result |
| --- | --- |
| Path | `/home/pablo/Pablo/MoC/moc-pilot-002a` |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d547809169c938ac7b70a6e754c707fcbc0` |
| Prior local work | G1–G3, G4-A, UX-001 preserved (uncommitted) |
| Baseline vitest (G1–G3 media/auth) | **34 passed** |

## 2. Decision baseline (B1 technical)

D-G4-01…07 are applied as **engineering baseline for B1 schema** while formal CTO log in the G4-B brief remains **`PROPOSED — CTO REVIEW`** (not ACCEPTED as product policy lock).

| ID | B1 application | Formal status |
| --- | --- | --- |
| D-G4-01 MASTER READY | Nullable `MusicTrack.masterMediaAssetId` FK ready for B2 gate | PROPOSED — CTO REVIEW |
| D-G4-02 PREVIEW READY | Nullable `MusicTrack.previewMediaAssetId` FK | PROPOSED — CTO REVIEW |
| D-G4-03 Consent per participant | No B1 policy code; residual documented | PROPOSED — CTO REVIEW |
| D-G4-04 Splits bps | `Participation.revenueShareBps Int?` + exact converter | PROPOSED — CTO REVIEW |
| D-G4-05 PUBLISHED immutable | `version` + `supersedesReleaseId` self-FK | PROPOSED — CTO REVIEW |
| D-G4-06 Legacy preserved | Default DRAFT only; selective backfill helpers | PROPOSED — CTO REVIEW |
| D-G4-07 Mint off critical path | No mint wiring in B1 | PROPOSED — CTO REVIEW |

Functional publish policy (B2) **not** implemented.

## 3. Schema diff (summary)

Additive only — no NOT NULL on existing populated columns.

**`MusicRelease`**

- `artistProfileId` TEXT NULL → FK `ArtistProfile`
- `coverMediaAssetId` TEXT NULL → FK `MediaAsset`
- `version` INT NOT NULL DEFAULT 1
- `supersedesReleaseId` TEXT NULL → self-FK
- `draftIdempotencyKey` / `publishIdempotencyKey` TEXT NULL + unique with `actorRef`
- `status` DEFAULT **`'DRAFT'`** (row values unchanged)
- indexes: `artistProfileId`, `status`, `supersedesReleaseId`

**`MusicTrack`**

- `masterMediaAssetId` / `previewMediaAssetId` TEXT NULL → FK `MediaAsset` (RESTRICT)

**`Participation`**

- `revenueShareBps` INT NULL
- unique `(releaseId, actorRef)` (NULL `actorRef` unconstrained under PG NULLS DISTINCT)

**`ArtistProfile` / `MediaAsset`**

- Reverse relations for releases / cover / track media

Migration: `prisma/migrations/20261105120000_g4_b1_release_draft_foundation/migration.sql`  
Rollback: `.../down.sql` (restores status default to `PUBLISHED`; drops additive columns/FKs).

## 4. Migration (DEV)

| Item | Observation |
| --- | --- |
| Database | `moc_pilot_identity` @ `127.0.0.1:5434` (PostgreSQL 16) |
| Command | `npx prisma migrate deploy` |
| Result | Applied `20261105120000_g4_b1_release_draft_foundation` |
| Status default verified | `'DRAFT'::text` |
| FKs verified | artistProfile, cover, supersedes, track master/preview |
| Production / Vercel | **Not modified** |

## 5. Backfill results

Helpers: `lib/domain/release/backfillG4B1.ts`, `lib/domain/release/bpsExact.ts`  
Operator: `node scripts/pilot/g4-b1-backfill.mjs` (dry-run default; `--apply` to write).

Rules:

- Link `artistProfileId` **only** when exactly one `ArtistProfile.actorRef` matches release `actorRef`.
- Never infer from wallet / artisticName / username.
- Fill `revenueShareBps` **only** when `exactPercentToBps` succeeds.
- Never rewrite `status`.

| Mode | DEV catalog |
| --- | --- |
| Dry-run 2026-11-05 | `releasesScanned: 0`, all counters 0 |
| Apply | **Not required** (empty set) |

PGlite unit coverage: unambiguous link + exact 100% → 10000 bps; orphan actor + non-exact 33.333 left untouched; status stays `PUBLISHED`.

## 6. Historical data verification

| Check | Result |
| --- | --- |
| DEV `MusicRelease` count | **0** |
| Status rewrite | **None** (default-only ALTER) |
| Destructive backfill | **None** |

## 7. Writer / transition-safety audit

Explicit `status: "PUBLISHED"` (or equivalent) writers remain after B1:

| Surface | Behavior | B1 action |
| --- | --- | --- |
| `lib/domain/releaseRepository.ts` → `persistMusicRelease` | Hardcodes `PUBLISHED` + `publishedAt` | **Left intact**; documented residual for B2 |
| `app/api/releases/route.ts` | Calls `persistMusicRelease` | No new publish route |
| Pilot / economics / fan-economy tests | Direct `prisma.musicRelease.create` often omit status → now **DRAFT** unless explicit | Tests that need catalog publish already pass `PUBLISHED` or use `persistMusicRelease` |
| `scripts/hackathon-rc/seed-certified-proof.ts` | Explicit `PUBLISHED` | Unchanged |
| `lib/release/storage.ts` → `savePublishedRelease` | Client `localStorage` only | Out of DB path |

**Residual risk (accepted for B1):** API can still create PUBLISHED rows without MediaAsset / consent / bps gates. Mitigated by **not** shipping B2 publish policy or flipping `persistMusicRelease` to DRAFT in this gate (would break economics/pilot callers expecting published catalog).

No new server publish endpoint added.

## 8. Tests

| Pack | Result |
| --- | --- |
| Baseline G1–G3 | 34 passed |
| `bpsExact.test.ts` | 2 passed |
| `g4b1.schema.postgres.test.ts` | 5 passed (default DRAFT, preserve PUBLISHED, FK/idempotency, backfill, supersede) |
| Post combined G1–G3 + B1 | **41 passed** |
| Synthetic data only | Yes |

## 9. Residual risks

1. Legacy `persistMusicRelease` still publishes without policy (B2).  
2. Formal D-G4-01…07 still **PROPOSED — CTO REVIEW** — product publish gates not locked.  
3. `@@unique([releaseId, actorRef])` assumes no duplicate bound participants (DEV empty; enforce before prod backfill of non-empty DBs).  
4. Wizard / `savePublishedRelease` still client-local until B2/B4.

## 10. B2 dependencies

- `publishPolicy` / `publishService` / `draftService` / `consentReconcile`
- Stop or replace silent PUBLISHED in `persistMusicRelease`
- Wire MediaAsset READY gates (D-G4-01/02), bps Σ=10000, consent
- Wizard durable upload path; mint off critical path
- Evidence `MOC-PILOT-002C-D6-G4-EVIDENCE.md` only after full G4-B

## 11. Worktree state (no commit)

Uncommitted local changes include prior G1–G3/G4-A/UX-001 plus B1:

- `prisma/schema.prisma`
- `prisma/migrations/20261105120000_g4_b1_release_draft_foundation/`
- `lib/domain/release/*` (bps, backfill, tests)
- `lib/domain/releaseRepository.ts` (residual-risk comment)
- `scripts/pilot/g4-b1-backfill.mjs`
- This evidence + hub/plan/brief pointers

**No git commit, push, merge, or production deploy performed.**

## STOP

**D6-G4-B1 closed.** Do **not** start B2 automatically. Await explicit authorization for publish-policy implementation.
