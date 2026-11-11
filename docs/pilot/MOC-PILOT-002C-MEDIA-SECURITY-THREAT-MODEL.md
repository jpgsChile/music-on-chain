# MOC-PILOT-002C — Media security threat model

| Field | Value |
|-------|-------|
| **Purpose** | Threat analysis for private R2 media upload/playback and publish gates before D6 implementation. |
| **Dependencies** | [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md) · [Media data model](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) · [UX-001 containment](./MOC-PILOT-002C-UX001-CONTAINMENT.md) · [002B security review](./MOC-PILOT-002B-SECURITY-REVIEW.md) |
| **Status** | Draft — controls planned, not implemented |
| **Owner** | Application Security |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md -->

## Principles

- Authorization is evaluated on the **server** (`requireActorSession` + profile admin check).
- Frontend MIME/size checks are advisory only (`lib/upload/validation.ts` today).
- Temporary URLs / capabilities are **not** DRM.
- Wallet, slug, and client `actorRef` are **not** sufficient authorization.
- Checkout and commercial deposits remain blocked (**D5**); this model does not unlock payments.

## Threat catalog

| ID | Threat | Risk | Preventive | Detective | Required test | Residual |
| --- | --- | --- | --- | --- | --- | --- |
| T01 | IDOR: Actor uploads to another ArtistProfile | High | Session + `profile.actorRef === session.actorRef`; ignore body actorRef | Audit log deny | Cross-profile upload → 403 | Compromised session |
| T02 | IDOR: Actor plays another profile’s MASTER | High | Read grant only after AuthZ + asset ownership; short TTL | Grant issue metrics / anomaly | Cross-profile GET → 403 | Rip during TTL window |
| T03 | Spoofed MIME (e.g. exe as audio/wav) | Med | Server sniff + allowlist; reject mismatch vs declared | Failed-complete counters | Upload polyglot → reject | Novel polyglots |
| T04 | Oversized upload / cost abuse | High | Max bytes in intent + R2 deny; per-actor quota | Storage growth alerts | Oversize PUT → fail | Distributed many accounts |
| T05 | Presigned URL abuse / share | Med | Short TTL; bind key to PENDING asset; one-complete; Content-Length | Multiple completes / GETs | Expired URL → 403 | Sharing within TTL |
| T06 | Replay of read capability | Med | `jti` + exp + optional revoke set (extend `contentAccess`) | Revoked jti hits | Replay after exp → deny | In-TTL replay |
| T07 | R2 credential exposure | Crit | Server-only env; no client bundle; rotate keys; least privilege API token | Secret scanning; CF audit | Build artifact must not contain secrets | Insider access |
| T08 | Object key enumeration | Med | Opaque UUIDs in keys; listBucket denied to app role | Unusual ListObjects | Guess key → AccessDenied | — |
| T09 | Publish without consent | High | Hard gate D3 on transition to PUBLISHED | Publish deny logs | Publish w/o consent → 409/422 | Soft UI banners today (gap) |
| T10 | Replace media after PUBLISHED | High | Immutable masters when PUBLISHED; new version requires DRAFT revision | Version audit | Replace published master → deny | Admin override process TBD |
| T11 | Orphan R2 objects (DB fail after PUT) | Med | Intent row first; sweeper for PENDING past TTL; complete transactional | Orphan count metric | Incomplete upload cleaned | Sweeper lag |
| T12 | Partial failure R2 vs Postgres | High | State machine PENDING→READY; never PUBLISH without READY HeadObject | Inconsistency query | Kill complete mid-flight | Manual reconcile |
| T13 | Accidental delete | Med | Soft-delete; delayed hard delete; no UI bulk delete in MVP | Delete audit | Soft-deleted not playable | Hard delete ops error |
| T14 | Storage cost / DoS | Med | Quotas; rate limit intent creation; FinOps alerts | Billing anomaly | Burst intents throttled | New accounts |
| T15 | Trust client SHA-256 only | Med | Server verify; do not trust alone | Hash mismatch logs | Mismatch → FAILED | Deferred verify race |
| T16 | Legacy `blob:` / data-URL as “audio” | High (current) | Reject non-asset refs on publish; stop persisting blob | Scan DB for `blob:` | Publish with blob → reject | Existing dirty rows |
| T17 | Fan/public playback before entitlement | Med | D4: no Fan media sprint; Studio-only grants | Route absence | `/fan` cannot fetch masters | Misconfigured CORS |
| T18 | UX-001 deposit confusion during media demo | Med | Keep deposit UX closed; visual verify pending | — | No deposit CTA | Social engineering |

## Current-code gaps (pre-implementation)

| Gap | Severity |
| --- | --- |
| No server AuthZ for media objects (no media API) | Blocks G2 |
| `persistMusicRelease` → PUBLISHED always | T09 / D3 gap |
| `previewUrl` blob persistence | T16 |
| Capability registry hardcoded to demo bands | Must not become CLEAVER operational path |
| Client-only MIME validation | T03 |

## Control baseline for D6 acceptance

1. Every media mutating/read API calls `requireActorSession`.
2. Every media API resolves `ArtistProfile` and checks administrator.
3. No permanent public object URLs for MASTER.
4. Publish path fails closed without consents + READY assets + 100% splits.
5. Automated tests for T01, T02, T09, T16 at minimum.
6. Secrets only in server env; documented in runbook (not committed).

## Residual risk statement

Even with perfect AuthZ, a legitimate administrator can download their own masters and a short-lived grant can be captured by malware on the client. Product copy must not claim DRM. Cost abuse across many Actors requires org-level rate limits and billing alerts (see FinOps).
