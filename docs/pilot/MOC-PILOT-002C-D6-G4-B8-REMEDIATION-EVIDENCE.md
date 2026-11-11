# MOC-PILOT-002C — D6-G4-B8 remediation

| Field | Value |
|-------|-------|
| **Purpose** | Record how G-1 (successor versions) and G-2 (full regression) were closed without enabling HTTP publish or commerce. |
| **Dependencies** | [G4 evidence](./MOC-PILOT-002C-D6-G4-EVIDENCE.md) · [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_B8_REMEDIATION_PASS`** |
| **Owner** | Architecture / Application Security |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [G4 acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) · [G4-B6B](./MOC-PILOT-002C-D6-G4-B6B-LIVE-HTTP-EVIDENCE.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_B8_REMEDIATION_PASS`**

At this B8 pass, G4 was **not** ACCEPTED. The later human decision is [CTO acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) (`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`). HTTP publish stays inactive (`HTTP_PUBLISH_DEV_ACTIVATION = false`). No G5, G6, commit, push, merge, or deploy.

## 1. Version semantics chosen

Schema audit before the code change:

| Fact | Source |
| --- | --- |
| `MusicRelease.version` is `Int @default(1)`. No sequence and no trigger. | `schema.prisma` |
| `supersedesReleaseId` is a nullable self-FK. The reverse field is a list because every FK reverse relation is a list. There is no unique index. | same; B1 migration |
| The only fixture sets the child to `origin.version + 1` and does not update the parent. | `g4b1.schema.postgres.test.ts` |
| Idempotency already unique on `(actorRef, draftIdempotencyKey)`. | schema |
| `ArtistProfile.actorRef` is unique, so one actor has at most one profile. | schema |
| `MusicTrack.version` is a string label, not the catalog version. | schema |

Rule implemented in `createSuccessorDraft` (no migration):

- Child `version = origin.version + 1`.
- At most one direct child. A later edit supersedes that child after it is published.
- The origin row is `SELECT … FOR UPDATE` inside the same transaction as the insert.
- The same idempotency key returns that child. A second key receives `SUCCESSOR_EXISTS`.
- Same `MusicalWork`. Catalog fields and participation splits are copied. Consent rows are not.
- A MediaAsset id is copied only when it is READY, not deleted, and owned by the authorized profile.
- The origin row is not updated.

Alternatives considered and not taken: sibling forks that repeat the same version number; `max(chain)+1` without a single-child rule; a new unique index (that would add a migration and move the migration head). The numbered B8 requirements select the single-child chain. D-G4-01…07 were not edited.

`POST /api/releases/:id/versions` takes the actor from the verified session and the profile from `requireProfileAdmin`. Body fields `actorRef`, `version`, `supersedesReleaseId`, `status`, `tokenId`, and `publishedAt` return `CLIENT_AUTHORITY_REJECTED`.

## 2. G-1 trace

| Check | Result |
| --- | --- |
| PUBLISHED → new DRAFT | service test and HTTP 200 |
| Origin immutable | title, status, version, `publishedAt`, and null `artistProfileId` unchanged |
| Version increment | 1 → 2; historical version 4 → child 5 |
| Cross-profile | service `NOT_AUTHORIZED`; HTTP 404 |
| DRAFT origin | `ORIGIN_NOT_PUBLISHED` / HTTP 409 |
| Ambiguous historical owner | actor with no profile and null `artistProfileId` → `AMBIGUOUS_OWNERSHIP` |
| Unambiguous historical owner | one profile, null `artistProfileId` → child linked to that profile; origin stays null |
| Idempotency | same key, one row, `idempotent: true` |
| Concurrency | two keys, one child, the other `SUCCESSOR_EXISTS` |
| Prior VERIFIED consent | origin keeps its row; child count is 0; publish denies `CONSENT_ABSENT` |
| Splits and media | 10_000 bps copied; foreign or non-READY media dropped; split denial absent |
| Commerce | no `PilotCheckoutOrder`; deposits disabled; Sepolia `accessGranted` false; `tokenId` null |
| HTTP publish | constant false; publish of the child returns 403 `PUBLISH_HTTP_INACTIVE` |
| C-BIND/1 | not modified |

## 3. G-2 trace

`readMigrationReadiness` still reports `pilotCheckoutIsLast` as a fact (now false). The gate no longer treats that fact as the pass condition. It requires the checkout, media, B1, and B5 directories to be present; checkout `down.sql` present; no `INSERT` into `EconomicRevenue` in the checkout migration or in later migrations; no `INSERT` into `PilotCheckoutOrder` after checkout. `sharedApplyPermitted` stays `false`. The activation manifest still marks checkout and shared migration `BLOCKED`. Migration order was not changed.

`assertSimulationTarget` was not relaxed. The simulation suite clears `MOC_P3_POSTGRES_URL` for its own process, starts the ephemeral Postgres whose database name is `moc_p` plus digits, and points `DATABASE_URL` at that same database before the guard runs. `npm test` then ran that file: **18 passed**. The container is the one `p3Postgres` stops with `--rm`.

## 4. Legacy writers

`persistMusicRelease` and `copyCertifiedHackathonProof` still insert `PUBLISHED` without `evaluatePublishPolicy`. They are not HTTP routes.

Control added in `assertLegacyPublishWriterAllowed`: Vitest may call them; any other non-production process needs `MOC_LEGACY_CATALOG_FIXTURE=1`; production and `VERCEL_ENV=production` always throw `LEGACY_PUBLISH_WRITER_FORBIDDEN`. Historical test callers stay on the Vitest path.

## 5. Validation

| Command | Result |
| --- | --- |
| Successor service + HTTP + concurrency | 4 tests passed (3 service, 1 HTTP) |
| Legacy writer guard | 2 passed |
| Sepolia readiness | 5 passed |
| `npm test` | **618 passed**, **10 skipped**, **0 failed**. Files: 110 passed, 2 skipped |
| `npx tsc --noEmit` | exit 0 |
| `npx prisma validate` | valid |
| `npm run docs:validate` | 224 docs, 0 warnings |
| `git diff --check` | clean |

Skipped on purpose, not failed:

| Suite | Why |
| --- | --- |
| `publishReadiness.live.postgres.test.ts` | `MOC_B6_LIVE_PG` unset. Live Postgres publish was already recorded in B6. |
| `publishHttp.live.postgres.test.ts` | `MOC_B6B_LIVE` unset. HTTP publish stays off. |
| `r2.live.dev.test.ts` (6) and `r2.live.g3.test.ts` (1) | live R2 env gate unset |
| `npm test` excludes | chain contract, integration, local EVM, Sepolia live, and Sepolia fork files are outside the script |

## 6. Residual risks

1. B8A later added a unique index on `supersedesReleaseId`. This B8 note described the rule before that index existed.
2. Legacy writers can still insert `PUBLISHED` in Vitest and when the fixture flag is set outside production.
3. No authenticated browser E2E. That remains G5 and was not started.
4. G4 ACCEPTED is a CTO decision and is not declared here.
