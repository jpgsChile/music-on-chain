# MOC-PILOT-002C — D6-G4-B2 foundation evidence (Release domain services)

| Field | Value |
|-------|-------|
| **Purpose** | Evidence that G4-B2 delivered a reversible, isolated policy/service foundation for DRAFT publish — without activating D-G4-01…07 on public routes or changing legacy publish behavior. |
| **Dependencies** | [G4-B1 evidence](./MOC-PILOT-002C-D6-G4-B1-EVIDENCE.md) · [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [G4-A audit](./MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_B2_FOUNDATION_PASS`** (not full G4-B2 / not G4 PASS) |
| **Owner** | Architecture / Backend / Application Security |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [Media data model](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_B2_FOUNDATION_PASS`**

Emitted 2026-11-05 after pure publish policy + consent reconcile + draft/publish service contracts, synthetic fixture matrix, historical PUBLISHED fixture, and regression of G1–G3/B1 packs.

This marker **does not** mean:

- `G4_B2_PASS` (full implementation with real transitions on product paths)
- Formal **ACCEPTED** for D-G4-01…07 (remain **PROPOSED — CTO REVIEW**)
- G4 overall PASS

**STOP:** no API wiring, no wizard change, no `persistMusicRelease` contract change, no B3/B4, no commit/push/merge/deploy.

Baseline: `feature/moc-pilot-002a` @ `71b49d547809169c938ac7b70a6e754c707fcbc0` + local G1–G3 / G4-A / B1 / B2 foundation worktree.

| Criterion | Status |
| --- | --- |
| Pre-flight B1 migration / schema sync | **Pass** (12 migrations up to date) |
| Baseline before B2 edits | **41 passed** |
| Decision gate default inactive | **Pass** (`DECISION_GATE_INACTIVE`) |
| Public `/api/releases` unchanged | **Pass** (still `persistMusicRelease`) |
| Fan / checkout / deposits / C-BIND | Untouched |
| Typecheck / prisma validate / docs:validate / diff --check | **Pass** |

## 1. Pre-flight

| Check | Result |
| --- | --- |
| Path | `/home/pablo/Pablo/MoC/moc-pilot-002a` |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d547809169c938ac7b70a6e754c707fcbc0` |
| DEV migrate status | Up to date incl. `20261105120000_g4_b1_release_draft_foundation` |
| Prior work | Preserved |

## 2. Files created

| File | Role |
| --- | --- |
| `lib/domain/release/publishPolicy.ts` | Pure evaluator; decision gate |
| `lib/domain/release/consentReconcile.ts` | Invite vs RightsConsent vs owner self |
| `lib/domain/release/draftService.ts` | Internal DRAFT create/get/update |
| `lib/domain/release/publishService.ts` | Transactional publish contract (gated) |
| `lib/domain/release/publishPolicy.test.ts` | Fixture matrix 1–13, 15 |
| `lib/domain/release/consentReconcile.test.ts` | Consent branches |
| `lib/domain/release/draftService.postgres.test.ts` | Idempotency + immutability |
| `lib/domain/release/publishService.postgres.test.ts` | Gate, happy/deny, historical |
| This evidence | Foundation PASS record |

## 3. Internal contracts

### `evaluatePublishPolicy(input, { activateProposedRules? })`

- Default / omitted → `{ ok:false, DECISION_GATE_INACTIVE }` while `D_G4_DECISION_STATUS = PROPOSED_CTO_REVIEW`.
- With `activateProposedRules: true` (tests only): MASTER/PREVIEW READY + profile ownership, Σ bps = 10000, consent VERIFIED, DRAFT-only, no admin proxy.

### `reconcileParticipantConsent`

Statuses: `VERIFIED` · `STALE` · `ABSENT` · `LEGACY_UNVERIFIED`.  
Issued invite ≠ accepted. Admin proxy never `publishEligible` for third parties. No DB writes.

### `createDraftRelease` / `updateDraftRelease` / `getDraftRelease`

DRAFT-only mutations; media must belong to `artistProfileId`; draft idempotency key scoped to actor.

### `publishRelease`

- Requires `activateProposedRules: true`.
- `SELECT … FOR UPDATE`, revalidate policy, conditional `DRAFT → PUBLISHED`, server `publishedAt`.
- Idempotent replay when already PUBLISHED.
- Result JSON must not include storage keys / MASTER URLs.
- Does **not** flip commercial flags.

## 4. Writer / consumer matrix (audit — public contract unchanged)

| Writer / surface | Sets PUBLISHED? | Sets publishedAt? | Assumes auto-publish? | B2 action |
| --- | --- | --- | --- | --- |
| `persistMusicRelease` | **Yes** (explicit) | **Yes** | Yes — product/API path | **Unchanged** (residual → B3) |
| `POST /api/releases` | Via persist | Via persist | Yes | **Unchanged** |
| Economics tests (`traceability`, `studio.surface`, `beneficiary.visibility`, `pilot.publication`, `binding.distribution`, `pilot.e2e`) | Via persist | Via persist | Yes | Unchanged |
| Fan-economy / sovereignty / payments postgres tests | Often omit status → now schema default **DRAFT** unless explicit | Rarely | Many filter `status: "PUBLISHED"` in service reads | Not modified this gate |
| `scripts/hackathon-rc/seed-certified-proof.ts` | Explicit PUBLISHED | Evidence plane | Seed only | Unchanged |
| `lib/release/storage.ts` `savePublishedRelease` | Client localStorage | Client ISO string | Wizard UX | Unchanged (B4) |
| `draftService` / `publishService` | Only when activated | Server Date | Internal foundation | **New** — not on public routes |
| `backfillG4B1` | No | No | Profile/bps only | Unchanged |

**Consumers that assume automatic publication today:** Studio wizard → API `persistMusicRelease`; economics visibility/traceability suites; pilot publication quote path (reads participations/consent separately).

## 5. Test results

| Pack | Result |
| --- | --- |
| Baseline G1–G3 + B1 (pre) | 41 passed |
| `publishPolicy.test.ts` | 16 passed (cases 1–13, 15 + gate + immutability) |
| `consentReconcile.test.ts` | 7 passed |
| `draftService.postgres.test.ts` | 2 passed |
| `publishService.postgres.test.ts` | 4 passed (gate, happy+idempotent+#12, MASTER deny, historical #15) |
| Combined G1–G3 + B1 + B2 foundation | **70 passed** (17 files) |

Case **14** (duplicate / idempotent requests) covered in `publishService` happy-path replay.

Historical fixture: PUBLISHED row with `artistProfileId = null` remains intact; foreign publish denied.

## 6. Concurrency risks

| Risk | Mitigation in foundation | Residual |
| --- | --- | --- |
| Double publish | `FOR UPDATE` + `updateMany` where `status=DRAFT` | Needs HTTP-level idempotency headers in B3 |
| Publish idempotency key clash across releases | Unique `(actorRef, publishIdempotencyKey)` | Documented |
| Consent race (terms change mid-publish) | Policy revalidation inside txn | Current hash still caller-supplied for owner self |

## 7. Consent dependencies

- Reuses `classifyParticipationConsent` / `CONSENT_VERSION` / `CONSENT_PURPOSE` from `lib/domain/sovereignty/consent.ts`.
- Invite issuance ≠ acceptance.
- RightsConsent optional branch when `matchesCurrentHash`.
- Owner self-consent hash is **caller-supplied evidence**, never auto-minted by publishService.
- Admin proxy forbidden for third parties.

## 8. Historical compatibility

- Legacy `persistMusicRelease` still writes PUBLISHED (explicit).
- Schema default DRAFT does not rewrite rows.
- Historical PUBLISHED without profile: policy `PROFILE_OWNERSHIP_UNRESOLVED` if someone tried to treat as draft publish; fixture proves no mutation.

## 9. CTO decision blocks

| Item | State |
| --- | --- |
| D-G4-01…07 | **PROPOSED — CTO REVIEW** (not ACCEPTED) |
| Public activation of policy | **Blocked** (`DECISION_GATE_INACTIVE` / service throw) |
| B3 API / B4 wizard | **Not started** |
| Formal `G4_B2_PASS` | **Not declared** |

## 10. Validation commands (closure)

- `npx prisma validate`
- `npx tsc --noEmit`
- Vitest G1–G3 + B1 + B2 foundation packs
- `npm run docs:validate`
- `git diff --check`

## 11. Diff summary (this gate)

Added release domain foundation modules + tests + this evidence + hub/plan pointers.  
**Did not** modify `app/api/releases/route.ts`, wizard, `persistMusicRelease` behavior, Fan, checkout, deposits, or C-BIND.

## STOP

**Foundation closed.** Await CTO ACCEPTED on D-G4-01…07 **and** explicit B3 authorization before wiring policy to public API.
