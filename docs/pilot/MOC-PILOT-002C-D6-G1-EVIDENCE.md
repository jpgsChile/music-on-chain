# MOC-PILOT-002C — D6-G1 evidence (Authorization & Media Architecture)

| Field | Value |
|-------|-------|
| **Purpose** | Evidence that D6-G1 delivered reusable Actor↔ArtistProfile AuthZ and the provider-agnostic MediaStoragePort contract — without R2 adapter, migrations, or upload routes. |
| **Dependencies** | [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md) · [Media data model](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) · [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) |
| **Status** | Active — G1 implemented; **G2–G6 PENDING** |
| **Owner** | Architecture / Application Security |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) · [Generic Studio directive](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G1-EVIDENCE.md -->

## Marker

**`MOC_PILOT_002C_D6_G1_PASS`**

D6-G1 approved and executed. **Does not** authorize G2 (R2 upload), G3–G6, migrations, bucket provisioning, commit, push, or deploy.

Baseline branch `feature/moc-pilot-002a` · historical HEAD `71b49d547809169c938ac7b70a6e754c707fcbc0` plus prior local UX-001 / 002C docs (preserved).

## Delivered

### G1-A — `requireProfileAdmin`

| Item | Path |
| --- | --- |
| Pure evaluation | `evaluateProfileAdmin` in `lib/auth/requireProfileAdmin.ts` |
| HTTP helper | `requireProfileAdmin(request, artistProfileId)` |
| Profile lookup by id | `getProfileById` in `lib/artist-profile/repository.ts` |
| Tests | `lib/auth/requireProfileAdmin.test.ts` |

Rules enforced:

- Identity from verified Actor session only (`requireActorSession`).
- Profile loaded from persistence by id.
- Admin = `profile.actorRef === session.actorRef` (MVP single administrator).
- No authorization by wallet, artistic name, slug, or client-claimed actorRef.
- Denials: missing profile (404), unassigned (403), cross-actor (403).

### G1-B — `MediaStoragePort`

| Item | Path |
| --- | --- |
| Port + grants | `lib/domain/media/port.ts` |
| Domain asset types | `lib/domain/media/types.ts` |
| Domain errors | `lib/domain/media/errors.ts` |
| Barrel | `lib/domain/media/index.ts` |
| Contract tests | `lib/domain/media/mediaStoragePort.test.ts` |

No Cloudflare / AWS SDK imports in domain media. No `R2MediaStorage` adapter. No upload/playback HTTP routes.

## Explicitly out of scope (still PENDING)

- Prisma `MediaAsset` migration
- R2 credentials / buckets
- Upload / playback / publish APIs
- DRAFT status default change (G4)
- Fan Experience (D4)
- Checkout / deposits (D5)

## Data model note

`MediaAssetRef` TypeScript type documents the G2 migration target. **No schema.prisma change in G1.**

## STOP

Await CTO authorization of **D6-G2** before implementing the R2 adapter or any media HTTP surface.
