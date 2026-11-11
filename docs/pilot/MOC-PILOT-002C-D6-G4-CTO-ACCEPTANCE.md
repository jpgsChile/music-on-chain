# MOC-PILOT-002C — D6-G4 CTO acceptance (DEV)

| Field | Value |
|-------|-------|
| **Purpose** | Record the human CTO acceptance of D6-G4 for DEV, separate from the technical evidence that preceded it. |
| **Dependencies** | [G4 evidence](./MOC-PILOT-002C-D6-G4-EVIDENCE.md) · [G4-B8](./MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md) · [G4-B8A](./MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`** |
| **Owner** | CTO / Architecture |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [G4-B6B](./MOC-PILOT-002C-D6-G4-B6B-LIVE-HTTP-EVIDENCE.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md -->

## Normative marker

**`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`**

This marker is a human decision. It is not a test result. Documentary closure of this file is **`MOC_PILOT_002C_D6_G4_DOCUMENTARY_CLOSURE_PASS`** only after `docs:validate` and `git diff --check` succeed for this reconciliation.

## 1. Gate

D6-G4 Release Publishing, MOC-PILOT-002C.

## 2. Authority and date

The CTO of Music On Chain declared, in this working session:

**D6-G4 Release Publishing = ACCEPTED for DEV.**

Date: **2026-11-05**, hora de Chile. The declaration was received at 21:39 (UTC−3).

The decision rests on the technical evidence from G4-B1 through G4-B8A, including the B8 remediation and the B8A PostgreSQL integrity constraint. Those files remain evidence. This file is the acceptance.

## 3. Chronology

| Step | What it was | Marker at that time |
| --- | --- | --- |
| D-G4-01…07 | Human acceptance of the seven decisions, DEV scope | **ACCEPTED** (2026-11-05) |
| G4-B1…B6B | Implementation and the temporary live HTTP window, then HTTP restored off | Per-gate PASS / LIVE_HTTP_PASS / ACTIVATION_READY |
| G4-B7 | Verification found a missing successor command and a red full suite | **`MOC_PILOT_002C_D6_G4_BLOCKED`** |
| G4-B8 | Closed those two gaps. Did not accept G4 | **`MOC_PILOT_002C_D6_G4_B8_REMEDIATION_PASS`** |
| G4-B8A | Unique index on non-null `supersedesReleaseId` | **`MOC_PILOT_002C_D6_G4_B8A_DB_INTEGRITY_PASS`** |
| This decision | Human acceptance of the gate after B8A | **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`** |

B1–B4 evidence files still say D-G4-01…07 were PROPOSED. That was true when they were written. They were not rewritten.

## 4. Approved scope

DEV only.

Included: DRAFT-first catalog, READY MASTER and PREVIEW gates, exact 10_000 bps, individual verifiable consent, immutable PUBLISHED rows, a linear successor chain with one direct child in PostgreSQL, and the evidence listed below.

## 5. Thirteen acceptance criteria

Technical demonstration is in the linked evidence. This table does not replace those tests.

| # | Criterion | Technical result relied on |
| --- | --- | --- |
| 1 | Create → DRAFT, idempotent, no commercial unlock | [B3](./MOC-PILOT-002C-D6-G4-B3-EVIDENCE.md), [B4](./MOC-PILOT-002C-D6-G4-B4-EVIDENCE.md) |
| 2 | Publish without READY MASTER denied | [B2](./MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md), [B6A](./MOC-PILOT-002C-D6-G4-B6A-ACTIVATION-CANDIDATE.md) |
| 3 | Publish without READY PREVIEW denied | same |
| 4 | Σ bps ≠ 10_000 or non-exact float denied | [B1](./MOC-PILOT-002C-D6-G4-B1-EVIDENCE.md), policy tests cited in [B7](./MOC-PILOT-002C-D6-G4-EVIDENCE.md) |
| 5 | Publish without per-participant consent denied | [B5](./MOC-PILOT-002C-D6-G4-B5-EVIDENCE.md) |
| 6 | Duplicate create / publish idempotent | B3, [B6](./MOC-PILOT-002C-D6-G4-B6-READINESS-EVIDENCE.md), [B6B](./MOC-PILOT-002C-D6-G4-B6B-LIVE-HTTP-EVIDENCE.md) |
| 7 | PATCH of PUBLISHED denied; change is a new version | B7 recorded the gap. [B8](./MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md) added the successor command. [B8A](./MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md) enforces one direct child |
| 8 | Historical PUBLISHED preserved; selective backfill | B1, B3, B7 matrix |
| 9 | No mint before a durable DRAFT; mint off the critical path | B4, B6B (`tokenId` null) |
| 10 | No `blob:` / `data:` durable audio refs | B3 |
| 11 | MASTER stays private; no permanent public master URL | B6B, B3 sanitizer |
| 12 | Cross-profile and unauthenticated calls denied | B3, B6B |
| 13 | G1–G3 stayed green; Fan, checkout, and deposits stayed locked | B7 matrix and the B8A full suite below |

## 6. Regression cited

From the B8A full `npm test` run on 2026-11-05, after the unique migration was applied on DEV:

**619 passed, 11 skipped, 0 failed.**

The 11 skips are the documented live gates (B6, B6B, B8A when its flag is unset, and R2 live cases). The B8A live uniqueness test was executed separately and passed. This acceptance does not re-run that suite.

## 7. PostgreSQL uniqueness

On `127.0.0.1:5434` / `moc_pilot_identity`, the duplicate-successor query returned no rows before the migration. `prisma migrate deploy` applied `20261105221500_g4_b8a_successor_unique`. The database has unique index `MusicRelease_supersedesReleaseId_key`. Multiple NULLs remain allowed. The live DEV race left one child. Synthetic B8A rows were removed. Detail: [B8A evidence](./MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md).

## 8. Residual risks still open

These are not closed by this acceptance:

1. `persistMusicRelease` and `copyCertifiedHackathonProof` can still insert `PUBLISHED` without publish policy in Vitest, and outside production when `MOC_LEGACY_CATALOG_FIXTURE=1`. Production refuses them.
2. Prisma logs the unique-constraint failure before `createSuccessorDraft` replaces it with `SUCCESSOR_EXISTS`. Callers do not receive the SQL text.
3. There is no authenticated browser end-to-end of Artist Studio publish. That remains a later gate.
4. Live and chain suites stay skipped or excluded unless their documented flags are set. The 619/11/0 figure already treats those skips as skips.

## 9. Explicit exclusions

This acceptance does **not** authorize:

- `HTTP_PUBLISH_DEV_ACTIVATION = true` (the constant stays `false`)
- Commercial activation, checkout, or deposits
- Fan Economy enablement
- Mint on the critical publish path
- Any change to C-BIND/1
- Production
- G5 or G6
- Commit, push, merge, or deploy

## 10. What a later G5 authorization would require

G5 does not start from this document. A separate human authorization would have to name G5, its DEV scope, and the browser end-to-end it is allowed to run. Until that exists, G5 and G6 stay pending. HTTP publish, checkout, deposits, Fan, mint, production, and C-BIND/1 stay as excluded above.

## 11. Worktree

This closure edits documentation only. Application code, Prisma schema, migrations, and `publishActivation.ts` are not part of the documentary change.
