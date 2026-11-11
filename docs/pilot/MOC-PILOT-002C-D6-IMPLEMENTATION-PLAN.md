# MOC-PILOT-002C — D6 implementation readiness plan

| Field | Value |
|-------|-------|
| **Purpose** | Incremental, auditable gates G1–G6 for R2 private media + DRAFT publish. |
| **Dependencies** | [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md) · [Media data model](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) · [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [FinOps](./MOC-PILOT-002C-R2-FINOPS.md) · [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) |
| **Status** | Active — **G1–G3 ACCEPTED**; **D-G4-01…07 ACCEPTED**; **G4 `ACCEPTED_DEV`**; HTTP publish inactive; G5–G6 not authorized |
| **Owner** | Technical Product Manager / Principal Architect |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [G1](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) · [G2](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) · [G3](./MOC-PILOT-002C-D6-G3-EVIDENCE.md) · [G4-A audit](./MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md) · [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [G4-B1](./MOC-PILOT-002C-D6-G4-B1-EVIDENCE.md) · [G4-B2](./MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md) · [G4-B3](./MOC-PILOT-002C-D6-G4-B3-EVIDENCE.md) · [G4-B4](./MOC-PILOT-002C-D6-G4-B4-EVIDENCE.md) · [G4-B5](./MOC-PILOT-002C-D6-G4-B5-EVIDENCE.md) · [G4-B6](./MOC-PILOT-002C-D6-G4-B6-READINESS-EVIDENCE.md) · [G4-B6A](./MOC-PILOT-002C-D6-G4-B6A-ACTIVATION-CANDIDATE.md) · [G4-B6B](./MOC-PILOT-002C-D6-G4-B6B-LIVE-HTTP-EVIDENCE.md) · [G4 evidence](./MOC-PILOT-002C-D6-G4-EVIDENCE.md) · [G4-B8](./MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md) · [G4-B8A](./MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md) · [G4 acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) · [Generic Studio](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) · [UX-001](./MOC-PILOT-002C-UX001-CONTAINMENT.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md -->

## Decision posture

| Decision | State |
| --- | --- |
| D1-B, D2, D3, D4, D5, D7 | **CTO approved** |
| **D6-G1** Authorization & Media Architecture | **ACCEPTED** — [evidence](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) |
| **D6-G2** R2 Private Upload | **ACCEPTED** (`D6_G2_PASS`) — [evidence](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) |
| **D6-G3** Controlled Playback | **ACCEPTED** (`D6_G3_PASS`) — [evidence](./MOC-PILOT-002C-D6-G3-EVIDENCE.md) |
| **D6-G4-A** Domain audit & design | **AUDIT_PASS** — [audit](./MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md) · [brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) |
| **D6-G4-B1** Schema / DRAFT foundation | **PASS** — [evidence](./MOC-PILOT-002C-D6-G4-B1-EVIDENCE.md) |
| **D6-G4-B2** Domain policy foundation | **FOUNDATION_PASS** — [evidence](./MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md) |
| **D6-G4-B3** DRAFT-first HTTP API | **DRAFT_API_PASS** — [evidence](./MOC-PILOT-002C-D6-G4-B3-EVIDENCE.md); publish fail-closed |
| **D6-G4-B4** Wizard DRAFT + durable media | **DRAFT_WIZARD_PASS** — [evidence](./MOC-PILOT-002C-D6-G4-B4-EVIDENCE.md) |
| **D6-G4-B5** Consent & rights governance | **CONSENT_PASS** — [evidence](./MOC-PILOT-002C-D6-G4-B5-EVIDENCE.md); HTTP publish inactive |
| **D6-G4-B6** Publish readiness | **READINESS_PASS** — [evidence](./MOC-PILOT-002C-D6-G4-B6-READINESS-EVIDENCE.md); HTTP publish inactive |
| **D6-G4-B6A** HTTP activation candidate | **ACTIVATION_READY** — [evidence](./MOC-PILOT-002C-D6-G4-B6A-ACTIVATION-CANDIDATE.md); HTTP publish inactive |
| **D6-G4-B6B** Live DEV HTTP publish | **LIVE_HTTP_PASS** — [evidence](./MOC-PILOT-002C-D6-G4-B6B-LIVE-HTTP-EVIDENCE.md); activation restored off |
| **D6-G4-B7** Final verification | **BLOCKED** at that pass — [evidence](./MOC-PILOT-002C-D6-G4-EVIDENCE.md). Gaps later closed in B8 |
| **D6-G4-B8** Successor version + regression | **REMEDIATION_PASS** — [evidence](./MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md). Gate not yet accepted at that pass |
| **D6-G4-B8A** DB successor uniqueness | **DB_INTEGRITY_PASS** — [evidence](./MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md). One direct child. Gate not yet accepted at that pass |
| **D6-G4 closure** Human DEV acceptance | **`ACCEPTED_DEV`** — [acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md). After B8A. HTTP publish stays off |
| **D6-G5…G6** | **Not authorized** |

D-G4-01…07 are **ACCEPTED** (CTO 2026-11-05, DEV). **G4 is `MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`.** HTTP publish for end users remains inactive. G5, G6, production, commit, push, merge, and deploy are not authorized by that acceptance.

## Effort model

- Estimates are **person-days** of focused engineering (+ QA share called out).
- **Calendar duration** assumes ~1.5–2 concurrent engineers where parallelizable; single-threaded critical path noted.
- Uncertainty: ±30% until first R2 sandbox spike in G2.
- No calendar ship date promised without D6 approval date and staffing.

### Totals (planning)

| Gate | Person-days | Calendar (2 eng, indicative) |
| --- | --- | --- |
| G1 | 5–7 | ~1 week |
| G2 | 8–12 | ~1.5–2 weeks |
| G3 | 5–8 | ~1 week |
| G4 | 7–10 | ~1.5 weeks |
| G5 | 5–7 | ~1 week |
| G6 | 4–6 | ~1 week |
| **Sum** | **34–50** | **~7–10 weeks** critical path if mostly serial after G1 |

**Parallelism:** G6 visual UX-001 / responsive can overlap late G4–G5. Threat-model tests embedded in G2–G5. FinOps alerts in G2/G6.

**Critical path:** G1 → G2 → G3 → G4 → G5 → (G6 pilot checklist).

**Indicative pilot window:** if D6 approved on day 0 with 2 engineers, private Studio media pilot readiness **≈ 8–10 calendar weeks** later — **only if** staffing holds and R2 access is granted in week 1. Not a commitment.

---

## G1 — Authorization & Media Architecture — **PASS**

| Item | Content |
| --- | --- |
| **Status** | **`MOC_PILOT_002C_D6_G1_PASS`** — see [G1 evidence](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) |
| **Delivered** | `evaluateProfileAdmin` / `requireProfileAdmin`; `getProfileById`; `lib/domain/media` port + types + errors; unit tests |
| **Data** | TypeScript `MediaAssetRef` only — **no Prisma migration** |
| **Not delivered** | R2 adapter, upload/playback routes, MediaAsset table |

---

## G2 — R2 Private Upload — **CODE_PASS_INTEGRATION_PENDING**

| Item | Content |
| --- | --- |
| **Status** | **`MOC_PILOT_002C_D6_G2_CODE_PASS_INTEGRATION_PENDING`** — [evidence](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) |
| **Delivered** | MediaAsset migration (additive); R2 adapter; intent/complete APIs; SHA-256 verify on GetObject; memory + postgres tests; `uploadDurableMedia` helper |
| **Pending for full PASS** | Live upload against private R2 DEV bucket |
| **Not delivered** | Playback (G3); DRAFT publish (G4); wizard auto-upload UX end-to-end |

---

## G3 — Controlled Playback

| Item | Content |
| --- | --- |
| **Deps** | G2 READY assets |
| **Files** | Extend `contentAccess` capability claims; generalize `app/api/content/audio` or `app/api/media/play`; Studio player |
| **Data** | Read-grant audit optional |
| **Risks** | TTL abuse; Range edge cases; master exposure |
| **Auto tests** | Owner play OK; cross-profile deny; expired grant deny; master vs preview kind enforcement |
| **Manual** | Play preview in Studio; confirm master not permanently URL-linked |
| **Acceptance** | Short-lived grants only; masters never public ACL |
| **Effort** | 5–8 pd |
| **Calendar** | ~5–8 days |
| **STOP** | Requirement for public unauthenticated streaming (conflicts D4/D1-B) |

---

## G4 — Release Publishing

Split into **G4-A** (audit/design — done) and **G4-B** (B1–B8A). B7 was **BLOCKED**. B8 and B8A closed the gaps. The CTO then accepted G4 for DEV.

| Item | Content |
| --- | --- |
| **Deps** | G1–G3 ACCEPTED; G4-A audit; CTO decisions D-G4-01…07 |
| **G4-A deliverables** | [Domain audit](./MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md) · [Implementation brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) |
| **G4-B files (planned)** | `releaseRepository.ts`, publish policy/service, `/api/releases` DRAFT+publish, wizard durable media, additive migration |
| **Data** | Status machine; `publishedAt` only on publish; MediaAsset FKs |
| **Risks** | Legacy PUBLISHED rows; Float splits; mint-before-persist; consent dual models |
| **Auto tests (G4-B)** | Create → DRAFT; publish without consent fails; splits ≠100 fails; media missing fails; happy path publish |
| **Acceptance** | **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`** — [record](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md). Checkout stays locked |
| **Effort** | 7–10 pd (B) |
| **STOP** | Do not start G5 from this row. HTTP publish stays inactive |

---

## G5 — Generic Artist E2E

| Item | Content |
| --- | --- |
| **Deps** | G1–G4 |
| **Files** | E2E/harness tests; fixtures **not** CLEAVER-hardcoded as sole path |
| **Data** | Two ArtistProfiles, two Actors |
| **Risks** | Test env flakiness; shared R2 pollution |
| **Auto tests** | Two artists isolate uploads/releases/playback; cross access denied |
| **Manual** | Onboarding both profiles |
| **Acceptance** | D2 generic MVP criterion met without artist-specific code |
| **Effort** | 5–7 pd |
| **Calendar** | ~5–7 days |
| **STOP** | Isolation fails; CLEAVER special-casing creeps in |

---

## G6 — Pilot Readiness

| Item | Content |
| --- | --- |
| **Deps** | G5; UX-001 visual; D4 (no Fan sprint) |
| **Files** | Docs runbook; responsive nav minimal; QA checklist for 5 artists |
| **Data** | Dev/staging bucket hygiene |
| **Risks** | Scope creep into Fan/checkout |
| **Auto tests** | Regression identity + deposit policy + media deny |
| **Manual** | UX-001 visual; Studio mobile smoke; 5-artist dry-run checklist |
| **Acceptance** | Private pilot checklist signed; D5 still locked; visual UX-001 done |
| **Effort** | 4–6 pd |
| **Calendar** | ~4–6 days |
| **STOP** | Attempt to unlock checkout/deposits; missing visual UX-001 |

---

## Conditions to approve D6

CTO may approve D6 when:

1. This plan + architecture/threat/FinOps/data-model docs are accepted.
2. Staffing (≥1 eng full-time media path) and Cloudflare account ownership assigned.
3. Explicit written: **no** checkout/deposit unlock; **no** Fan media sprint; **no** C-BIND change.
4. Acceptance of MediaAsset recommendation (or documented alternate).
5. Acknowledgement of 34–50 pd / ~8–10 week indicative calendar under 2-eng assumption.
6. Separate approval still required before production bucket + real CLEAVER masters.

## Additional open decisions (do not block plan completeness)

1. COVER public after PUBLISH vs always grant-gated.
2. MASTER required for PUBLISH vs PREVIEW-only for pilot.
3. Multipart threshold (e.g. &gt;8 MB).
4. Whether G2 migration lands in same PR series as adapter.

## Marker linkage

Architecture packet complete → candidate marker  
`MOC_PILOT_002C_R2_ARCHITECTURE_PLAN_READY`  
Implementation remains blocked until **D6** written approval.
