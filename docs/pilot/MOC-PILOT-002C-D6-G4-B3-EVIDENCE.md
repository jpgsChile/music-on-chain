# MOC-PILOT-002C — D6-G4-B3 evidence (Release API DRAFT-first cutover)

| Field | Value |
|-------|-------|
| **Purpose** | Evidence that Artist Studio HTTP release routes are DRAFT-first, profile-scoped, and fail-closed on publish while D-G4-01…07 remain PROPOSED — CTO REVIEW. |
| **Dependencies** | [G4-B2 foundation](./MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md) · [G4-B1](./MOC-PILOT-002C-D6-G4-B1-EVIDENCE.md) · [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_B3_DRAFT_API_PASS`** |
| **Owner** | Architecture / Backend / Application Security |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [G3 evidence](./MOC-PILOT-002C-D6-G3-EVIDENCE.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B3-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_B3_DRAFT_API_PASS`**

Emitted 2026-11-05 after DRAFT-first API cutover, publish fail-closed, HTTP matrix 1–18, and G1–G3/B1/B2/B3 + economics surface regressions green.

**Not** `G4_B2_PASS` / full G4 PASS. D-G4-01…07 remain **PROPOSED — CTO REVIEW**.

**STOP:** no wizard changes, no publish enablement, no Fan/checkout/deposits/C-BIND, no commit/push/merge/deploy.

Baseline: `feature/moc-pilot-002a` @ `71b49d547809169c938ac7b70a6e754c707fcbc0` + local worktree through B3.

## 1. Pre-flight

| Check | Result |
| --- | --- |
| Branch / HEAD | `feature/moc-pilot-002a` / `71b49d5…` |
| DEV migrations | 12 up to date (incl. B1) |
| Baseline before B3 | **70** passed |

## 2. Endpoint matrix

| Method | Path | Behavior |
| --- | --- | --- |
| `POST` | `/api/releases` | `createDraftRelease` only; requires `artistProfileId` + session admin; idempotency key required; `publishedAt` null |
| `GET` | `/api/releases?artistProfileId=` | Profile-scoped list (+ unambiguous legacy null-profile) |
| `GET` | `/api/releases/:id?artistProfileId=` | Profile ownership; uniform 404 |
| `PATCH` | `/api/releases/:id` | DRAFT only; PUBLISHED → 409 `PUBLISHED_IMMUTABLE` |
| `POST` | `/api/releases/:id/publish` | **Fail-closed** `PUBLISH_GATE_INACTIVE` while decisions PROPOSED; client bypass flags ignored |

## 3. HTTP contract changes

| Before (B2) | After (B3) |
| --- | --- |
| `POST` → `persistMusicRelease` → **PUBLISHED** | `POST` → `createDraftRelease` → **DRAFT** |
| `GET` by `actorRef` session only | `GET` requires `artistProfileId` + `requireProfileAdmin` |
| No `:id` / publish routes | `GET`/`PATCH` `:id`; publish route present but gated |
| Client could imply publish via POST | No automatic publication on public POST |

Rejected inputs: `blob:` / `data:` media refs, `storageKey` / `objectKey`, signed URL strings as authority. Responses sanitized (no R2 keys).

Consent: client `ownerSelfConsentHash` / `consentHash` on publish → `CLIENT_CONSENT_HASH_REJECTED`. No auto-minted consent.

## 4. Consumer compatibility

| Consumer | Adaptation |
| --- | --- |
| `useSongUploadWizard` | **Not modified (B4).** Will need `artistProfileId` + idempotency key; today POST without them fails closed. Local `savePublishedRelease` remains client-only fiction. |
| `studio.surface.test.ts` | Creates `ArtistProfile`; GET uses `artistProfileId` query |
| `beneficiary.visibility.test.ts` | Uses upserted profile ids on GET |
| Economics / pilot `persistMusicRelease` | **Unchanged** in-process fixture writer (still PUBLISHED) |
| Dashboard `music` / `sales` / `EconomicLedger` fetch | Still call `/api/releases` without profile — **residual** until Studio UI pass (B4 / UX follow-up); API now returns 400 `ARTIST_PROFILE_REQUIRED` |

## 5. Publish gate

- `lib/domain/release/publishActivation.ts`: production always `false`; test-only setter.
- HTTP never sets `activateProposedRules` from client body/query/header.
- Default response: **403** `PUBLISH_GATE_INACTIVE` (+ `clientBypassIgnored` when bypass attempted).

## 6. Tests

| Pack | Result |
| --- | --- |
| `releases.http.postgres.test.ts` | 4 files / cases 1–18 covered |
| G1–G3 + B1 + B2 + B3 HTTP + economics surfaces | **76 passed** (20 files) |
| `tsc --noEmit` / `prisma validate` / `docs:validate` / `git diff --check` | Pass |

## 7. Security

- ActorSession + `requireProfileAdmin` on all mutating/list routes.
- Cross-profile → 403/404 uniform.
- MASTER / storage keys not in JSON responses.
- No commercial unlock fields on create.
- C-BIND / Fan / checkout / deposits untouched.

## 8. Residual risks → B4

1. Wizard still posts without `artistProfileId` / treats response as published locally.  
2. Dashboard pages fetching `/api/releases` without profile id need UI update.  
3. Publish remains blocked until D-G4 ACCEPTED **and** intentional server activation change.  
4. Consent persistence UX not built.

## 9. Diff / worktree

New/updated: `app/api/releases/**`, `lib/domain/release/releaseHttp.ts`, `publishActivation.ts`, draft list helpers, HTTP tests, economics GET adaptations, this evidence + hubs.

No commit / push / merge / deploy in this cycle.
