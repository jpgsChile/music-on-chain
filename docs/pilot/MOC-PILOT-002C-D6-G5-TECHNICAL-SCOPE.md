# MOC-PILOT-002C — D6-G5 Technical Scope (Design Only)

| Field | Value |
|-------|-------|
| **Purpose** | Executable technical design for Generic Artist E2E (two independent Actors / ArtistProfiles). Design and review only. |
| **Dependencies** | [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [G4 acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) · [Generic Studio](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) · [G1](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) · [G2](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) · [G3](./MOC-PILOT-002C-D6-G3-EVIDENCE.md) · [G4 evidence](./MOC-PILOT-002C-D6-G4-EVIDENCE.md) · [G5 test matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) · [G5 incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) |
| **Status** | **DESIGN_APPROVED — IMPLEMENTATION_NOT_AUTHORIZED.** G6 remains unauthorized. |
| **Owner** | Architecture / QA / Application Security |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [G5 incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) · [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md) · [UX-001](./MOC-PILOT-002C-UX001-CONTAINMENT.md) · [Hub](../README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G5-TECHNICAL-SCOPE.md -->

## Normative posture

| Marker | Meaning |
| --- | --- |
| G4 baseline | **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`** |
| Design decisions | Approved by CTO 2026-11-10 (synthetic sessions; reuse Chromium scripts; G5-20 deferred; synthetic data only) |
| This document | Technical design — **implementation not authorized** |
| Implementation | Requires separate per-gate CTO authorization (G5-A…D) — see [incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) |

This file does **not** accept G5. Passing future tests would **not** accept G5 by themselves.

### Approved design decisions (2026-11-10)

| ID | Decision |
| --- | --- |
| D-G5-01 | Isolated synthetic Actor sessions (not full Privy UI login) |
| D-G5-02 | Reuse existing Chromium/Playwright scripts (no new test-runner dependency by default) |
| D-G5-03 | G5-20 deferred; `HTTP_PUBLISH_DEV_ACTIVATION` stays false |
| D-G5-04 | Two synthetic artists and synthetic media only |

## 1. Baseline audit

### 1.1 Architecture in force

| Gate | State | What G5 reuses |
| --- | --- | --- |
| G1 | `D6_G1_PASS` | `requireProfileAdmin` / `evaluateProfileAdmin`; `MediaStoragePort` |
| G2 | `D6_G2_PASS` | Private R2 upload, MediaAsset lifecycle, cross-profile deny, CORS harness |
| G3 | `D6_G3_PASS` | PREVIEW grants, MASTER deny, short-lived GET, Studio `PreviewPlayer` |
| G4 | `D6_G4_ACCEPTED_DEV` | DRAFT → publish policy, consent, successor versions, PG unique child, commercial lock |

Generic Studio directive invariants remain binding: no CLEAVER-specific code path; Actor ≠ ArtistProfile; one administrator Actor per profile in MVP; masters never permanent-public.

### 1.2 Existing automated coverage (do not re-invent blindly)

| Area | Primary evidence / suites | Layer today |
| --- | --- | --- |
| Profile admin AuthZ | `requireProfileAdmin.test.ts`; G1 evidence | Unit |
| Session / single-active | `actorSession*.test.ts`, `sessionAuthority.postgres.test.ts` | Unit / PG |
| Upload intent / complete / integrity | `uploadService.postgres.test.ts`; `r2.live.dev.test.ts` (gated) | Integration / live |
| Playback policy + grant | `playbackPolicy.test.ts`, `accessService.postgres.test.ts`; G3 browser script | Unit / PG / script |
| DRAFT create / PATCH / deny published | `draftService.postgres.test.ts`, `releases.http.postgres.test.ts` | PG / HTTP |
| Publish policy + service | `publishPolicy.test.ts`, `publishService.postgres.test.ts` | Unit / PG |
| Consent | `consentService.postgres.test.ts`, `consentReconcile.test.ts` | PG |
| HTTP publish fail-closed | `publishHttp.activation.postgres.test.ts` (`HTTP_PUBLISH_DEV_ACTIVATION = false`) | HTTP |
| Live HTTP publish window | `publishHttp.live.postgres.test.ts` + B6B evidence (historical; constant restored false) | Live HTTP (gated) |
| Successor + uniqueness | `successorDraft.postgres.test.ts`, `successor.http.postgres.test.ts`, `successorUnique.live.postgres.test.ts` | PG / HTTP / live |
| Deposit / Sepolia lock | `usdcDepositPolicy.test.ts`, Sepolia readiness / activation tests | Unit / PG |
| Pilot “e2e” name | `lib/pilot/pilot.e2e.test.ts` | In-process economics path — **not** browser Studio E2E |

### 1.3 Genuine gaps (G5 problem statement)

1. **No authenticated multi-artist browser E2E** of Artist Studio (two independent Privy/session contexts, two profiles, isolated media, DRAFT, consent, versioning, controlled playback). Residual risk #3 in G4 acceptance.
2. **No first-party Playwright test runner** in `package.json`. Chromium is used only by ad-hoc scripts (`scripts/pilot/browser-cors-upload.mjs`, `browser-g3-playback.mjs`). `@playwright/test` appears transitively in the lockfile; it is not a declared project dependency or CI job for Studio.
3. **No dual Privy UI login fixture** that proves two real browser identities end-to-end. Current HTTP suites mint `issueActorSession` cookies in-process.
4. **Browser publish** against Artist Studio UI cannot run while `HTTP_PUBLISH_DEV_ACTIVATION = false`. Domain and fail-closed HTTP coverage already exist; UI publish is a **future activation-gated** slice.
5. **Onboarding both profiles through product UI** remains the plan’s manual/auto acceptance criterion and is not automated as a reusable two-artist journey.
6. CLEAVER-specific fixtures must not become the sole path; coverage must stay generic (`moc:actor:g5-*` style synthetics).

### 1.4 What G5 is **not**

- Not a re-acceptance of G1–G4.
- Not G6 (pilot checklist / UX-001 visual closure).
- Not Fan Economy, checkout, deposits, mint-on-critical-path, C-BIND/1, or production.
- Not authorization to flip `HTTP_PUBLISH_DEV_ACTIVATION`.

## 2. Objective of a future G5 implementation cycle

Demonstrate, on **DEV only**, that two independent artists can:

1. Authenticate as distinct Actors.
2. Administer distinct ArtistProfiles.
3. Upload and own private media (MASTER + PREVIEW).
4. Create DRAFT releases with exact splits and consent.
5. Publish only through authorized policy (domain path always; HTTP/browser only if separately approved).
6. Create a successor DRAFT without mutating the published origin.
7. Play PREVIEW under short-lived grants; deny MASTER and cross-profile access.
8. Keep checkout, deposits, Fan, and mint locked.

…without artist-specific code or configuration.

## 3. Proposed identities and fixtures (design — do not create now)

| Role | Suggested synthetic ID pattern | Notes |
| --- | --- | --- |
| Actor A | `moc:actor:g5-a-<run>` | Administrator of Profile A |
| Actor B | `moc:actor:g5-b-<run>` | Administrator of Profile B |
| Profile A | `profile-g5-a-<run>` | Band or soloist — generic |
| Profile B | `profile-g5-b-<run>` | Second independent brand |
| Media | `g5-a-master`, `g5-a-preview`, `g5-b-master`, `g5-b-preview` | Synthetic bytes only |
| Idempotency | `g5-draft-*`, `g5-pub-*`, `g5-ver-*` | Per-run unique keys |

**Sessions (CTO-approved strategy D-G5-01):**

- Use **seeded synthetic actor sessions** (cookie `moc_actor_session`) in isolated Chromium contexts, reusing the pattern of `seed-cors-harness-session.mjs`.
- Two browser **contexts** (or two `storageState` files), never one shared cookie jar.
- Seeded sessions do **not** prove the complete Privy UI login. That limitation is an accepted residual for G5.

**PostgreSQL:** `127.0.0.1:5434` / `moc_pilot_identity` only for live DEV. Prefer PGlite / ephemeral for automated non-R2 cases. Refuse non-local URLs.

**R2:** Bucket `moc-media-dev` (or the documented DEV bucket). Prefix keys under `dev-verify/g5/<run>/`. Delete objects and DB rows leaf-first on cleanup.

**Concurrency:** Reuse B6/B6B/B8A patterns (dual clients / dual POSTs). Do not relax simulation or publish guards.

## 4. HTTP publish boundary (mandatory)

Keep **`HTTP_PUBLISH_DEV_ACTIVATION = false`** for this design phase and as the default for any future G5 run unless a **separate** CTO activation names a temporary window.

| Slice | What it proves | Activation needed? |
| --- | --- | --- |
| **D** Domain publication | `publishRelease` / policy / consent / successor on PG or in-process | No |
| **H** HTTP fail-closed | `POST …/publish` → 403 `PUBLISH_HTTP_INACTIVE` | No (constant stays false) |
| **B** Browser publishing E2E (G5-20) | Studio UI completes publish over HTTP | **Deferred by CTO (D-G5-03)** — do not run |

Slice **B** / G5-20 is **`DEFERRED_BY_CTO`**, not PASS. HTTP publish stays inactive.

## 5. Test harness assessment

| Option | Finding | Recommendation |
| --- | --- | --- |
| Vitest + NextRequest | Already covers AuthZ, media, release, publish, successor | **Reuse** for all non-browser cases (majority of G5-01…30) |
| Ad-hoc Playwright scripts | G2/G3 proofs already import `chromium` from `playwright` | **Reuse** (D-G5-02); keep gated |
| `@playwright/test` as project runner | Not declared in `package.json`; no `playwright.config.*` | **Out of default G5 plan** unless a later CTO decision reopens it |
| Cypress / Puppeteer / WebDriver | Not present | Do **not** introduce |
| `lib/pilot/pilot.e2e.test.ts` | Misnamed relative to browser E2E | Do not treat as G5 browser coverage |

**Future harness rules (if authorized):**

1. Authenticated setup via seeded synthetic sessions (D-G5-01).
2. Fixture lifecycle: create → assert → cleanup (DB + R2), even on failure.
3. Artifacts: screenshots / traces on failure only; never log session tokens, signed URLs, or secrets.
4. Deterministic cleanup: delete releases leaf-first, then media assets/objects, profile, actor.
5. Parallelism: max one live dual-browser suite against shared DEV DB unless isolated schemas exist.

## 6. Acceptance gates (for a future implementation cycle)

### PASS candidate (technical)

All **26 P0** cases demonstrated; **three non-deferred P1** closed; G5-20 recorded as **`DEFERRED_BY_CTO`**; residual risks listed; HTTP constant still false; no CLEAVER-only path; commercial locks still false. Gate sequence and markers: [incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md).

### BLOCKED

Any P0 failure; isolation leak between Profile A and B; permanent public MASTER URL; accidental commerce unlock; C-BIND/1 change; production touch; inability to clean fixtures; execution of G5-20 / HTTP publish activation without a separate decision.

### Human acceptance

**`MOC_PILOT_002C_D6_G5_ACCEPTED_DEV`** (name illustrative) would require a **separate CTO declaration** after evidence. Test green alone does not accept the gate.

## 7. Residual risks (carry forward)

1. Writers heredados (`persistMusicRelease`, certified seed) still bypass publish policy under test / fixture flags.
2. Prisma unique-violation log noise on successor races.
3. Authenticated browser E2E not yet built.
4. Live R2 / live publish suites remain flag-gated and environment-sensitive.
5. Seeded sessions do not prove Privy UI login (accepted under D-G5-01).
6. Shared DEV Postgres / R2 pollution if cleanup fails.
7. G5-20 remains unproven until a future activation decision.

## 8. CTO decisions — status

| Decision | Status |
| --- | --- |
| D-G5-01…04 design choices | **Approved** 2026-11-10 |
| Authorize G5-A implementation | **Done** — `MOC_PILOT_002C_D6_G5_A_HARNESS_PASS` |
| Authorize G5-B / G5-C / G5-D | **Open** (sequential) |
| G5-20 / HTTP publish activation | **Deferred** (D-G5-03) |
| `@playwright/test` project runner | **Not in plan** (D-G5-02) |
| G6 | **Not authorized** |

## 9. Explicit exclusions (this design phase)

- No G5 or G6 implementation or test execution
- No `HTTP_PUBLISH_DEV_ACTIVATION = true`
- No checkout, deposits, Fan Economy, or mint activation
- No C-BIND/1 modifications
- No production access
- No commit, push, merge, or deploy
- No account creation, object upload, DB mutation, or service start in this phase

## 10. Documentation outputs

| Document | Role |
| --- | --- |
| This file | Technical scope, harness, environment, gates |
| [G5 test matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) | Cases G5-01…G5-30 |
| [G5 incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) | G5-A…D gates, auth matrix, markers |

**STOP.** Design approved. Implementation not authorized. Await CTO authorization of G5-A.
