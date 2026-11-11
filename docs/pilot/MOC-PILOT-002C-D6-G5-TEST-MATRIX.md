# MOC-PILOT-002C — D6-G5 Test Matrix (Design Only)

| Field | Value |
|-------|-------|
| **Purpose** | Proposed cases G5-01…G5-30 for Generic Artist E2E. Maps coverage already delivered by G1–G4 versus new work. |
| **Dependencies** | [G5 technical scope](./MOC-PILOT-002C-D6-G5-TECHNICAL-SCOPE.md) · [G5 incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [G4 acceptance](./MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) |
| **Status** | **DESIGN_APPROVED — IMPLEMENTATION_NOT_AUTHORIZED.** No execution authorized. G5-20 = **DEFERRED_BY_CTO**. |
| **Owner** | Architecture / QA |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [G5 incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) · [Generic Studio](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) · [G1](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) · [G2](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) · [G3](./MOC-PILOT-002C-D6-G3-EVIDENCE.md) · [G4 evidence](./MOC-PILOT-002C-D6-G4-EVIDENCE.md) · [Hub](../README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G5-TEST-MATRIX.md -->

## How to read this matrix

| Column / tag | Meaning |
| --- | --- |
| **Priority** | **P0** blocks a future G5 PASS candidate. **P1** required for complete DEV evidence. **P2** valuable / deferred-friendly. |
| **Coverage** | **Covered** = already demonstrated in G1–G4 at the named layer. **Partial** = domain/HTTP exists; browser or dual-artist journey missing. **New** = requires G5 work. |
| **Publish slices** | **D** domain · **H** HTTP fail-closed · **B** browser publish (needs future activation approval) |
| **Layers** | `unit` · `integration` · `HTTP` · `browser` · `live DEV` |

Identities in steps mean the synthetic pair from the [technical scope](./MOC-PILOT-002C-D6-G5-TECHNICAL-SCOPE.md): Actor A / Profile A and Actor B / Profile B.

---

## Coverage summary

| Group | IDs | Already strong in G1–G4 | Needs G5 (browser / dual journey / harness) |
| --- | --- | --- | --- |
| A Identity | G5-01…05 | Unit/PG AuthZ & sessions | Dual browser contexts; UI onboarding |
| B Media | G5-06…10 | Upload, R2 live, cross-profile | Dual-artist browser upload isolation |
| C Catalog | G5-11…14 | DRAFT HTTP | Studio UI catalog isolation |
| D Rights / publish | G5-15…20 | Policy, consent, publish service; H fail-closed | Consent UI; B publish gated |
| E Versioning | G5-21…24 | Successor HTTP + PG unique | Studio UI versioning journey |
| F Playback | G5-25…27 | Policy + G3 script | Dual-profile browser deny/allow |
| G Regression | G5-28…30 | Commerce locks in G4 | Full dual-artist regression packaging |

---

## A. Identity and authorization

### G5-01 — Actor A session binds only Profile A
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Actor A, Profile A seeded; session issued for A |
| Identity | Actor A / Profile A |
| Input | Authenticated call with A’s session to Profile A admin surface |
| Steps | 1. Issue session A. 2. Call `requireProfileAdmin` / Studio route for Profile A. |
| Expected | Allow |
| Layer | unit / HTTP |
| Evidence | Status codes; actorRef match; no wallet/slug authority |
| Cleanup | Revoke session; delete seeded rows |
| Dependencies | G1 |
| Coverage | **Covered** historically; **re-verified in G5-A** — [evidence](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md) |
| Blockers | None |

### G5-02 — Actor B cannot administer Profile A
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Profiles A and B; session B |
| Identity | Actor B → Profile A |
| Input | Admin or mutating request for Profile A with B’s session |
| Steps | Call profile-admin gate and one mutating media/release route |
| Expected | Deny (403/404 per route contract); no data mutation |
| Layer | unit / HTTP |
| Evidence | Denial code; row counts unchanged |
| Cleanup | Standard |
| Dependencies | G1, G2, G4 HTTP packs |
| Coverage | **Covered** historically; **re-verified in G5-A** |
| Blockers | None |

### G5-03 — Unauthenticated access denied
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Profile A exists |
| Identity | None |
| Input | Requests without `moc_actor_session` |
| Steps | Hit upload intent, DRAFT create, playback grant, publish |
| Expected | 401 (or equivalent unauthenticated contract) |
| Layer | HTTP |
| Evidence | Status matrix |
| Cleanup | None |
| Dependencies | G2–G4 routes |
| Coverage | **Covered** historically at HTTP; **re-verified in G5-A** (session + admin) |
| Blockers | None |

### G5-04 — Two independent browser sessions do not share cookies
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Seeded sessions A and B; Chromium dual context |
| Identity | A and B in separate browser contexts |
| Input | Distinct `storageState` / cookie jars |
| Steps | 1. Open context A, load Studio. 2. Open context B. 3. Inspect cookies and `/api/identity/session` (or equivalent). |
| Expected | Context A never presents B’s session; vice versa |
| Layer | browser |
| Evidence | Screenshot of both studios; cookie names only (no token values) |
| Cleanup | Close contexts; revoke sessions; delete actors/profiles |
| Dependencies | D-G5-01 synthetic sessions; D-G5-02 script reuse; [incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) G5-A |
| Coverage | **Executed in G5-A** — dual Chrome CDP contexts ([evidence](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md)) |
| Blockers | None for G5-A. Seeded sessions do not prove Privy UI login (accepted residual). |

### G5-05 — Onboarding / profile setup is generic (no CLEAVER-only path)
| Field | Content |
| --- | --- |
| Priority | P1 |
| Preconditions | Empty synthetic artists |
| Identity | A then B |
| Input | Artistic names unrelated to CLEAVER |
| Steps | Create/configure Profile A and B through the same product path (API and/or UI) |
| Expected | Both succeed; no code branch on artist name/slug |
| Layer | HTTP / browser |
| Evidence | Profile rows; grep evidence that Studio routes take `artistProfileId` only |
| Cleanup | Delete both profiles/actors |
| Dependencies | Generic Studio directive |
| Coverage | **Partial** — model exists; dual UI onboarding not automated |
| Blockers | Browser harness |

---

## B. Media and private storage

### G5-06 — Actor A uploads READY MASTER + PREVIEW for Profile A
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Session A; R2 DEV configured for live path |
| Identity | A / Profile A |
| Input | Synthetic audio bytes; content types audio/* |
| Steps | intent → PUT → complete → READY |
| Expected | Two MediaAsset rows owned by Profile A; objects private |
| Layer | integration / live DEV |
| Evidence | Asset ids; HeadObject private; SHA-256 match |
| Cleanup | Delete objects + MediaAsset rows |
| Dependencies | G2 |
| Coverage | **Covered** — [B2 evidence](./MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md) **PASS** |
| Blockers | None for authorized B2 path |

### G5-07 — Actor B uploads isolated media for Profile B
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Session B; distinct keys via real allocator `profiles/<profileId>/…` |
| Identity | B / Profile B |
| Input | Different synthetic bytes than A |
| Steps | Same upload lifecycle as G5-06 for B |
| Expected | Assets owned only by Profile B; keys do not collide with A |
| Layer | integration / live DEV |
| Evidence | Ownership columns; distinct storage keys — [B2](./MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md) **PASS** |
| Cleanup | Exact-key DeleteObject + DB rows |
| Dependencies | G2 |
| Coverage | **Covered** — dual-artist packaged B2 |
| Blockers | None |

### G5-08 — Cross-profile media mutate/read denied
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | A’s READY assets exist |
| Identity | B |
| Input | A’s `mediaAssetId` |
| Steps | B calls complete/playback/upload against A’s asset |
| Expected | Uniform deny (`MEDIA_NOT_FOUND` or route 404); no object leak |
| Layer | HTTP / integration |
| Evidence | Status + body code; no signed URL — [B2](./MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md) **PASS** |
| Cleanup | None beyond fixtures |
| Dependencies | G2/G3 |
| Coverage | **Covered** — B2 |
| Blockers | None |

### G5-09 — MASTER has no permanent public URL
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | READY MASTER for A |
| Identity | A (and anonymous probe) |
| Input | Anonymous GET of object key; API responses |
| Steps | 1. Anonymous GET object. 2. Inspect API JSON for permanent URL / raw storageKey leakage where forbidden. |
| Expected | Anonymous fail; no durable public master URL in product responses |
| Layer | live DEV / HTTP |
| Evidence | Status from anonymous GET; response sanitizer — [B2](./MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md) **PASS** |
| Cleanup | Standard |
| Dependencies | G2/G4 criterion 11 |
| Coverage | **Covered** — B2 |
| Blockers | None |

### G5-10 — Browser upload harness still works for a generic profile
| Field | Content |
| --- | --- |
| Priority | P1 |
| Preconditions | DEV Next; harness flags as documented for G2 |
| Identity | Seeded generic profile (not CLEAVER) |
| Input | Synthetic file via Chromium |
| Steps | Reuse/adapt `browser-cors-upload.mjs` pattern with G5 fixture ids |
| Expected | READY asset; CORS OK |
| Layer | browser / live DEV |
| Evidence | Harness log without secrets; asset READY |
| Cleanup | Delete object + rows + session file |
| Dependencies | G2 harness |
| Coverage | **Partial** — script exists; G5-id reuse **New** |
| Blockers | Implementation authorization |

---

## C. Catalog and Artist Studio

### G5-11 — Actor A creates DRAFT release (idempotent)
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Profile A; READY media optional per draft rules |
| Identity | A |
| Input | Idempotency key `g5-draft-a-1`; catalog fields; exact 10000 bps |
| Steps | POST `/api/releases` twice with same key |
| Expected | One DRAFT; second response idempotent; no commerce unlock |
| Layer | HTTP |
| Evidence | Release id stable; status DRAFT; deposit flags false |
| Cleanup | Delete release/work rows |
| Dependencies | G4-B3/B4 |
| Coverage | **Covered** |
| Blockers | None |

### G5-12 — Actor B creates a separate DRAFT (no shared work)
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Profile B |
| Identity | B |
| Input | Distinct idempotency key and title |
| Steps | POST create for B |
| Expected | Distinct `MusicRelease` / `MusicalWork`; Profile B ownership |
| Layer | HTTP |
| Evidence | IDs differ from A; foreign GET by A returns 404 |
| Cleanup | Delete B catalog rows |
| Dependencies | G4 |
| Coverage | **Partial** — single-profile covered; dual packaging **New** |
| Blockers | Fixture orchestration |

### G5-13 — Studio list/detail isolation in browser
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | DRAFTs for A and B; dual browser contexts |
| Identity | A and B |
| Input | Navigate `/pilot/studio-harness` (synthetic adapter; Privy dashboard not used) |
| Steps | A opens Studio catalog; B opens Studio catalog |
| Expected | A never sees B’s titles/ids; B never sees A’s |
| Layer | browser |
| Evidence | DOM selectors + cross-profile API — **PASS** via [B4 evidence](./MOC-PILOT-002C-D6-G5-B4-STUDIO-ISOLATION-EVIDENCE.md) |
| Cleanup | Contexts + DB |
| Dependencies | G5-04, G5-11, G5-12, B4A1 |
| Coverage | **Covered** — B4 / G5-13 technical PASS |
| Blockers | None for technical PASS; CTO acceptance separate |

### G5-14 — Client authority fields rejected
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Session A |
| Identity | A |
| Input | Body with `actorRef`, `status`, `tokenId`, `version`, `supersedesReleaseId`, `publishedAt`, `artistProfileIdOwner` |
| Steps | POST/PATCH releases and POST versions |
| Expected | 400 `CLIENT_AUTHORITY_REJECTED` (or documented equivalent) |
| Layer | HTTP |
| Evidence | Status + error code — **PASS** via [B3A evidence](./MOC-PILOT-002C-D6-G5-B3A-CLIENT-AUTHORITY-EVIDENCE.md) (closes B1+B3 GAP) |
| Cleanup | None |
| Dependencies | G4-B8 |
| Coverage | **Covered** — B3A |
| Blockers | None |

---

## D. Rights, consent and publishing

### G5-15 — Publish denied without READY MASTER / PREVIEW
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | DRAFT missing one READY asset |
| Identity | A |
| Input | Domain `publishRelease` (slice **D**) |
| Steps | Attempt publish |
| Expected | Deny with documented codes; row stays DRAFT |
| Layer | unit / integration |
| Evidence | Policy codes; DB status |
| Cleanup | Delete draft |
| Dependencies | G4-B2 |
| Coverage | **Covered** — slice **D** |
| Blockers | None |

### G5-16 — Publish denied when Σ bps ≠ 10000
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | DRAFT with invalid splits |
| Identity | A |
| Input | Non-exact or ≠ 10000 bps |
| Steps | Evaluate policy / attempt publish |
| Expected | Deny |
| Layer | unit |
| Evidence | `bpsExact` / policy cases |
| Cleanup | Delete draft |
| Dependencies | G4 |
| Coverage | **Covered** |
| Blockers | None |

### G5-17 — Publish denied without per-participant consent
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Valid media + splits; missing consent row |
| Identity | A |
| Input | Domain publish |
| Steps | Attempt publish |
| Expected | `CONSENT_ABSENT` (or documented set) |
| Layer | integration |
| Evidence | Error code; status DRAFT |
| Cleanup | Delete draft |
| Dependencies | G4-B5 |
| Coverage | **Covered** |
| Blockers | None |

### G5-18 — Domain publish succeeds with consent (no HTTP activation)
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | READY media; 10000 bps; consents; HTTP constant false |
| Identity | A |
| Input | Slice **D** `publishRelease` |
| Steps | Publish once; replay idempotency key |
| Expected | One PUBLISHED row; replay idempotent; `tokenId` null; deposits/checkout unchanged |
| Layer | integration / PG |
| Evidence | Status, counts, flags |
| Cleanup | Keep origin for versioning cases or delete per plan |
| Dependencies | G4 |
| Coverage | **Covered** |
| Blockers | None |

### G5-19 — HTTP publish remains fail-closed
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | `HTTP_PUBLISH_DEV_ACTIVATION = false`; eligible DRAFT |
| Identity | A |
| Input | `POST /api/releases/:id/publish` |
| Steps | Call route with valid session and idempotency key |
| Expected | 403 `PUBLISH_HTTP_INACTIVE`; DB unchanged |
| Layer | HTTP |
| Evidence | Status + body; DRAFT remains |
| Cleanup | Delete draft |
| Dependencies | G4-B6A |
| Coverage | **Covered** — slice **H** |
| Blockers | None — do **not** enable activation to “make it pass” |

### G5-20 — Browser publish E2E (activation-gated)
| Field | Content |
| --- | --- |
| Priority | P1 |
| Disposition | **`DEFERRED_BY_CTO`** (design decision D-G5-03, 2026-11-10). Not PASS. Not executed in G5. |
| Preconditions | Would require a **future** explicit CTO activation of HTTP publish DEV; out of current G5 plan |
| Identity | A (minimum); optionally B |
| Input | Studio publish CTA |
| Steps | **Do not run** under current design. Keep `HTTP_PUBLISH_DEV_ACTIVATION = false`. |
| Expected | N/A while deferred. If ever authorized later: UI publish only inside a temporary window; then restore constant false |
| Layer | browser / live DEV (deferred) |
| Evidence | Record deferral marker in G5-C/D evidence; constant remains false |
| Cleanup | N/A while deferred |
| Dependencies | Separate activation authorization (not granted) |
| Coverage | **New** — slice **B**; **deferred by CTO** |
| Blockers | **DEFERRED_BY_CTO**; HTTP publish must remain inactive |

---

## E. Versioning and immutability

### G5-21 — PATCH of PUBLISHED denied
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | PUBLISHED origin (from G5-18) |
| Identity | A |
| Input | PATCH catalog fields |
| Expected | `PUBLISHED_IMMUTABLE`; origin unchanged |
| Layer | HTTP |
| Evidence | Status; row snapshot |
| Cleanup | Keep for successor |
| Dependencies | G4 |
| Coverage | **Covered** |
| Blockers | None |

### G5-22 — Successor DRAFT via `POST …/versions`
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | PUBLISHED origin; session A |
| Identity | A |
| Input | New idempotency key; no client authority fields |
| Steps | POST `/api/releases/:id/versions` |
| Expected | Child DRAFT; `version = origin.version + 1`; `supersedesReleaseId = origin.id`; origin immutable; consents not copied |
| Layer | HTTP |
| Evidence | Child fields; origin snapshot |
| Cleanup | Delete child then origin (leaf-first) |
| Dependencies | G4-B8 |
| Coverage | **Covered** |
| Blockers | None |

### G5-23 — Second direct successor rejected (app + PostgreSQL)
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Origin with one child |
| Identity | A |
| Input | Second versions POST with different key |
| Steps | Attempt second child; optional raw insert in live DEV |
| Expected | `SUCCESSOR_EXISTS`; unique index holds |
| Layer | HTTP / live DEV |
| Evidence | Error code; `MusicRelease_supersedesReleaseId_key` |
| Cleanup | Leaf-first delete |
| Dependencies | G4-B8A |
| Coverage | **Covered** |
| Blockers | Live flag for raw race only |

### G5-24 — Browser: published release offers version path without mutating origin
| Field | Content |
| --- | --- |
| Priority | P1 |
| Preconditions | Dual or single Studio UI; published origin visible to A |
| Identity | A |
| Input | UI “new version” / equivalent control if present |
| Steps | Create successor from UI; reload origin |
| Expected | Origin still PUBLISHED unchanged; child DRAFT listed for A only |
| Layer | browser |
| Evidence | Screenshots; GET origin/child |
| Cleanup | DB leaf-first |
| Dependencies | G5-22; UI surface may need confirmation during implementation |
| Coverage | **New** (UI). Domain/HTTP **Covered** |
| Blockers | UI affordance audit during implementation; no HTTP publish required for DRAFT successor |

---

## F. Playback and privacy

### G5-25 — Actor A plays own PREVIEW via short-lived grant
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | READY PREVIEW for A |
| Identity | A |
| Input | `POST /api/media/playback/grant` |
| Steps | Grant → HTML Audio play (browser or G3 script pattern) |
| Expected | Playable; TTL short; `Cache-Control: private, no-store`; URL not persisted |
| Layer | HTTP / browser / live DEV |
| Evidence | Grant metadata without printing URL; playback success flag |
| Cleanup | None for grant; delete asset later |
| Dependencies | G3 |
| Coverage | **Covered** (API + G3 script); dual-artist packaging **Partial** |
| Blockers | None for API reuse |

### G5-26 — Actor B denied A’s PREVIEW and MASTER
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | A’s READY PREVIEW + MASTER |
| Identity | B |
| Input | A’s mediaAssetIds |
| Steps | B requests grants for both |
| Expected | Uniform deny; no URL |
| Layer | HTTP / browser |
| Evidence | Error code; no `url` field |
| Cleanup | Standard |
| Dependencies | G3 |
| Coverage | **Covered** at API; **New** at dual browser |
| Blockers | Browser harness for UI proof |

### G5-27 — MASTER playback denied even to owner in PREVIEW policy path
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | READY MASTER for A |
| Identity | A |
| Input | Playback grant for MASTER id |
| Steps | Call grant API |
| Expected | Deny (MASTER not PREVIEW) |
| Layer | unit / HTTP |
| Evidence | Policy code |
| Cleanup | Standard |
| Dependencies | G3 |
| Coverage | **Covered** |
| Blockers | None |

---

## G. Regression and commercial isolation

### G5-28 — Full dual-artist regression pack (reuse G1–G4 suites)
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | Worktree with G4 accepted baseline |
| Identity | N/A (suite) |
| Input | `npm test` (and documented gated lives separately) |
| Steps | Run full suite; record counts; confirm HTTP constant false |
| Expected | No new failures vs G4 baseline; skips only documented gates |
| Layer | integration |
| Evidence | Pass/skip/fail counts; constant line in `publishActivation.ts` |
| Cleanup | None |
| Dependencies | G4-B8A regression numbers as reference |
| Coverage | **Covered** mechanism; G5 must **re-run** after any G5 code |
| Blockers | Implementation not started — design phase must not run as acceptance |

### G5-29 — Checkout, deposits, Fan, mint remain locked after dual-artist flows
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | After G5-18 (and any authorized browser flows) |
| Identity | A and B |
| Input | Policy evaluators + table counts |
| Steps | Assert `depositsEnabled === false`; Sepolia `accessGranted === false`; no new `PilotCheckoutOrder`; no Fan grants; `tokenId` null on publishes |
| Expected | All locked |
| Layer | integration / HTTP |
| Evidence | Assertions snapshot |
| Cleanup | Standard |
| Dependencies | G4 criterion 13 |
| Coverage | **Covered** patterns; dual-artist packaging **Partial** |
| Blockers | None for domain asserts |

### G5-30 — No CLEAVER special-casing / no C-BIND/1 change
| Field | Content |
| --- | --- |
| Priority | P0 |
| Preconditions | G5 implementation branch (future) |
| Identity | Synthetic A/B only |
| Input | Diff review + directive checklist |
| Steps | 1. Confirm fixtures are generic. 2. Confirm no C-BIND/1 schema/API edits. 3. Confirm directive invariants. |
| Expected | Checklist pass; STOP if CLEAVER-only path or C-BIND touch appears |
| Layer | review / static |
| Evidence | Diff notes in future evidence doc |
| Cleanup | N/A |
| Dependencies | Generic Studio directive; C-BIND docs |
| Coverage | **New** as G5 exit checklist (process) |
| Blockers | None for design |

---

## Layer plan (future execution)

| Layer | Cases primarily served | Tooling |
| --- | --- | --- |
| unit / integration / HTTP | G5-01…03, 06…09, 11…12, 14…19, 21…23, 25…29 | Vitest + PGlite/PG (existing) |
| live DEV | G5-06…10, 23 (unique race), 25 | Existing gated live tests + R2 |
| browser | G5-04, 05, 10, 13, 24, 26 | Reuse existing Chromium scripts (D-G5-02). G5-20 excluded (deferred) |
| review | G5-30 | Human + diff |

## P0 failure rule

Any failed **P0** case blocks a future G5 PASS candidate. G5-20 is P1 and **`DEFERRED_BY_CTO`**: not running it is **correct**. Marking it PASS without a separate activation decision is forbidden.

## Evidence package (when implementation is authorized)

Proposed future file (do not create now): `docs/pilot/MOC-PILOT-002C-D6-G5-EVIDENCE.md` with per-case results, residual risks, HTTP constant proof, and cleanup attestation.

## STOP

Design is **approved**. Implementation is **not authorized**. Do not execute cases. Do not enable HTTP publish. Do not start G6. Await CTO authorization of G5-A per the [incremental plan](./MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md).
