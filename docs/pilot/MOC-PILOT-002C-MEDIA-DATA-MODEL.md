# MOC-PILOT-002C — Media data model & release state machine

| Field | Value |
|-------|-------|
| **Purpose** | Propose minimal Prisma/domain changes for durable private media (D1-B) and DRAFT→publish consent (D3). No migrations in this cycle. |
| **Dependencies** | [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md) · [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) · [Prisma schema](../../prisma/schema.prisma) · [Data model VO notes](../data-model/03-value-objects.md) |
| **Status** | Draft — proposal only; **no migration authorized** |
| **Owner** | Backend / Prisma Architect |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [Generic Studio directive](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-MEDIA-DATA-MODEL.md -->

## 1. Current schema gaps (evidence)

| Model | Media-related fields | Problem |
| --- | --- | --- |
| `ArtistProfile` | `bannerUrl`, `avatarUrl` strings | No durable asset identity; no storage provider |
| `MusicRelease` | `coverUrl String?`, `status @default("PUBLISHED")`, `actorRef` | Status dishonest; no `artistProfileId`; cover may be data-URL |
| `MusicTrack` | `previewUrl String?` | Often `blob:`; no master ref; no integrity |
| — | No `MediaAsset` | Cannot version, soft-delete, or audit objects |

`Participation` / `ParticipationInvite.consentPayloadHash` exist but **do not** gate publish today.

## 2. Alternatives

### A — Extend existing models only

Add columns e.g. `MusicTrack.masterObjectKey`, `MusicTrack.previewObjectKey`, `MusicTrack.sha256`, `MusicRelease.coverObjectKey`, change default status to `DRAFT`.

| Pros | Cons |
| --- | --- |
| Smallest migration | Weak for multiple versions, orphan cleanup, provider swap, shared covers |
| Fast G2 | Mixes transport concerns into track rows; hard to audit uploads PENDING→READY |

### B — Introduce `MediaAsset` (+ thin FKs on Release/Track)

Dedicated asset rows; Release/Track hold FKs to assets.

| Pros | Cons |
| --- | --- |
| Traceability, integrity, soft-delete, provider enum, kind MASTER/PREVIEW/COVER | Extra table + joins |
| Matches port (`verifyUploadedObject`) and FinOps metering | Slightly more G1 design time |

**Recommendation: B — `MediaAsset`**, with minimal FKs on `MusicRelease` / `MusicTrack` / optional profile avatar later. Aligns with ADR-004 private masters and D1-B integrity requirements.

## 3. Proposed entities (candidates — not applied)

### 3.1 `MediaAsset`

| Field | Type (conceptual) | Notes |
| --- | --- | --- |
| `id` | cuid | PK |
| `artistProfileId` | FK → `ArtistProfile` | Ownership / isolation |
| `createdByActorRef` | string | Session actor at create |
| `storageProvider` | enum/string | `R2` (extensible) |
| `storageKey` | string | Opaque object key |
| `mediaKind` | `MASTER` \| `PREVIEW` \| `COVER` | |
| `contentType` | string | Server-validated |
| `sizeBytes` | bigint/int | |
| `sha256` | string (hex) | Required when READY |
| `uploadStatus` | `PENDING` \| `READY` \| `FAILED` \| `DELETED` | |
| `version` | int | Replace policy |
| `supersedesAssetId` | optional FK | |
| `createdAt` / `updatedAt` / `deletedAt` | datetime | Soft delete |

Unique suggested: `(storageProvider, storageKey)` where not deleted.

### 3.2 FK wiring

| Host | New fields |
| --- | --- |
| `MusicRelease` | `artistProfileId` (FK, required for new rows); `coverAssetId` optional FK; **stop writing durable truth into `coverUrl`** (nullable legacy / display cache only) |
| `MusicTrack` | `masterAssetId`, `previewAssetId` optional FKs; deprecate operational use of `previewUrl` for blob/data |
| `ArtistProfile` | unchanged for MVP media path (channel avatars later) |

### 3.3 Release ↔ profile

Today releases use `actorRef` only. For CLEAVER-as-`ArtistProfile` (**D2**):

- Require `artistProfileId` on create.
- AuthZ: session actor must administer that profile (`profile.actorRef === session.actorRef` in MVP).
- Keep `actorRef` for audit/provenance (creator), but **isolation key** = `artistProfileId`.

## 4. Release state machine (D3)

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> READY_FOR_REVIEW: metadata + media READY + splits 100%
  READY_FOR_REVIEW --> DRAFT: edit / failed check
  READY_FOR_REVIEW --> PUBLISHED: consents validated
  PUBLISHED --> UNPUBLISHED: optional later
  DRAFT --> [*]: soft delete (optional)
```

| State | Meaning |
| --- | --- |
| `DRAFT` | Saved; not publicly “published”; may lack media/consents |
| `READY_FOR_REVIEW` | Automated gates green; awaiting final publish action |
| `PUBLISHED` | Consents + media + splits validated; **only** this means published |
| `UNPUBLISHED` | Optional later; not required for first sprint |

### Gap vs code today

`MusicRelease.status` defaults to **`PUBLISHED`** and `persistMusicRelease` always sets `PUBLISHED` + `publishedAt`. **Must change in G4** (default `DRAFT`; publish is explicit transition). Documented here as gap — not fixed in this cycle.

## 5. Save vs publish rules

### DRAFT — minimum to save

- Authenticated administering Actor
- Valid `artistProfileId`
- Title / releaseType / basic metadata (existing wizard fields as today)
- Media optional
- Consents optional
- Splits may be incomplete (warn in UI; do not publish)

### READY_FOR_REVIEW — automated checks

- Cover `MediaAsset` READY (if product requires cover)
- Each track has PREVIEW and/or MASTER READY per product rule (MVP: at least PREVIEW or MASTER — CTO may require MASTER for publish)
- `revenueSharePercent` sum == 100 (± epsilon policy)
- No `blob:` / data-URL as sole media authority
- Dual-write localStorage **not** consulted

### PUBLISHED — additional

- Recorded consents for required participants (sovereignty / invite consent hashes validated)
- Explicit publish API (not implied by INSERT)
- Checkout still closed (**D5**) — publish ≠ sell

### On validation failure

- Remain DRAFT or revert READY_FOR_REVIEW → DRAFT
- Return structured error codes (CONSENT_MISSING, SPLITS_INVALID, MEDIA_NOT_READY, UNAUTHORIZED)

## 6. Consent recording (design)

Reuse existing surfaces where possible:

- `ParticipationInvite.consentPayloadHash` / `consentVersion` / `consentPurpose`
- Studio sovereignty APIs (`RightsConsent` / DRAFT claims) — wire as **hard gate** for G4, not advisory banners only

Publish service checklist (conceptual):

1. Load release + participations + invites
2. For each required participant: consent accepted + hash present
3. Solo creator path: administering Actor consent record for the work
4. Persist `publishedAt` only on success; set status PUBLISHED in same transaction

## 7. localStorage

| Store | Plan |
| --- | --- |
| `moc-published-releases` | Stop treating as authority in G4; remove write path from publish success or mark deprecated |
| `moc-artist-extra-tracks` | Do not use for durable audio URLs |

## 8. Migration posture

- **This cycle:** zero migrations.
- **Future G1/G2:** additive migration — new table + nullable FKs + status default change for **new** rows; backfill strategy for existing PUBLISHED pilot rows (label as legacy / force DRAFT review).

## 9. Recommendation summary

1. Adopt **MediaAsset (option B)**.
2. Add `MusicRelease.artistProfileId`.
3. Default status **DRAFT**; explicit publish transition.
4. Keep C-BIND/1 and Actor models unchanged.
5. Multi-admin membership table = **evolutionary** (not MVP).
