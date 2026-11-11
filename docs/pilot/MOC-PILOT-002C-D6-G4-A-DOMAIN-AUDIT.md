# MOC-PILOT-002C — D6-G4-A Domain Audit (Release Publishing)

| Field | Value |
|-------|-------|
| **Purpose** | Verifiable audit of the real Release/Work/Track/Participation/Consent/Media model and Artist Studio publish wizard prior to G4-B implementation. |
| **Dependencies** | [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [G1](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) · [G2](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) · [G3](./MOC-PILOT-002C-D6-G3-EVIDENCE.md) · [Generic Artist Studio](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) · [Media data model](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) · [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_A_AUDIT_PASS`** |
| **Owner** | Architecture / Domain / Application Security / Product |
| **Last Updated** | 2026-11-04 |
| **Related Documents** | [G4-B implementation brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [C-BIND](../C-BIND.md) · Hub [docs/README.md](../README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_A_AUDIT_PASS`**

G4-B is **not** authorized by this marker. No migrations or publish implementation in this phase.

## 1. Pre-flight

| Check | Result |
| --- | --- |
| Path | `/home/pablo/Pablo/MoC/moc-pilot-002a` |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d547809169c938ac7b70a6e754c707fcbc0` |
| Worktree | G1/G2/G3 + UX-001 local changes preserved |
| Baseline tests | G1/G2/G3 unit pack **33 pass / 7 skipped**; typecheck **pass**; prisma validate **pass**; docs:validate **212** |

## 2. Executive finding (current vs target)

| Topic | Current code (verified) | Target (Generic Studio D3 / G4) |
| --- | --- | --- |
| Persist vs publish | `persistMusicRelease` writes `status: "PUBLISHED"` + `publishedAt: now()` in one transaction | Persist as **DRAFT**; explicit transition to **PUBLISHED** |
| Schema default | `MusicRelease.status` `@default("PUBLISHED")` | Default **DRAFT** (additive migration in G4-B) |
| Media | `MediaAsset` exists (G2); wizard types have `mediaAssetId` / `coverMediaAssetId` but publish path does **not** call durable upload | Require READY MediaAsset refs on publish |
| Cover | Stored as **data URL** string in `coverUrl` (or resolved URL) | Prefer COVER MediaAsset id; no operational blob:/data: as authority |
| Audio | Track `file` kept in React state; `previewUrl` is local blob; DB `MusicTrack.previewUrl` may store that string | Link MASTER/PREVIEW MediaAsset ids; no blob: in Postgres |
| AuthZ | `/api/releases` uses `requireActorSession`; ownership by `MusicRelease.actorRef` | Also `requireProfileAdmin` + ArtistProfile ownership once profile-centric |
| Consent | RightsClaim/RightsConsent + ParticipationInvite consent hashes exist; **not** gated on publish | PUBLISHED requires verified consents per D3 |
| Splits | Frontend `validateRoyaltySplits`; backend persists Float percentages **without** re-validating 100% | Server-side exact 100% policy |
| localStorage | `addExtraTrack` **before** API; `savePublishedRelease` after API; fan catalog can diverge from Postgres | Non-authoritative; must not gate catalog truth |

## 3. Domain model inventory (Prisma — real)

Source: `prisma/schema.prisma`.

### 3.1 Actor

| Aspect | Detail |
| --- | --- |
| ID | `actorRef` (String PK) |
| Relations | IdentityBinding[], ActorWallet[], ArtistProfile?, MusicRelease[], MediaAsset[] |
| Ownership | Human identity; not wallet |
| Services | `lib/auth/actorSession.ts`, C-BIND engine |
| Tests | Multiple under `lib/auth/*`, `lib/c-bind/*` |

### 3.2 ArtistProfile

| Aspect | Detail |
| --- | --- |
| ID | `id` cuid |
| Key fields | `actorRef?` unique, `wallet?` unique, `artisticName`, creative/royalty JSON |
| Relations | Actor?, MediaAsset[] |
| Ownership | MVP: single admin = `actorRef` (`requireProfileAdmin`) |
| Gap for G4 | **No FK** from MusicRelease → ArtistProfile; releases keyed by `actorRef` only |

### 3.3 MusicalWork

| Aspect | Detail |
| --- | --- |
| ID | cuid |
| Fields | `actorRef`, `title`, `createdAt` |
| Relations | MusicRelease[] |
| Notes | Created inside `persistMusicRelease` transaction; always **new Work per publish** (practical 1:1). `actorRef` is a plain string — **no FK** to `Actor` (unlike `MusicRelease.actorRef`). |

### 3.4 MusicRelease

| Aspect | Detail |
| --- | --- |
| ID | cuid |
| Fields | workId, actorRef, title, releaseType, language, genres, description, coverUrl?, **status default PUBLISHED**, soloCreator, pricingModels (JSON string), priceUsdc (**Float**), network, currency, tokenId?, publishedAt? |
| Relations | work, actor, tracks[], participations[] |
| Indexes | actorRef, workId |
| Repository | `lib/domain/releaseRepository.ts` — `persistMusicRelease`, `listReleasesByActor`, `resolveOwnedMusicalContext` |
| Endpoint | `GET/POST app/api/releases/route.ts` |
| Tests | Economics/participation/payments suites call `persistMusicRelease` (assume PUBLISHED) |

### 3.5 MusicTrack

| Aspect | Detail |
| --- | --- |
| ID | cuid |
| Fields | releaseId, title, version, durationSec?, explicit, lyrics, **previewUrl?**, position |
| Relations | MusicRelease (cascade delete) |
| Gap | **No MediaAsset FK**; no MASTER/PREVIEW kind |

### 3.6 Participation / ParticipationInvite

| Aspect | Detail |
| --- | --- |
| Participation | releaseId, displayName, email?, actorRef?, role, **revenueSharePercent Float** |
| Constraints | **No** `@@unique([releaseId, actorRef])` — same Actor could appear twice |
| Invite | tokenHash, consentPayloadHash?, consentVersion?, consentPurpose? (nullable for legacy) |
| Domain consent helpers | `lib/domain/sovereignty/consent.ts` (`VERIFIED` / `LEGACY_UNVERIFIED` / `STALE` / `ABSENT`) |
| Invite service | `lib/domain/participation/invite.ts` — owner-gated issue/accept; **not called by wizard** |
| Split enforcement | Server validates sum in **economics** (`fromParticipation.ts` bps) at revenue time — **not** at publish |
| Gap | Publish API does not require invites accepted / consent VERIFIED |

### 3.7 MediaAsset (G2)

| Aspect | Detail |
| --- | --- |
| Ownership | `artistProfileId` + `createdByActorRef` |
| Statuses | PENDING → … → READY / FAILED / DELETED |
| Kinds | MASTER / PREVIEW / COVER |
| Gap | Not referenced by MusicRelease/MusicTrack tables |

### 3.8 Rights* (sovereignty)

| Model | Role |
| --- | --- |
| RightsClaim | Versioned assertion; states include DRAFT (sovereignty, **not** MusicRelease status). `objectKind`/`objectId` are **free strings — no FK** to `MusicRelease` |
| RightsConsent | claimId + actorRef + payloadHash |
| RightsAgreement / Dispute / Evidence | Broader rights BC; DB CHECKs keep `legalTitle = false` |
| DomainRight | Older/simple model; persistence layer documents it is not the rights path |

Studio surface: `app/dashboard/sovereignty`, `app/api/studio/sovereignty`. **Disconnected** from release wizard publish.

**Two consent universes:** `ParticipationInvite.consentPayloadHash` (economic participation) vs `RightsConsent` (claim lattice). Nothing reconciles them at publish time.

Domain inventory corroboration: [Audit Release domain Prisma](9258ab8b-63e7-468d-8437-1967a1c24d3f).

### 3.9 Adjacent / missing

| Item | Status |
| --- | --- |
| Tables named `Release` / `Track` | Do not exist (use MusicRelease / MusicTrack) |
| `ReleaseMedia` join / MediaAsset FK | **Missing** — structural G4 gap #1 |
| Release DRAFT enum | Missing (free string; default PUBLISHED) |
| `GET/PATCH /api/releases/[id]`, separate publish route | **Missing** |
| `lib/domain/releaseRepository.test.ts` | **Missing** — publish covered only as setup in other suites |
| `SaleCheckoutOrder.releaseId` | Plain string, **no FK** to MusicRelease |
| Fan library ↔ MediaAsset | Out of G4 |

`requireProfileAdmin` exists for media routes; comment still says “future … release routes” — **releases API does not use it yet**.

## 4. Wizard end-to-end trace

### 4.1 UI entry

1. `app/dashboard/release/page.tsx` → `components/release-wizard/ReleaseWizard.tsx`
2. Hook: `lib/upload/useSongUploadWizard.ts` (`useReleaseWizard`)
3. Steps: StepGeneral → StepTracks → StepCollaborators → StepPricing → StepReview
4. Client validation: `lib/upload/validation.ts` (+ `validateRoyaltySplits`)

### 4.2 Publish sequence (current)

```mermaid
sequenceDiagram
  participant UI as ReleaseWizard
  participant NFT as mintSongNFT
  participant LS as localStorage + artistTracksStorage
  participant API as POST /api/releases
  participant Repo as persistMusicRelease
  participant DB as PostgreSQL

  UI->>UI: validate steps 1-4
  alt artistWallet present
    UI->>NFT: mintSongNFT stub (always tokenId "1")
    NFT-->>UI: success (real chain path commented out)
  end
  UI->>LS: addExtraTrack BEFORE API (blob audioUrl)
  UI->>UI: coverFile → data URL
  UI->>API: body metadata + tracks.previewUrl (often blob:)
  API->>API: requireActorSession (no domain validation)
  API->>Repo: persistMusicRelease
  Repo->>DB: MusicalWork + MusicRelease(status=PUBLISHED) + Tracks + Participations
  API-->>UI: release id
  UI->>LS: savePublishedRelease AFTER API
  UI->>UI: publishedId success
```

Wizard deep-trace (corroborating): [Trace Artist Studio wizard](3da45055-8a1e-4100-9e96-a2b93d64a8fb).

### 4.3 Observations

| Topic | Finding |
| --- | --- |
| Release create | Only on publish click via POST; no DRAFT save API; always new `MusicalWork` (never reuse) |
| Tracks | Nested create; audio **File** never uploaded to R2; `previewUrl` may persist **blob:** (unlike cover, which rejects blob in `resolveReleaseCoverUrl`) |
| Participations | Solo → 100% composer; multi → collaborators with `actorRef: null` (invites not emitted by wizard) |
| MediaAsset | Types ready (`types/upload.ts`); **UI not wired** to `uploadDurableMedia` (G2 evidence already noted) |
| localStorage | `moc-artist-extra-tracks` **before** API; `moc-published-releases` after; fan `TrackList` merges extras from localStorage |
| Status | Implicit PUBLISHED always (`@default("PUBLISHED")` + hardcode) |
| Mint | `lib/contracts/songNft.ts` is a **stub** (`tokenId: "1"`); without wallet, mint skipped and publish continues |
| Mid-flight failure | API fail after `addExtraTrack` leaves fan-visible orphan in localStorage; no compensation; retry creates another Work+Release (no idempotency) |
| `durationSec` | Client may send float from `audio.duration`; column is `Int?` — risk of Prisma reject / 500 after localStorage write |
| Backend validation | Minimal string casts; **no** split sum check; **no** media READY check; **no** consent check |
| AuthZ | Session Actor must match; GET foreign `actorRef` → 403. No `requireProfileAdmin` |
| G1–G3 impact on wizard | No logic change; only inert `mediaAssetId` / `coverMediaAssetId` fields in `types/upload.ts` |

## 5. Publication policy design (proposed — not implemented)

Server-side `evaluateReleasePublish` / `publishMusicRelease` should require:

1. Valid ActorSession  
2. Actor authorized for ArtistProfile (and release owned by that context)  
3. Release belongs to profile/actor  
4. ≥1 persisted MusicTrack  
5. Required MediaAssets READY (see open decisions D-G4-01/02)  
6. Participations sum **exactly** 100% (server)  
7. Applicable consents VERIFIED / not STALE  
8. Explicit status transition → PUBLISHED + `publishedAt`  
9. Idempotency key for publish  
10. Single DB transaction for status + invariants  

**READY_FOR_REVIEW:** recommend **computed** (not persisted) for pilot — derived when DRAFT meets media+splits+consent checklist; avoids extra state machine until product needs a review queue.

### Proposed MusicRelease statuses

| Status | Meaning |
| --- | --- |
| DRAFT | Editable working copy; not fan-visible |
| PUBLISHED | Explicit publish succeeded |
| UNPUBLISHED / ARCHIVED | Optional later — **out of G4-B minimum** unless D-G4-05 chooses otherwise |

Valid transitions (pilot): `DRAFT → PUBLISHED` (idempotent if already PUBLISHED with same payload hash). No blockchain/payments in this policy.

## 6. Decision matrix (recommendations only)

| ID | Topic | Current | Alternatives | Recommendation | Tech impact | Product impact | Risks | Legacy data |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **D-G4-01** | MASTER READY required | Not checked; File only in browser | (A) Required (B) Optional for pilot (C) Required only for download SKU | **A — required** for PUBLISHED | FK/track media link; publish gate | Aligns private masters (D1-B) | Blocks publish until G2 upload wired | Existing PUBLISHED rows lack MediaAsset — grandfather |
| **D-G4-02** | PREVIEW READY required | Not checked | (A) Required (B) Optional (C) Generate later | **A — required** for pilot catalog | Same as G3 playback path | Enables Studio preview | Same wiring cost | Grandfather or backfill null |
| **D-G4-03** | Versioned consent | Invite hash + RightsConsent exist; unused on publish | (A) Gate on RightsClaim consents (B) Gate on ParticipationInvite accepts (C) Soft warn | **B for multi-party**; solo auto-consent record; integrate Rights later | Publish service + tests | Satisfies D3 | Dual consent models confusion | LEGACY_UNVERIFIED classification already exists |
| **D-G4-04** | Exact decimal splits | Float `revenueSharePercent` | (A) Keep Float + epsilon (B) Migrate to integer bps (C) Decimal string | **B — bps Int** (long-term); G4-B may keep Float with **exact** server sum===100 and document debt | Additive bps column later | Avoid money drift | Float already in DB | Dual-write period |
| **D-G4-05** | Edit published | No dedicated edit API | (A) Immutable + supersede (B) Limited metadata edit (C) Full reopen | **A** for pilot (new DRAFT version / supersede) | Version field or new release | Safer rights | Catalog churn | — |
| **D-G4-06** | Legacy releases | All status PUBLISHED; may lack media/consent | (A) Freeze as PUBLISHED_LEGACY (B) Force re-publish (C) Soft flags | **A** — treat pre-G4 rows as grandfathered; new publishes use policy | Status string or `publishedAt` + flag | No mass break | Fan/media inconsistency | Requires inventory query |
| **D-G4-07** | Rollback / compensation | NFT mint can succeed without DB | (A) Persist DRAFT before mint (B) Remove mint from publish path (C) Compensating unmint) | **B** for Studio pilot (mint out of band); DRAFT-first if mint kept | Wizard reorder | Fail-closed catalog | Chain orphans if mint kept first | — |

## 7. Migrations (proposal only — not executed)

Additive-first:

1. Change **default** of `MusicRelease.status` to `DRAFT` (existing rows remain PUBLISHED).  
2. Add nullable `artistProfileId` FK → ArtistProfile (backfill from Actor.artistProfile).  
3. Add nullable `masterMediaAssetId` / `previewMediaAssetId` on MusicTrack (or join table).  
4. Add nullable `coverMediaAssetId` on MusicRelease.  
5. Optional `publishIdempotencyKey` unique per actor/profile.  
6. Optional `revenueShareBps` Int beside Float.  

Constraints: do not DELETE; avoid NOT NULL without backfill. Reversible by leaving new columns nullable.

## 8. Security / Trust-Native checklist

| Check | Status |
| --- | --- |
| Actor = human identity | Intact |
| ArtistProfile = artistic channel | Intact; release not yet profile-FK |
| Wallet ≠ AuthZ | Wallet used for optional mint + localStorage label — **must not** authorize publish |
| C-BIND/1 | Untouched by G4-A |
| Cross-profile publish | GET forbids foreign actorRef; POST uses session actor only — OK; profile admin gap remains |
| Client actorRef authority | POST ignores body actorRef (session wins) — OK |
| storageKeys / signed URLs | Not returned by releases API today — keep |
| Fan / checkout / deposits | Out of scope; remain locked |

## 9. Gaps blocking G4-B acceptance (not G4-A)

1. Wire durable upload in wizard (or pre-publish media bind API); reject `blob:` on track URLs server-side.  
2. Split persist DRAFT vs publish PUBLISHED; change column default.  
3. Server policy module + tests (splits, media, consent).  
4. Consent gate for non-solo; optionally emit invites from wizard.  
5. Stop fan catalog dependence on localStorage; never write extras before API success.  
6. Remove stub mint from critical path (or replace with real gated flow after DRAFT).  
7. Coerce `durationSec` with `Math.round` / validate Int before persist.  
8. Idempotency key on publish.

## 10. Baseline validation record

| Suite | Result |
| --- | --- |
| G1/G2/G3 vitest (non-live) | 33 pass / 7 skipped |
| typecheck | Pass |
| prisma validate | Pass |
| docs:validate | Pass (212 at audit start; +2 docs this deliverable) |

## STOP

Audit complete. Proposed decision text for CTO review lives in [G4-B brief — PROPOSED — CTO REVIEW](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md). Decisions are **not ACCEPTED** until express CTO approval. Implementation waits on that lock **and** G4-B authorization.
