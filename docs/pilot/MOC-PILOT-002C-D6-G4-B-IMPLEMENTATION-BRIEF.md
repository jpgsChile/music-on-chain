# MOC-PILOT-002C — D6-G4-B Implementation Brief (Release Publishing)

| Field | Value |
|-------|-------|
| **Purpose** | Executable implementation plan for G4-B after CTO review of G4-A audit and proposed architectural decisions. |
| **Dependencies** | [G4-A domain audit](./MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [G2/G3 evidence](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) · [Generic Artist Studio](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) |
| **Status** | Decisions **ACCEPTED**; gate **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`** (CTO 2026-11-05); HTTP publish inactive; G5–G6 not authorized |
| **Owner** | Architecture / Backend / Studio |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [G4-B1](./MOC-PILOT-002C-D6-G4-B1-EVIDENCE.md) · [G4-B2](./MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md) · [G4-B3](./MOC-PILOT-002C-D6-G4-B3-EVIDENCE.md) · [G4-B4](./MOC-PILOT-002C-D6-G4-B4-EVIDENCE.md) · [G4-B5](./MOC-PILOT-002C-D6-G4-B5-EVIDENCE.md) · [G4-B6](./MOC-PILOT-002C-D6-G4-B6-READINESS-EVIDENCE.md) · [G4-B6A](./MOC-PILOT-002C-D6-G4-B6A-ACTIVATION-CANDIDATE.md) · [G4-B6B](./MOC-PILOT-002C-D6-G4-B6B-LIVE-HTTP-EVIDENCE.md) · [G4 evidence](./MOC-PILOT-002C-D6-G4-EVIDENCE.md) · [G4-B8](./MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md) · [G4-B8A](./MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md) · [G4 acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) · [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [Media data model](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md -->

## Authorization gate

1. CTO marked G4-B authorized for DEV implementation.  
2. Decisions **D-G4-01…07** are **ACCEPTED** (2026-11-05, CTO — human approval in conversation). Scope: **DEV only**.  
3. G4-A audit remains ACCEPTED (`MOC_PILOT_002C_D6_G4_A_AUDIT_PASS`).  
4. **HTTP publish endpoint for end users remains inactive** (`HTTP_PUBLISH_DEV_ACTIVATION = false`). Domain policy may evaluate ACCEPTED rules. Commercial activation, production, commit, push, merge, and deploy are **not** authorized. B7 recorded G4 **BLOCKED**. B8 closed those two gaps. B8A added the unique index.  
5. After B8A, the CTO accepted the gate for DEV: **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`** ([acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md)). That acceptance does not authorize G5, G6, HTTP publish, commerce, production, or a commit.

## Architectural decisions — ACCEPTED

Status of every row: **`ACCEPTED`** (CTO, 2026-11-05). Source: explicit human CTO approval communicated in conversation. Scope: DEV implementation and tests.

| ID | Decision | Rationale (audit) | Implementation implication |
| --- | --- | --- | --- |
| **D-G4-01** | **MASTER READY obligatorio por track** | Masters must be durable private objects before catalog publish (D1-B / G2) | Each `MusicTrack` references a READY `MediaAsset` of kind MASTER; publish denies otherwise |
| **D-G4-02** | **PREVIEW READY obligatorio por track** | Pilot catalog + G3 playback need a READY PREVIEW | Each track references a READY PREVIEW `MediaAsset`; publish denies otherwise |
| **D-G4-03** | **Consentimiento verificable por participante**; la aceptación del administrador **no** sustituye la de terceros | D3; dual consent models today unused at publish | Solo creator: self-consent record OK. Multi-party: each non-admin participant must have verifiable consent/accept; admin cannot consent *on behalf of* others |
| **D-G4-04** | **Splits en enteros basis points**, total **exactamente 10.000**; migración **aditiva** desde Float; **sin redondeos silenciosos** | Float `revenueSharePercent` drifts; economics already thinks in bps | Add `revenueShareBps Int`; publish requires Σ bps = 10000; reject Float→bps conversions that need rounding; fail closed if legacy Float cannot map exactly |
| **D-G4-05** | **Releases PUBLISHED inmutables**; cambios mediante **nueva versión** | Rights safety; avoid silent rewrite of published economics/media | No PATCH of PUBLISHED content; edits = new DRAFT version / supersede link; prior PUBLISHED retained |
| **D-G4-06** | **Releases históricos preservados**; backfill **solo** cuando ownership sea inequívoco | Existing rows are already PUBLISHED without MediaAsset/consent | Do not force re-publish; grandfather readable; backfill `artistProfileId` (etc.) only when Actor↔Profile mapping is unique and unambiguous |
| **D-G4-07** | **Mint NFT fuera del camino crítico**; **DRAFT persistido antes** de cualquier operación externa | Stub mint today; mint-before-DB breaks atomicity | Persist DRAFT first; optional mint only after durable DRAFT (or out-of-band); never block/compensate catalog on stub/chain |

### CTO response log

| ID | Outcome | Date | Authority | Notes |
| --- | --- | --- | --- | --- |
| D-G4-01 | **ACCEPTED** | 2026-11-05 | CTO | DEV scope; no production |
| D-G4-02 | **ACCEPTED** | 2026-11-05 | CTO | DEV scope; no production |
| D-G4-03 | **ACCEPTED** | 2026-11-05 | CTO | Individual verifiable consent; no admin-on-behalf |
| D-G4-04 | **ACCEPTED** | 2026-11-05 | CTO | Exact 10.000 bps |
| D-G4-05 | **ACCEPTED** | 2026-11-05 | CTO | PUBLISHED immutable |
| D-G4-06 | **ACCEPTED** | 2026-11-05 | CTO | Historical preserve + selective backfill |
| D-G4-07 | **ACCEPTED** | 2026-11-05 | CTO | DRAFT before mint |

Audit background: [G4-A §6](./MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md).

## 1. Goals

- **Persist ≠ publish** (D3).  
- Server-side publish policy with AuthZ, media READY, splits=10000 bps, per-participant consent.  
- Wire MediaAsset (G2) into release tracks/cover.  
- Keep Fan, checkout, deposits, C-BIND, G5/G6 out of scope.  
- **PUBLISHED ≠ commercial enablement** (checkout/deposits remain locked).

## 2. Required implementation additions (subject to CTO accept of decisions)

These are **in scope for G4-B design** once authorized; not executed in G4-A:

1. **`MusicRelease.artistProfileId`** with additive FK → `ArtistProfile` (nullable initially; backfill only when ownership is unambiguous — D-G4-06).  
2. **Explicit reconciliation** of the two consent mechanisms (`ParticipationInvite.consentPayloadHash` vs `RightsConsent` / claim lattice): document which gate applies at publish; forbid admin-on-behalf for third parties (D-G4-03).  
3. **Idempotency** for create DRAFT and for publish (idempotency keys scoped to profile/actor).  
4. **Prohibit `blob:` and `data:`** as persistent audio references (reject in API; covers may not use `data:` as authority once COVER MediaAsset is required).  
5. **Separate PUBLISHED from commercial enablement**: publishing a release must not unlock Fan checkout, live payments, or deposits.  
6. **Validate MASTER remains private**: publish/read paths must not emit permanent public master URLs; anonymous GET of master objects must remain denied (align G2/G3).

## 3. Incremental slices (recommended order)

### Slice B0 — Decisions lock — **DONE** (2026-11-05)

CTO marked D-G4-01…07 **ACCEPTED**. Response log filled. Domain may evaluate ACCEPTED rules. HTTP publish was exercised in B6B and restored inactive. G4 remains BLOCKED.

### Slice B1 — Schema additive — **DONE** ([evidence](./MOC-PILOT-002C-D6-G4-B1-EVIDENCE.md))

- Default `MusicRelease.status` → `DRAFT` (existing PUBLISHED rows unchanged).  
- **`artistProfileId` FK** (additive, nullable + selective backfill).  
- Track/cover MediaAsset FKs (`masterMediaAssetId`, `previewMediaAssetId`, optional `coverMediaAssetId`).  
- `Participation.revenueShareBps Int?` additive beside Float; no silent Float round into bps.  
- Publish + draft idempotency keys.  
- Version / supersedes fields for D-G4-05.  
- `@@unique([releaseId, actorRef])` on Participation.  
- Migration + down.sql applied on DEV. **Do not** rewrite historical PUBLISHED content.  
- Residual: `persistMusicRelease` still writes explicit PUBLISHED (deferred to B2).

### Slice B2 — Domain services — **FOUNDATION DONE** ([evidence](./MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md))

| Module | Responsibility |
| --- | --- |
| `lib/domain/release/publishPolicy.ts` | Pure evaluate publish readiness (media, bps, consent, AuthZ); default gate inactive |
| `lib/domain/release/publishService.ts` | Transactional DRAFT→PUBLISHED; idempotent; requires `activateProposedRules` |
| `lib/domain/release/draftService.ts` | Create/update DRAFT; idempotent; not on `/api/releases` yet |
| `lib/domain/release/consentReconcile.ts` | Map invite vs RightsConsent to a single publish gate |
| Extend `releaseRepository.ts` | Deferred to B3 — `persistMusicRelease` still legacy PUBLISHED |

Use `requireProfileAdmin` once releases are profile-scoped. D-G4-01…07 are ACCEPTED for domain evaluation. The sentence that forbade treating them as ACCEPTED described the pre-2026-11-05 gate and is retired.

### Slice B3 — API — **DONE** ([evidence](./MOC-PILOT-002C-D6-G4-B3-EVIDENCE.md))

| Endpoint | Behavior |
| --- | --- |
| `POST /api/releases` | Create **DRAFT** only (idempotent) |
| `PATCH /api/releases/:id` | Update **DRAFT** only (reject PUBLISHED — D-G4-05) |
| `POST /api/releases/:id/publish` | **Inactive.** Domain rules are ACCEPTED; the HTTP constant stays false. A client cannot activate it |
| `GET /api/releases` | Profile-scoped list; no signed media URLs |

Reject client `actorRef` / `storageKey` as authority. Reject `blob:` / `data:` audio refs. Never return access keys or storage keys.

### Slice B4 — Wizard — **DONE** ([evidence](./MOC-PILOT-002C-D6-G4-B4-EVIDENCE.md))

- Steps 1–2: `uploadDurableMedia` for COVER / MASTER; PREVIEW optional for incomplete DRAFT.  
- Removed mint + `savePublishedRelease` from critical save path.  
- Primary CTA = **Guardar borrador**. Publish stays off because HTTP activation is false. Decisions are no longer PROPOSED.  
- Do not enable Fan checkout or deposits.

### Slice B5 — Consent reconciliation — **DONE** ([evidence](./MOC-PILOT-002C-D6-G4-B5-EVIDENCE.md))

- Single publish-time verdict: `ParticipationConsentRecord` + invite acceptance + optional RightsConsent via `consentReconcile`.  
- Solo: owner self-consent with versioned statement (server-computed hash).  
- Multi: each participant consents individually; admin cannot accept for third parties.  
- HTTP publish endpoint **not** enabled (B6).

### Slice B6 — Privacy & commercial separation

- Assert MASTER MediaAssets stay non-public (policy test / live deny probe in DEV).  
- Assert PUBLISHED does not flip checkout/deposit flags or Fan library grants.

### Slice B7 — Tests & evidence — **BLOCKED** ([evidence](./MOC-PILOT-002C-D6-G4-EVIDENCE.md))

- Policy, postgres, and HTTP packs for criteria 1–6 and 8–13 are demonstrated.
- At B7, criterion 7 had no successor API and `npm test` was not green. Marker then: **`MOC_PILOT_002C_D6_G4_BLOCKED`**.
- B8 added `POST /api/releases/:id/versions` and cleared that regression. Marker: **`MOC_PILOT_002C_D6_G4_B8_REMEDIATION_PASS`**. The gate was not accepted at that pass.
- B8A added PostgreSQL uniqueness. The CTO accepted G4 for DEV afterward.

## 4. Files likely affected

| Area | Paths |
| --- | --- |
| Prisma | `prisma/schema.prisma`, new migration under `prisma/migrations/` |
| Domain | `lib/domain/releaseRepository.ts`, new `lib/domain/release/*` |
| Auth | `lib/auth/requireProfileAdmin.ts` (reuse) |
| API | `app/api/releases/**` |
| Wizard | `lib/upload/useSongUploadWizard.ts`, `components/release-wizard/*`, `types/upload.ts` |
| Media | `lib/media/durableUpload.ts` (G2) |
| i18n | `lib/i18n.ts` |
| Docs | G4 evidence + plan markers |

## 5. Acceptance criteria (G4-B PASS — only after CTO ACCEPTED decisions + implementation)

1. Create release → **DRAFT** (idempotent); no commercial unlock.  
2. Publish without READY MASTER per track (D-G4-01) → deny.  
3. Publish without READY PREVIEW per track (D-G4-02) → deny.  
4. Publish with Σ bps ≠ 10000 or non-exact Float migration → deny (D-G4-04).  
5. Publish without per-participant verifiable consent (D-G4-03) → deny.  
6. Duplicate create DRAFT / publish → idempotent.  
7. PATCH PUBLISHED content → deny; changes via new version (D-G4-05).  
8. Historical PUBLISHED preserved; selective backfill only (D-G4-06).  
9. No mint before DRAFT; mint not on critical path (D-G4-07).  
10. No `blob:` / `data:` as durable audio refs.  
11. MASTER anonymous access denied; no permanent public master URL.  
12. Cross-profile / unauthenticated → deny.  
13. G1–G3 regressions green; Fan/checkout/deposits remain locked.  

## 6. Test plan (minimum)

| Test | Assert |
| --- | --- |
| Policy unit | Media, bps, consent, AuthZ, immutability |
| Postgres | DRAFT create; publish; denies; idempotency; versioning |
| HTTP | 401/403/404; reject blob/data audio |
| Privacy | MASTER public GET denied |
| Commercial | PUBLISHED does not enable checkout/deposits |
| Regression | G1/G2/G3 packs |

Synthetic media only. No mass load.

## 7. Out of scope

G5 E2E multi-artist · G6 pilot checklist · Fan experience · checkout · deposits · production deploy · DRM · transcoding · public CDN · executing migrations in this document phase.

## STOP

**D-G4-01…07 = ACCEPTED** (CTO 2026-11-05, DEV). G4 = **`MOC_PILOT_002C_D6_G4_ACCEPTED_DEV`**. HTTP publish remains **inactive**.  
Do **not** start G5/G6 or enable commercial publish, production, commit, push, merge, or deploy.
