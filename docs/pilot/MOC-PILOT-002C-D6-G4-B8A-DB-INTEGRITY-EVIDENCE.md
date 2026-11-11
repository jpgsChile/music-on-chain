# MOC-PILOT-002C — D6-G4-B8A database successor uniqueness

| Field | Value |
|-------|-------|
| **Purpose** | Record the PostgreSQL unique constraint that allows at most one direct successor per release. |
| **Dependencies** | [G4-B8](./MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_B8A_DB_INTEGRITY_PASS`** |
| **Owner** | Architecture / PostgreSQL |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [G4 evidence](./MOC-PILOT-002C-D6-G4-EVIDENCE.md) · [G4 acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_B8A_DB_INTEGRITY_PASS`**

At this B8A pass, G4 was **not** yet ACCEPTED. The later human decision is [CTO acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) (`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`). HTTP publish stays inactive. No G5, G6, commit, push, merge, or deploy.

## 1. Authorization

CTO, 2026-11-05: a unique PostgreSQL constraint on non-null `MusicRelease.supersedesReleaseId` is approved for DEV only. The approval does not cover commit, push, merge, deploy, production, or HTTP publish.

## 2. Preflight

| Check | Result |
| --- | --- |
| Branch / HEAD | `feature/moc-pilot-002a` / `71b49d5` |
| Worktree | Existing D6 changes kept. No historical migration edited. |
| Database | `moc_pilot_identity` via `127.0.0.1:5434`. Server reported `172.17.0.2:5432`, PostgreSQL 16.15. |
| Migrations before this change | Through `20261105180000_g4_b5_participation_consent` |
| B8 | No migration. Uniqueness was only in `createSuccessorDraft`. |
| Duplicate successors | Query returned **0 rows**. Releases in the database: **0**. |
| `HTTP_PUBLISH_DEV_ACTIVATION` | `false` |
| Production | Not used |

## 3. Migration

`prisma/migrations/20261105221500_g4_b8a_successor_unique/migration.sql`

Prisma field: `supersedesReleaseId String? @unique`.

The migration drops the non-unique B1 lookup index and creates `MusicRelease_supersedesReleaseId_key`. PostgreSQL treats multiple NULLs as distinct, so releases with no successor stay valid. `down.sql` restores the lookup index. Applied with `prisma migrate deploy` to `127.0.0.1:5434/moc_pilot_identity`. `prisma db push` was not used.

Observed index:

```text
CREATE UNIQUE INDEX "MusicRelease_supersedesReleaseId_key"
  ON public."MusicRelease" USING btree ("supersedesReleaseId")
```

The non-unique `MusicRelease_supersedesReleaseId_idx` is gone. Duplicate query after apply: **0 rows**.

## 4. Behavior proved

| Case | Result |
| --- | --- |
| Release with no successor | Allowed |
| First DRAFT successor | Allowed |
| Second child of the same origin | PostgreSQL `P2002`; service returns `SUCCESSOR_EXISTS` |
| Several `supersedesReleaseId` NULL | Allowed |
| Chain A → B → C | Allowed |
| A → C while A → B exists | Rejected |
| Same idempotency key | Returns B |
| Two concurrent creates | One child. Live DEV race passed |
| Domain error text | `SUCCESSOR_EXISTS` only |
| Origin PUBLISHED | Unchanged |
| Prior consent | Not copied |
| Mint, checkout, deposits, Fan | Not opened. Deposits disabled. Sepolia access withheld |

Sepolia readiness no longer treats checkout as the last migration. It requires the B8A directory to be present, later than checkout, and still reports `pilotCheckoutIsLast = false`, `sharedApplyPermitted = false`, and no economic or checkout inserts in later SQL.

## 5. Validation

| Command | Result |
| --- | --- |
| Successor service + HTTP | passed |
| Live DEV uniqueness | **1 passed** (`MOC_B8A_LIVE_PG=1`) |
| `npx tsc --noEmit` | exit 0 |
| `npx prisma validate` | valid |
| `npm test` | **619 passed**, **11 skipped**, **0 failed**. Files: 110 passed, 3 skipped |
| `npm run docs:validate` | 225 docs, 0 warnings |
| `git diff --check` | clean |

Skipped on purpose: the live B8A file (already run against DEV), live B6/B6B publish files, and the R2 live cases whose env gates are unset. `npm test` also excludes the chain contract, integration, local EVM, and Sepolia live/fork files.

Synthetic `b8a-*` actors left in DEV: **0**. Releases left: **0**.

## 6. Residual risks

1. Prisma still prints the unique-constraint failure to its error log before the service replaces it. Callers receive `SUCCESSOR_EXISTS`.
2. A writer that catches `P2002` and ignores it could hide a rejected successor. `createSuccessorDraft` does not do that.
3. `persistMusicRelease` can still insert `PUBLISHED` in Vitest. It does not set `supersedesReleaseId`.
4. G4 ACCEPTED remains a CTO decision. HTTP publish remains off.
