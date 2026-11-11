# MOC-PILOT-002C — D6-G3 evidence (Controlled PREVIEW Playback)

| Field | Value |
|-------|-------|
| **Purpose** | Evidence for D6-G3 controlled PREVIEW playback: playback policy, MediaAccessService, R2 createReadGrant, grant API, Studio player, harness. |
| **Dependencies** | [G2 evidence](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) · [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G3_PASS`** |
| **Owner** | Architecture / Backend / Application Security / Media |
| **Last Updated** | 2026-11-04 |
| **Related Documents** | [G1 evidence](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) · [G2 R2 setup](./MOC-PILOT-002C-D6-G2-R2-DEV-SETUP.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G3-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G3_PASS`**

Emitted 2026-11-04 after AuthZ policy, R2 private GET grants, Range 206, MASTER deny, and Chromium HTML Audio playback of synthetic WAV from `http://localhost:3000` origin.

G4–G6 remain **PENDING**. No commit / push / deploy.

Baseline: `feature/moc-pilot-002a` @ `71b49d547809169c938ac7b70a6e754c707fcbc0` + local G1/G2/G3/UX-001 worktree.

## 1. Pre-flight

| Check | Result |
| --- | --- |
| Path | `/home/pablo/Pablo/MoC/moc-pilot-002a` |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d547809169c938ac7b70a6e754c707fcbc0` |
| G2 before G3 edits | **Pass** |

## 2. Access policy

`evaluatePreviewPlaybackAccess` — allow only READY PREVIEW owned by the authorized ArtistProfile.

Uniform denial: **`MEDIA_NOT_FOUND`** (no leak of third-party asset existence).

API rejects client `storageKey` / `objectKey` / `actorRef` / `wallet` / `slug`.

## 3. Contract & adapter

- `createReadGrant` on R2: presigned GET, TTL **60s**, `ResponseCacheControl: private, no-store`.
- No permanent public URLs; grants not persisted in DB/localStorage.
- Missing R2 env → fail-closed 503.

## 4. Endpoint

`POST /api/media/playback/grant` → `{ url, expiresAt, contentType }` + `Cache-Control: private, no-store` + `Referrer-Policy: no-referrer`.

Rate limit: 30 grants / actor / minute (process-local).

## 5. Frontend

| Surface | Role |
| --- | --- |
| `PreviewPlayer` | Grant on play; HTML Audio; state machine; clear on unmount; renew near expiry only |
| `/dashboard/preview` | Authenticated Studio (no G4 wizard changes) |
| `/pilot/media-playback` | DEV harness (`MOC_MEDIA_PLAYBACK_HARNESS=1`, localhost) |

## 6. Test matrix

| # | Case | Result |
| --- | --- | --- |
| 1–10 | Admin allow; foreign/unauth/revoked; MASTER/PENDING/FAILED/DELETED/missing/cross-profile | **Pass** |
| 11 | Near-expiry renew helper | **Pass** |
| 12 | R2 missing fail-closed | **Pass** |
| 13 | Anonymous GET | **Pass** (denied) |
| 14 | Authorized GET | **Pass** (live) |
| 15 | Browser Audio | **Pass** — Chromium `canplaythrough` + `playOk` on synthetic WAV from localhost origin |
| 16 | HTTP Range | **Pass** live **206** |
| 17 | Profile isolation | **Pass** |
| 18 | Rate limit | **Pass** |

Automated: **33** non-live tests pass. Live G3: **2** pass. Grant latency ~12 ms.

Browser proof (2026-11-04): `readyState=4`, `duration=0.5`, `playOk=true`, R2 GET **206**, public denied. (Media element may omit ACAO; transfer is direct to R2, not Vercel proxy.)

## 7. Residual risks

- 60s TTL may require renew on long sessions (no polling; renew on play).
- No DRM / transcoding.
- Optional grant audit not implemented.
- Studio UI still needs G4 to list READY PREVIEW ids automatically.

## 8. G4 dependencies (not authorized)

Wire release wizard → READY PREVIEW ids into Studio player. Do not start G4 without CTO authorization.

## 9. Intact gates

Fan · checkout · deposits · C-BIND · publish wizard · production — untouched.

## 10. Validations

| Command | Result |
| --- | --- |
| G1/G2/G3 vitest | Pass |
| Live G3 R2 | Pass |
| typecheck | Pass |
| ESLint (G3 surfaces) | Pass |
| prisma validate | Pass |
| docs:validate | Pass (212 docs) |

## Worktree

Local G1–G3 + UX-001 changes preserved; no commit/push/deploy in this cycle.

## STOP

**D6-G3 closed.** Do **not** start G4.
