# MOC-PILOT-002C — Cloudflare R2 media architecture

| Field | Value |
|-------|-------|
| **Purpose** | Design a provider-decoupled private media stack with Cloudflare R2 Standard as the approved primary adapter for Artist Studio (D1-B). Analysis and planning only. |
| **Dependencies** | [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) · [Media data model](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) · [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [FinOps](./MOC-PILOT-002C-R2-FINOPS.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [Generic Studio directive](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) · [ADR-004](../backend-architecture/adr/ADR-004-s3-ipfs-content.md) |
| **Status** | Draft — architecture plan; **does not authorize implementation (D6 PENDING)** |
| **Owner** | Principal Software Architect / Cloud Storage |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Studio audit](./MOC-PILOT-002C-ARTIST-STUDIO-AUDIT.md) · [Infrastructure](../backend-architecture/10-infrastructure.md) · [UX-001 containment](./MOC-PILOT-002C-UX001-CONTAINMENT.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-R2-ARCHITECTURE.md -->

## Marker context

Baseline HEAD `71b49d547809169c938ac7b70a6e754c707fcbc0` (`feature/moc-pilot-002a`) plus local UX-001 / 002C docs in the worktree. **D6 remains PENDING.**

Approved CTO decisions consumed by this design: **D1-B** (R2 Standard + port abstraction), **D2**, **D3**, **D4**, **D5**, **D7**.

## 1. Current-state summary (repo evidence)

| Area | Finding | Evidence |
| --- | --- | --- |
| AuthN | Privy → C-BIND/1 → `ActorSession` cookie is solid for Studio APIs | `lib/auth/actorSession.ts`, `app/api/identity/session/route.ts` |
| AuthZ profile | `ArtistProfile.actorRef` unique (1:1 admin). Releases keyed by `MusicRelease.actorRef`, not `ArtistProfile.id` | `prisma/schema.prisma` |
| Upload durable | **Missing** | No R2/S3 client; wizard only |
| Cover | Data URL via `FileReader.readAsDataURL`; server rejects `blob:` | `lib/upload/useSongUploadWizard.ts`, `lib/release/coverUrl.ts` |
| Track audio | `previewUrl` often `blob:` from `URL.createObjectURL` persisted to Postgres | `StepTracks.tsx`, `persistMusicRelease` |
| Status | Default + persist path force **`PUBLISHED`** | schema `@default("PUBLISHED")`; `lib/domain/releaseRepository.ts` |
| Controlled delivery | Capability HMAC + FS under `storage/protected-audio` for **hardcoded pilot assets** | `lib/domain/payments/pilot/contentAccess.ts`, `app/api/content/audio/route.ts` |
| Docs aspirational | Nest-era `ObjectStoragePort` / S3 | `docs/backend-architecture/10-infrastructure.md`, ADR-004 |

**Gap:** authentication of Actor ≠ authorization of media objects on a generic `ArtistProfile`. No durable object store for the wizard.

## 2. Layered architecture

```mermaid
flowchart TB
  subgraph ui [Artist Studio UI]
    Wizard[Release Wizard]
  end
  subgraph app [Next.js App Router]
    API[Media + Release APIs]
    AuthZ[requireActorSession + profile admin check]
  end
  subgraph domain [Domain]
    Refs[MediaAsset refs + Release state machine]
    Port[MediaStoragePort]
  end
  subgraph adapters [Adapters]
    R2[CloudflareR2MediaStorage]
    Cap[PlaybackGrantService]
  end
  subgraph store [Stores]
    PG[(PostgreSQL)]
    Bucket[(R2 private bucket)]
  end
  Wizard --> API
  API --> AuthZ
  AuthZ --> Refs
  Refs --> Port
  Port --> R2
  Refs --> PG
  R2 --> Bucket
  API --> Cap
  Cap --> Port
```

### 2.1 Domain

Knows: `MediaAsset` identity, `MediaKind`, upload status, integrity hash, ownership (`artistProfileId` / `actorRef`), release/track links, publish policy.

**Must not know:** Cloudflare account IDs, S3 endpoint URLs, AWS SDK types, permanent public object URLs.

### 2.2 Port (aligned to repo conventions)

Place under `lib/domain/media/` (domain) with adapter in `lib/adapters/media/r2/` (or equivalent existing adapter layout). Illustrative contract:

```ts
/** Domain port — no Cloudflare types. */
export type MediaStoragePort = {
  createUploadIntent(input: UploadIntent): Promise<UploadGrant>;
  verifyUploadedObject(key: string, expected: IntegrityExpectation): Promise<ObjectMetadata>;
  createReadGrant(key: string, ttlSeconds: number): Promise<ReadGrant>;
  deleteObject(key: string): Promise<void>;
};

export type UploadIntent = {
  artistProfileId: string;
  actorRef: string; // must match session; never trust body alone
  mediaKind: "MASTER" | "PREVIEW" | "COVER";
  contentType: string;
  sizeBytes: number;
  sha256Hex: string; // client-declared; server re-verifies after upload
};

export type UploadGrant = {
  objectKey: string;
  expiresAt: string;
  /** Opaque to domain: either streaming session id or presigned PUT descriptor */
  transport: { mode: "presigned_put"; url: string; headers: Record<string, string> }
    | { mode: "server_proxy"; uploadSessionId: string };
};

export type ReadGrant = {
  expiresAt: string;
  /** Short-lived URL or app-relative capability URL — never a permanent public object URL */
  url: string;
};
```

Reuse naming ideas from Nest docs (`ObjectStoragePort`) without importing Nest packages.

### 2.3 Cloudflare R2 adapter

| Concern | Design |
| --- | --- |
| Protocol | S3-compatible API (AWS SDK v3 `S3Client` against R2 endpoint) |
| Bucket | Private; **Block Public Access**; no public bucket URL in product |
| Credentials | Server-only: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT` — never `NEXT_PUBLIC_*` |
| Object key | Opaque: `profiles/{artistProfileId}/{mediaKind}/{assetId}/v{n}` — no artistic names in keys |
| Confirm | After PUT: `HeadObject` / checksum verify → mark `UploadStatus=READY` in Postgres |
| Limits | Enforce server-side MIME allowlist + max bytes (reuse lists from `lib/upload/validation.ts`, move enforcement server-side) |
| TTL reads | Presigned GET **or** app capability URL (see §4) with short TTL (e.g. 60–300s) |
| Delete | Soft-delete in DB first; async/hard delete in R2; orphan sweeper |
| Errors | Map provider errors to domain codes; never leak signed URLs in logs |
| Audit | Log actorRef, profileId, assetId, op class — not secrets |

## 3. Upload path recommendation

| Option | Pros | Cons |
| --- | --- | --- |
| **A. Proxy through Next.js** | Simple AuthZ; single hop; easy to hash stream | Fluid/serverless body limits; high egress/CPU; costly for masters (50MB+) |
| **B. Presigned PUT to R2** | Scales; cheap API; matches ADR/backend docs “direct-to-S3” | Must bind intent→key in DB before grant; verify after upload; CORS on bucket |

**Recommendation: B — presigned PUT** for MASTER / PREVIEW / COVER in production-shaped MVP.

- Next.js issues intent after AuthZ + quota checks; stores `PENDING` `MediaAsset`.
- Client PUTs to R2; then calls `POST .../complete` with asset id.
- Server `verifyUploadedObject` (size, content-type, SHA-256 if available via checksum / download-hash for MVP-small covers; for large masters prefer R2 checksum features or server-side hash job).
- Fail-closed: incomplete uploads never attach to PUBLISHED releases.

Proxy (**A**) acceptable only for tiny covers (&lt;2–5 MB) if presign CORS is delayed — not for masters.

## 4. Playback & master / preview separation

| Kind | Storage | Exposure |
| --- | --- | --- |
| MASTER (WAV/FLAC) | R2 private | Studio admin (and later entitlement) via short-lived grant only |
| PREVIEW | R2 private (preferred) or derived object | Authorized listeners via short-lived grant; **not** permanent public `/assets/...` for real profiles |
| COVER | R2 private or CDN later | Short-lived or cacheable derivative; MVP: private + grant for Studio; public cover only after publish policy |

**Temporary URL ≠ DRM.** Document residual rip risk; rate-limit grants; bind grant to actorRef + assetId + exp (extend `issueCapability` / `verifyCapability` pattern from `contentAccess.ts`).

### Preview generation sprint scope

| Phase | Scope |
| --- | --- |
| **G2–G3 (first implementation)** | Artist uploads **optional PREVIEW** file separately OR uses compressed upload as preview; **no** mandatory server-side transcode |
| **Later** | Async FFmpeg/Workers transcode MASTER→PREVIEW; quarantine until READY |

Do **not** enable public fan playback in this Studio sprint (**D4**). Studio-only controlled preview for the administering Actor (and future entitlement) only.

## 5. Integrity

| Control | Rule |
| --- | --- |
| Hash | SHA-256 of full object bytes; persist `sha256` on `MediaAsset` |
| When | Client may declare; **server verifies** on complete (covers: re-hash; masters: verify Content-Length + checksum header / deferred verify job) |
| Missing object | Playback and publish fail closed if HeadObject misses |
| Replace | New version `v{n+1}`; old marked superseded; no silent overwrite of PUBLISHED masters without new DRAFT revision policy |
| Idempotency | Upload intent id unique; complete is idempotent on same sha256 |
| ETag | **Not** a substitute for SHA-256 (multipart ETags are unreliable) |

## 6. AuthZ model (Actor ↔ ArtistProfile)

MVP (**D2**): single administrator = `ArtistProfile.actorRef === session.actorRef`.

Required server check on every media op:

1. `requireActorSession`
2. Load profile by `artistProfileId`
3. Reject unless `profile.actorRef === session.actorRef`
4. Never authorize by wallet, slug, or client-supplied actorRef alone
5. Releases should eventually reference `artistProfileId` (see data model doc) so isolation is by profile, not only actor string equality

**Gap to record:** today `MusicRelease` has `actorRef` but no `artistProfileId`. Plan must add the FK (minimal) so CLEAVER-as-profile is first-class without a CLEAVER-only Actor.

## 7. Environment (design only — do not provision now)

```text
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=
R2_ENDPOINT=https://<accountid>.r2.cloudflarestorage.com
R2_REGION=auto
MOC_MEDIA_UPLOAD_MAX_MASTER_BYTES=
MOC_MEDIA_UPLOAD_MAX_PREVIEW_BYTES=
MOC_MEDIA_UPLOAD_MAX_COVER_BYTES=
MOC_MEDIA_READ_TTL_SECONDS=120
# Reuse / extend:
MOC_CONTENT_URL_SECRET=
```

Fail-closed if R2 env incomplete when media routes are enabled.

## 8. Reuse map

| Component | Reuse |
| --- | --- |
| `requireActorSession` | Required gate |
| `lib/upload/validation.ts` MIME/size | Move to shared server module |
| `issueCapability` / `verifyCapability` | Extend claims: `mediaAssetId`, `kind`, drop hardcoded `PROTECTED_ASSETS` for Studio path |
| `GET /api/content/audio` | Pattern for Range streaming; generalize to MediaAsset-backed source |
| `storage/protected-audio` fixtures | Keep for pilot demos only — **not** operational CLEAVER path |
| Nest `ObjectStoragePort` docs | Conceptual ancestor; implement Next.js port anew |

## 9. Explicit non-goals (this plan / D6 wait)

- No bucket creation, credentials, or SDK install in this cycle
- No Fan public library (**D4**)
- No checkout / deposits (**D5**)
- No C-BIND/1 changes
- No Storj adapter in MVP (FinOps comparison only)

## 10. Additional decisions still needed before/with D6

1. Confirm AWS SDK vs raw fetch for presign in Next.js runtime.
2. Confirm whether COVER may be public after PUBLISHED or stays grant-gated.
3. Confirm max master size and whether multipart is mandatory in G2.
4. Confirm deferred hash job vs sync verify for masters.
5. Approve G1–G6 estimates in [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md).
