# MOC-PILOT-002C — D6-G5 Incremental Implementation Plan

| Field | Value |
|-------|-------|
| **Purpose** | Auditable, incremental plan for G5-A…G5-D after CTO design decisions. Does not authorize execution. |
| **Dependencies** | [G5 technical scope](./MOC-PILOT-002C-D6-G5-TECHNICAL-SCOPE.md) · [G5 test matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [G4 acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) · [Generic Studio](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) |
| **Status** | **DESIGN_APPROVED** — G5-A **`HARNESS_PASS`**; G5-B…D **not authorized** |
| **Owner** | Architecture / QA / Application Security |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [G5-A evidence](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md) · [G5-B1+B3](./MOC-PILOT-002C-D6-G5-B1-B3-EVIDENCE.md) · [G5-B3A](./MOC-PILOT-002C-D6-G5-B3A-CLIENT-AUTHORITY-EVIDENCE.md) · [G5-B2](./MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md) · [G5-B4A1](./MOC-PILOT-002C-D6-G5-B4A1-SECURE-ADAPTER-EVIDENCE.md) · [G5-B4](./MOC-PILOT-002C-D6-G5-B4-STUDIO-ISOLATION-EVIDENCE.md) · [G1](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) · [G2](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) · [G3](./MOC-PILOT-002C-D6-G3-EVIDENCE.md) · [G4 evidence](./MOC-PILOT-002C-D6-G4-EVIDENCE.md) · [Hub](../README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md -->

## Normative posture

| Item | Value |
| --- | --- |
| G4 | **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`** (unchanged) |
| G5 design | Approved 2026-11-10 (Chile) for the four decisions below |
| G5-A | **`MOC_PILOT_002C_D6_G5_A_HARNESS_PASS`** ([evidence](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md)) |
| G5-A1 | **`MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS`** complementary real HTTP AuthZ ([evidence](./MOC-PILOT-002C-D6-G5-A1-AUTHZ-EVIDENCE.md)) |
| G5-B1+B3 | **`MOC_PILOT_002C_D6_G5_B1_B3_PARTIAL`** — G5-05/11/12 PASS; G5-14 was GAP ([evidence](./MOC-PILOT-002C-D6-G5-B1-B3-EVIDENCE.md)) — **historical marker unchanged** |
| G5-B3A | **`MOC_PILOT_002C_D6_G5_B3A_TECHNICAL_PASS`** — explicit CLIENT_AUTHORITY on DRAFT POST/PATCH; **G5-14 = PASS** ([evidence](./MOC-PILOT-002C-D6-G5-B3A-CLIENT-AUTHORITY-EVIDENCE.md)) |
| G5-B2 | **`MOC_PILOT_002C_D6_G5_B2_TECHNICAL_PASS`** — dual-artist private R2; G5-06…09 ([evidence](./MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md)) |
| G5-B4A1 | **`MOC_PILOT_002C_D6_G5_B4A1_TECHNICAL_PASS`** — secure synthetic Studio adapter ([evidence](./MOC-PILOT-002C-D6-G5-B4A1-SECURE-ADAPTER-EVIDENCE.md)) |
| G5-B4 / G5-13 | **`MOC_PILOT_002C_D6_G5_B4_G5_13_TECHNICAL_PASS`** — dual catalog isolation ([evidence](./MOC-PILOT-002C-D6-G5-B4-STUDIO-ISOLATION-EVIDENCE.md)); awaiting CTO acceptance |
| G5-B (full) / B5 | **Not authorized** (G5-10 / B5 excluded); MULTIARTIST PASS not claimed |
| G5-C…D implementation | **Not authorized** |
| G6 | **Not authorized** |
| HTTP publish | **`HTTP_PUBLISH_DEV_ACTIVATION = false`** (must remain inactive) |

This plan does **not** mark any G5-01…G5-30 case as passed. Historical G1–G4 evidence may be **reused by citation** only when a later authorized gate explicitly records that reuse.

A technical PASS marker (proposed below) is **not** G5 ACCEPTED. Human CTO acceptance remains a separate act.

---

## 1. Approved design decisions (CTO 2026-11-10)

| # | Decision | Binding effect |
| --- | --- | --- |
| D-G5-01 | Authentication = **isolated synthetic Actor sessions** | Seeded `moc_actor_session` cookies in isolated browser contexts. Does **not** prove complete Privy UI login. |
| D-G5-02 | Browser automation = **reuse existing Chromium/Playwright scripts** | Extend `scripts/pilot/browser-*.mjs` patterns. Do **not** add `@playwright/test` as a project runner unless a later CTO decision says so. |
| D-G5-03 | **G5-20 deferred**; HTTP publish remains inactive | Record as **`DEFERRED_BY_CTO`**. Do not run browser HTTP publishing. Slice **B** stays out of G5 execution. |
| D-G5-04 | Test data = **two synthetic artists + synthetic media only** | IDs under `moc:actor:g5-*` / `profile-g5-*` / `dev-verify/g5/`. No CLEAVER production masters. No real-artist content. |

These decisions approve **design**. They do **not** authorize G5-A, G5-B, G5-C, G5-D, test execution, fixtures, or dependency changes.

---

## 2. Scope and exclusions

### In scope (when separately authorized per gate)

- Dual synthetic Actor / ArtistProfile isolation
- Harness and cookie/authority isolation (G5-A)
- Multi-artist Studio media + DRAFT + catalog isolation (G5-B)
- Playback privacy, domain publish, HTTP fail-closed, versioning uniqueness (G5-C)
- Matrix reconciliation and regression packaging (G5-D)
- Cases G5-01…G5-19 and G5-21…G5-30 as mapped below

### Out of scope

- G5-20 browser publish E2E (**DEFERRED_BY_CTO**)
- Enabling `HTTP_PUBLISH_DEV_ACTIVATION`
- Live Privy widget login proof
- New Playwright test-runner dependency
- Fan Economy, checkout, deposits, mint on critical path
- C-BIND/1 changes
- Production access
- G6
- Commit, push, merge, deploy (unless a later human instruction says otherwise)

---

## 3. Gate map and dependencies

```text
G4 ACCEPTED_DEV
      │
      ▼
 [CTO auth G5-A] → G5-A harness  → proposed marker G5_A_HARNESS_PASS
      │
 [CTO auth G5-B] → G5-B multiartist → proposed marker G5_B_MULTIARTIST_PASS
      │
 [CTO auth G5-C] → G5-C security → proposed marker G5_C_SECURITY_PASS
      │
 [CTO auth G5-D] → G5-D regression → proposed marker G5_D_REGRESSION_PASS
      │
 evidence package → proposed marker G5_EVIDENCE_PASS
      │
 [separate CTO] → G5 ACCEPTED_DEV (human; not automatic)
```

**No automatic transition between gates.** Each gate needs its own explicit CTO authorization before work starts.

### Proposed markers (not achieved)

| Marker | Gate | Emitted only when |
| --- | --- | --- |
| `MOC_PILOT_002C_D6_G5_A_HARNESS_PASS` | G5-A | **Emitted** 2026-11-10 — [evidence](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md) |
| `MOC_PILOT_002C_D6_G5_B_MULTIARTIST_PASS` | G5-B | same |
| `MOC_PILOT_002C_D6_G5_C_SECURITY_PASS` | G5-C | same; G5-20 still DEFERRED |
| `MOC_PILOT_002C_D6_G5_D_REGRESSION_PASS` | G5-D | P0 green; P1 non-deferred closed; G5-20 deferred |
| `MOC_PILOT_002C_D6_G5_EVIDENCE_PASS` | Package | Reproducible evidence package for CTO review |

Do **not** emit these markers from this planning document.

---

## 4. Case-to-gate traceability

Test IDs remain G5-01…G5-30 from the [matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md).

| Gate | Primary cases | Notes |
| --- | --- | --- |
| **G5-A** | G5-01, G5-02, G5-03, G5-04 | Harness + identity isolation. G5-01…03 may cite G1/G4 evidence when re-verified under the dual harness. G5-04 is the new dual-context proof. |
| **G5-B** | G5-05, G5-06, G5-07, G5-08, G5-09, G5-10, G5-11, G5-12, G5-13, G5-14 | Multi-artist Studio. Prefer reuse of G2/G4 HTTP for media/DRAFT; browser isolation is G5-13 (+ G5-05/10 packaging). |
| **G5-C** | G5-15, G5-16, G5-17, G5-18, G5-19, G5-21, G5-22, G5-23, G5-24, G5-25, G5-26, G5-27 | Rights, playback, domain publish, fail-closed HTTP, versioning. **G5-20 excluded (deferred).** |
| **G5-D** | G5-28, G5-29, G5-30 + full reconciliation of G5-01…30 | Distinguish reused vs newly executed; cleanup attestation |

| Case | Priority | Gate ownership | Disposition until executed |
| --- | --- | --- | --- |
| G5-01 | P0 | A (re-verify) | Planned |
| G5-02 | P0 | A (re-verify) | Planned |
| G5-03 | P0 | A (re-verify) | Planned |
| G5-04 | P0 | A | Planned — **New** |
| G5-05 | P1 | B | Planned |
| G5-06 | P0 | B | Planned / reusable G2 |
| G5-07 | P0 | B | Planned — dual packaging |
| G5-08 | P0 | B | Planned / reusable G2–G3 |
| G5-09 | P0 | B | Planned / reusable |
| G5-10 | P1 | B | Planned — script reuse |
| G5-11 | P0 | B | Planned / reusable G4 |
| G5-12 | P0 | B | Planned — dual packaging |
| G5-13 | P0 | B | **Technical PASS** — B4 evidence |
| G5-14 | P0 | B | Planned / reusable G4-B8 |
| G5-15 | P0 | C | Planned / reusable G4 |
| G5-16 | P0 | C | Planned / reusable G4 |
| G5-17 | P0 | C | Planned / reusable G4 |
| G5-18 | P0 | C | Planned / reusable G4 (slice **D**) |
| G5-19 | P0 | C | Planned / reusable G4 (slice **H**) |
| G5-20 | P1 | — | **`DEFERRED_BY_CTO`** |
| G5-21 | P0 | C | Planned / reusable G4 |
| G5-22 | P0 | C | Planned / reusable G4-B8 |
| G5-23 | P0 | C | Planned / reusable G4-B8A |
| G5-24 | P1 | C | Planned — browser versioning UI |
| G5-25 | P0 | C | Planned / reusable G3 |
| G5-26 | P0 | C | Planned — dual browser deny |
| G5-27 | P0 | C | Planned / reusable G3 |
| G5-28 | P0 | D | Planned — regression pack |
| G5-29 | P0 | D | Planned — commercial locks |
| G5-30 | P0 | D | Planned — directive / C-BIND checklist |

**Counts:** 26 P0 · 4 P1 · of which **1 deferred (G5-20)** → **3 non-deferred P1** (G5-05, G5-10, G5-24).

---

## 5. G5-A — Harness and identity isolation

### Plan

1. Reuse `scripts/pilot/browser-cors-upload.mjs`, `browser-g3-playback.mjs`, and `seed-cors-harness-session.mjs` patterns.
2. Add a dual-context helper (proposed path only): `scripts/pilot/g5-dual-context.mjs` (or equivalent under `scripts/pilot/`) that opens two Chromium contexts with separate cookie jars.
3. Seed two synthetic actors/sessions (`moc:actor:g5-a-<run>`, `moc:actor:g5-b-<run>`) without live Privy UI.
4. Validate cookie isolation and `requireProfileAdmin` cross-deny (G5-01…04).
5. Define fixture inventory file (gitignored run manifest), environment guard (localhost DB `127.0.0.1:5434` / `moc_pilot_identity` only; refuse production), deterministic cleanup.
6. Document residual: seeded sessions ≠ Privy UI login proof.

### Artifacts (created under G5-A authorization)

| Artifact | Role |
| --- | --- |
| `scripts/pilot/g5a-lib.mjs` | Dual Chrome CDP contexts, seed/cleanup, DB guard |
| `scripts/pilot/g5a-run.mjs` | G5-A orchestrator |
| `scripts/pilot/g5a-cleanup.mjs` | Recovery cleanup from run manifest |
| `docs/pilot/MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md` | Evidence |

### Entry criteria

- Explicit CTO authorization naming **G5-A**
- Local DEV target verified
- No production credentials or resources
- `HTTP_PUBLISH_DEV_ACTIVATION = false`
- Cleanup strategy reviewed

### Exit criteria

- Two contexts remain isolated
- Session authority cannot cross profiles
- No credentials/tokens/signed URLs in evidence
- Cleanup verified

### STOP

Identity leakage · unsafe target · missing cleanup capability · authorization failure · HTTP publish enabled

---

## 6. G5-B — Multi-artist Studio

### Plan

1. Reuse G5-A harness.
2. Create synthetic MASTER/PREVIEW media for both profiles (G5-06, G5-07).
3. Validate lifecycle and privacy (G5-08, G5-09); browser upload packaging (G5-10).
4. Exercise generic DRAFT flows for A and B (G5-11, G5-12, G5-14).
5. Browser catalog list/detail isolation (G5-13).
6. Cross-profile navigation/mutation attempts.
7. Confirm no CLEAVER-specific branch (G5-05 / feeds G5-30).

### Proposed artifacts (not created now)

| Artifact | Role |
| --- | --- |
| `scripts/pilot/g5-studio-isolation.mjs` | Dual Studio catalog / cross-nav |
| Vitest packaging under `lib/domain/release/` or `lib/pilot/` only if CTO auth allows new tests | Dual DRAFT packaging |
| `docs/pilot/MOC-PILOT-002C-D6-G5-B-MULTIARTIST-EVIDENCE.md` | Evidence (future) |

### Entry criteria

- G5-A technical PASS
- Separate CTO authorization for **G5-B**

### Exit criteria

- Both artists use the same generic product path
- No cross-profile data visibility
- No unauthorized media reference reuse
- All synthetic resources inventoried and cleaned

### STOP

Isolation failure · public MASTER exposure · cleanup failure · CLEAVER-only path · authorization failure

---

## 7. G5-C — Playback, rights and versioning

### Plan

1. PREVIEW grants for owner (G5-25).
2. Cross-profile playback deny (G5-26).
3. MASTER deny on PREVIEW path (G5-27).
4. Reuse G4 policy/consent evidence with dual-artist packaging where needed (G5-15…17).
5. Domain publish without HTTP activation (G5-18, slice **D**).
6. HTTP publish fail-closed (G5-19, slice **H**).
7. Immutable PUBLISHED + successor DRAFT (G5-21, G5-22); browser versioning UI if present (G5-24).
8. PostgreSQL one-successor uniqueness (G5-23).
9. **Do not run G5-20.** Leave as `DEFERRED_BY_CTO`.

### Proposed artifacts (not created now)

| Artifact | Role |
| --- | --- |
| Adapt `browser-g3-playback.mjs` for dual deny/allow | G5-25/26 browser packaging |
| Existing Vitest suites cited + thin dual wrappers if authorized | G5-15…23, 27 |
| `docs/pilot/MOC-PILOT-002C-D6-G5-C-SECURITY-EVIDENCE.md` | Evidence (future) |

### Entry criteria

- G5-B technical PASS
- Separate CTO authorization for **G5-C**

### Exit criteria

- Rights and privacy invariants hold
- No unauthorized publication
- Version chain remains linear
- Commercial locks unchanged
- G5-20 formally deferred in evidence

### STOP

Policy/consent bypass · unauthorized HTTP activation · commercial unlock · running G5-20 · authorization failure

---

## 8. G5-D — Regression and technical closure

### Plan

1. Reconcile G5-01…G5-30 against executed results.
2. Label each case: `PASS` · `FAIL` · `SKIP` · `DEFERRED_BY_CTO` · `BLOCKED` · `REUSED_HISTORICAL` (with citation).
3. Run only suites authorized for G5-D (typically full `npm test` + documented gated lives if approved).
4. Verify all **26 P0** cases.
5. Evaluate **three non-deferred P1** (G5-05, G5-10, G5-24); exceptions need explicit CTO note.
6. Record G5-20 as **`DEFERRED_BY_CTO`**, never PASS.
7. Validate PostgreSQL and R2 cleanup inventories.
8. Record residual risks.
9. Prepare evidence package for CTO review.

### Proposed artifacts (not created now)

| Artifact | Role |
| --- | --- |
| `docs/pilot/MOC-PILOT-002C-D6-G5-D-REGRESSION-EVIDENCE.md` | Reconciliation table |
| `docs/pilot/MOC-PILOT-002C-D6-G5-EVIDENCE.md` | Package index |

### Entry criteria

- G5-C technical PASS
- Separate CTO authorization for **G5-D**

### Exit criteria

- All P0 pass
- Non-deferred P1 pass or explicit exception
- G5-20 remains deferred
- No unauthorized changes or activation
- Evidence complete and reproducible

### STOP

Any P0 failure · silent redefinition of deferred G5-20 as PASS · missing cleanup · authorization failure

**Technical PASS ≠ G5 ACCEPTED.**

---

## 9. Environment and fixtures

| Resource | Requirement |
| --- | --- |
| Postgres live | `127.0.0.1:5434` / `moc_pilot_identity` only; refuse other hosts |
| PGlite / ephemeral | Preferred for non-R2 automated cases |
| R2 | DEV bucket only (`moc-media-dev`); prefix `dev-verify/g5/<run>/` |
| Next DEV | Localhost; no `MOC_HTTP_PUBLISH_DEV=1` |
| Sessions | Synthetic Actor A/B; gitignored state files; never print tokens |
| Media | Synthetic bytes only |
| Inventory | Per-run manifest of actor/profile/asset/release/object keys |
| Cleanup | Leaf-first: child releases → origin → media assets/objects → profile → actor → revoke sessions |

---

## 10. Evidence naming

| Future doc | Marker it may support |
| --- | --- |
| `MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md` | `…G5_A_HARNESS_PASS` |
| `MOC-PILOT-002C-D6-G5-B-MULTIARTIST-EVIDENCE.md` | `…G5_B_MULTIARTIST_PASS` |
| `MOC-PILOT-002C-D6-G5-C-SECURITY-EVIDENCE.md` | `…G5_C_SECURITY_PASS` |
| `MOC-PILOT-002C-D6-G5-D-REGRESSION-EVIDENCE.md` | `…G5_D_REGRESSION_PASS` |
| `MOC-PILOT-002C-D6-G5-EVIDENCE.md` | `…G5_EVIDENCE_PASS` |

Evidence must separate: authorization record · commands run · results · reuse citations · cleanup proof · residual risks · exclusions.

---

## 11. Risk register

| ID | Risk | Mitigation |
| --- | --- | --- |
| R-G5-01 | Seeded sessions do not prove Privy UI | Document as accepted residual under D-G5-01 |
| R-G5-02 | Shared DEV DB/R2 pollution | Run inventory + mandatory cleanup; STOP if cleanup fails |
| R-G5-03 | Accidental HTTP publish activation | Constant stays false; G5-20 deferred; STOP if constant flips |
| R-G5-04 | Treating historical G1–G4 as G5 PASS without re-verify | G5-D requires explicit `REUSED_HISTORICAL` vs newly executed |
| R-G5-05 | CLEAVER special-casing creep | G5-05 / G5-30 checklist; synthetic IDs only |
| R-G5-06 | Legacy PUBLISHED writers in fixtures | Do not use them for G5 happy paths; keep G4 residual noted |
| R-G5-07 | Flaky live R2 / browser | Gate lives; capture artifacts without secrets |
| R-G5-08 | Scope creep into G6 / Fan / checkout | Explicit exclusions; G5-29 asserts locks |

---

## 12. Rollback and cleanup strategy

1. Prefer create → assert → cleanup in the same authorized run.
2. On failure, still attempt cleanup; record leftovers in evidence.
3. Rollback of harness scripts: delete or revert only authorized G5 script additions; do not rewrite G2/G3 historical scripts in place without preserving behavior.
4. Never leave `HTTP_PUBLISH_DEV_ACTIVATION = true`.
5. Never leave production-targeted env vars set for G5 runs.
6. If R2 objects remain, list keys under `dev-verify/g5/<run>/` and delete; attest empty prefix or known leftovers.

---

## 13. Authorization matrix

| Action | Required authorization |
| --- | --- |
| Plan / design docs (this file) | Design decisions 2026-11-10 — done |
| Implement or execute G5-A | Explicit CTO auth naming G5-A |
| Implement or execute G5-B | G5-A PASS + CTO auth G5-B |
| Implement or execute G5-C | G5-B PASS + CTO auth G5-C |
| Implement or execute G5-D | G5-C PASS + CTO auth G5-D |
| Emit any `G5_*_PASS` marker | Matching gate evidence + that gate’s auth |
| Accept G5 for DEV | Separate human CTO declaration |
| Run G5-20 / enable HTTP publish | Separate activation decision (not part of current design) |
| Start G6 | Separate CTO authorization |
| Commit / push / merge / deploy | Explicit human instruction |

---

## 14. Open decisions and unresolved dependencies

| Item | Status |
| --- | --- |
| Authorize G5-A implementation | **Done** — executed; `HARNESS_PASS` |
| Authorize G5-B implementation | **Open** — AWAIT CTO |
| Whether G5-B browser catalog proof needs Next UI selector contracts | Open until G5-B |
| Whether G5-24 UI “new version” control exists as a first-class Studio CTA | Open — audit during G5-C; if absent, P1 exception or minimal UI affordance requires separate auth |
| Declaring `@playwright/test` | **Closed for now** — reuse scripts only (D-G5-02) |
| Live Privy UI login | **Closed for G5** — synthetic sessions (D-G5-01); residual accepted |
| G5-20 | **Closed as deferred** (D-G5-03) |
| G6 | Not authorized |

---

## 15. Documentary updates in this planning cycle

| Document | Change |
| --- | --- |
| This file | Created |
| [G5 technical scope](./MOC-PILOT-002C-D6-G5-TECHNICAL-SCOPE.md) | Status → DESIGN_APPROVED; record approved decisions; implementation still not authorized |
| [G5 test matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) | Status → DESIGN_APPROVED; G5-20 → DEFERRED_BY_CTO; close open harness/Privy blockers that the CTO decided |
| Hub indexes | Register this plan |

Test identifiers G5-01…G5-30 are preserved. No case is marked passed.

---

## STOP — AWAIT CTO IMPLEMENTATION AUTHORIZATION

Do not implement G5-A…D.  
Do not execute tests.  
Do not create sessions, actors, profiles, or media.  
Do not modify application code, Prisma, migrations, package dependencies, test scripts, or infrastructure in this planning cycle beyond documentation.  
Do not activate HTTP publish.  
Do not start G6.  
Do not commit, push, merge, or deploy.
