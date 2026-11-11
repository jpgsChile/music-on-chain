# MOC-PILOT-002C — Artist Studio functional & technical audit

| Field | Value |
|-------|-------|
| **Purpose** | Inventory of Artist Studio capabilities, persistence, authorization, and blockchain surfaces with evidence-based classification for the CLEAVER pilot. |
| **Dependencies** | [Identity gate](./MOC-PILOT-002B-IDENTITY-GATE.md) · [Session hardening](./MOC-PILOT-002B-SESSION-HARDENING.md) · [C-BIND](../C-BIND.md) |
| **Status** | Draft — audit only; no product changes |
| **Owner** | Architecture / Product |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Frontend UX audit](./MOC-PILOT-002C-FRONTEND-UX-AUDIT.md) · [Multichain UX](./MOC-PILOT-002C-MULTICHAIN-UX-ASSESSMENT.md) · [Gap register](./MOC-PILOT-002C-PRIORITIZED-GAP-REGISTER.md) · [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-ARTIST-STUDIO-AUDIT.md -->

## Baseline

| Item | Value |
| --- | --- |
| Worktree | `/home/pablo/Pablo/MoC/moc-pilot-002a` |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d547809169c938ac7b70a6e754c707fcbc0` (verified) |
| Method | Static code inspection only; no DB writes; no browser session (port 3461 down) |

## 1. Routes (App Router)

Studio shell: `app/dashboard/layout.tsx` wraps children with `StudioAuthGate` (except fan special-case `/dashboard/support`).

| Route | File | Role |
| --- | --- | --- |
| `/dashboard` | `app/dashboard/page.tsx` | Studio home |
| `/dashboard/channel` | `app/dashboard/channel/page.tsx` | Artist channel / profile |
| `/dashboard/music` | `app/dashboard/music/page.tsx` | Catalog |
| `/dashboard/canciones` | `app/dashboard/canciones/page.tsx` | Alias → same track UI |
| `/dashboard/release` | `app/dashboard/release/page.tsx` | Release wizard + closed-checkout banners |
| `/dashboard/upload` | `app/dashboard/upload/page.tsx` | Duplicate wizard entry (less chrome) |
| `/dashboard/collaborators` | `app/dashboard/collaborators/page.tsx` | Roster / invites |
| `/dashboard/join` | `app/dashboard/join/page.tsx` | Invite accept |
| `/dashboard/sovereignty` | `app/dashboard/sovereignty/page.tsx` | Declarations / consent / disputes |
| `/dashboard/royalties` | `app/dashboard/royalties/page.tsx` | Royalty views |
| `/dashboard/sales` | `app/dashboard/sales/page.tsx` | Sales |
| `/dashboard/analytics` | `app/dashboard/analytics/page.tsx` | Analytics |
| `/dashboard/campaigns` | `app/dashboard/campaigns/page.tsx` | Fan-economy artist desk |
| `/dashboard/tickets` | `app/dashboard/tickets/page.tsx` | Tickets |
| `/dashboard/settings` | `app/dashboard/settings/page.tsx` | Settings |
| `/dashboard/support` | `app/dashboard/support/page.tsx` | Fan-economy fan desk (artist URL) |

Public / fan / marketing (outside studio shell): `app/page.tsx`, `app/artists/page.tsx`, `app/artist/[slug]/page.tsx`, `app/artists/[id]/page.tsx` (legacy mock), `app/fan-dashboard/page.tsx`, `app/demo/stellar-proof/page.tsx`, about/how-it-works/protocol/support/ai-guide.

**No** `app/loading.tsx`, `app/error.tsx`, or `app/not-found.tsx` at tree root (verified absent).

## 2. Frontend components (studio-critical)

| Area | Evidence |
| --- | --- |
| Auth gate / sidebar | `components/studio/StudioSidebar.tsx` (`StudioAuthGate`, `StudioSidebar`) |
| Connect | `components/ConnectArtist.tsx` |
| Identity context | `lib/identity/StudioIdentity.tsx` |
| Channel | `components/studio/ChannelEditor.tsx`, `ChannelPreview.tsx` |
| Release wizard | `components/release-wizard/ReleaseWizard.tsx` + `StepGeneral|Tracks|Collaborators|Pricing|Review.tsx` |
| Shared states | `components/studio/StudioStates.tsx` |
| Fan economy UI | `components/fan-economy/CampaignDesk.tsx`, `SupportMusic.tsx` |
| Orphaned | `components/artist-profile/ArtistProfileForm.tsx` (not imported by pages); `components/WalletConnect.tsx` (wagmi hooks, unused by pages) |

## 3. Hooks & state

| Hook / module | Role | Evidence |
| --- | --- | --- |
| `useAuth` | Privy + MOC logout latch | `lib/auth/useAuth.ts` |
| `useCBindSession` | POST identity session + binding | `lib/auth/useCBindSession.ts` |
| `usePrivyOriginStatus` | Origin allowlist gate | `lib/auth/usePrivyOriginStatus.ts` |
| `useBoundedWait` | Soft timeouts | `lib/auth/useBoundedWait.ts` |
| `authLifecycle` | Connect/logout gates | `lib/auth/authLifecycle.ts` |
| `useOwnership` / `useTrackOwnership` | **localStorage** ownership | `lib/ownership/*` |
| Release UX cache | **localStorage** | `lib/release/storage.ts` (explicitly “Not domain authority”) |

## 4. Application services

| Service | Evidence |
| --- | --- |
| Release persistence | `lib/domain/releaseRepository.ts` → `persistMusicRelease`, `listReleasesByActor` |
| C-BIND store / provision | `lib/c-bind/prismaStore.ts`, `lib/c-bind/session.ts` |
| Actor session | `lib/auth/actorSession.ts` (`SINGLE_ACTIVE_MOC_SESSION_PER_ACTOR`) |
| Sovereignty | `app/api/studio/sovereignty/route.ts` + domain under `lib/domain/sovereignty/` |
| Fan economy domain | `lib/fan-economy/*` |
| Sepolia checkout (blocked) | `lib/domain/payments/sepolia/*` |

## 5. APIs (selected)

| Route | Auth | Classification hint |
| --- | --- | --- |
| `POST/GET/DELETE /api/identity/session` | Privy verify + ActorSession | Real |
| `POST /api/releases` | `requireActorSession` → `persistMusicRelease` | Real persist; **no dedicated route test** |
| `GET /api/releases` | Actor session; forbids foreign `actorRef` | Real |
| `app/api/participations/*` | Invite / accept flows | Real domain paths exist |
| `app/api/studio/sovereignty` | Session-gated studio actions | Real + postgres tests in sovereignty suite |
| `app/api/artist/profile` | Profile API | Present |
| `app/api/fan-economy` | Fan-economy API | Domain + route present |
| `GET/POST /api/checkout/base-sepolia` | Always `blocked()` 403 | **BLOCKED** |
| `GET /api/content/audio` | Capability token + local `storage/protected-audio` | Pilot content path; not wizard upload |
| Economics / settlements / simulation | Multiple under `app/api/economics`, `app/api/payments/simulation` | Partial / harness-oriented |

## 6–7. Prisma relationships (Actor-first)

Evidence: `prisma/schema.prisma`.

```
Actor (actorRef PK)
  ├── IdentityBinding[] (issuer+subject unique, status VIGENTE/…)
  ├── ActorWallet[]     (capability; address unique — not primary identity)
  ├── ArtistProfile?    (optional actorRef unique; wallet optional lookup)
  └── MusicRelease[]
        ├── MusicalWork (workId)
        ├── MusicTrack[] (previewUrl nullable)
        └── Participation[] → ParticipationInvite?
```

`MusicRelease.status` defaults to `"PUBLISHED"` (`schema.prisma` ~96). No separate DRAFT enum enforced in schema beyond string field.

`ActorSession` supports revoke-all / single-active policy in application code (`lib/auth/actorSession.ts`), not a DB unique-partial index.

## 8. Persistence vs mock

| Capability | Reality | Evidence |
| --- | --- | --- |
| Identity / session | PostgreSQL | `Actor`, `IdentityBinding`, `ActorSession`; 002B gates |
| Release publish | Prisma transaction + **also** localStorage cache | `persistMusicRelease`; `lib/release/storage.ts` |
| Track audio bytes | **Not durable via wizard** | `createObjectURL` / cover as data URL notes in `lib/release/coverUrl.ts`; `MusicTrack.previewUrl` string only |
| Protected audio pilot | Local filesystem + capability URL | `app/api/content/audio/route.ts` + `storage/protected-audio` |
| Fan ownership / tickets | localStorage | `lib/ownership/*`, `lib/tickets/events.ts`, `types/ownership.ts` |
| Public artists catalog | Mix of data modules / mock | `app/artists/[id]` uses `@/data/mock` (per UX inventory) |
| Checkout Base Sepolia | Hard-blocked | `activationGate.ts` `LIVE_SUBMISSION_BUILD_LOCKED` |

## 9. File / storage

- **No** general upload API for artist wizard audio.
- Covers may be data URLs in DB (`coverUrl`).
- Pilot protected audio is separate from Studio wizard (`content/audio`).

## 10. Authorization by Actor

- `requireActorSession` / `resolveVerifiedActorSession` (`lib/auth/actorSession.ts`): cookie/bearer hash, revoke/expiry, binding `VIGENTE`, actor match; `x-actor-ref` mismatch → 403.
- Studio UI: `StudioAuthGate` requires authenticated + binding.
- Releases API binds `actorRef` from session, not client claim.

## 11. Publication states

- Default persisted status `"PUBLISHED"`.
- UI always shows `consentRequired` + `checkoutClosed` on release page (`app/dashboard/release/page.tsx` + i18n keys).
- No observed unpublish / draft resume API in wizard surface.

## 12. Blockchain integration

| Rail | Studio relevance | State |
| --- | --- | --- |
| Base / Privy / Wagmi | Login + chain config | Live for auth; **no** `useWriteContract` / sign flows in app/components pages |
| Base Sepolia checkout | Purchase | **BLOCKED** (403) |
| Stellar / Soroban | Fan-economy proof UI + demo | Present in UI/copy; **not** Artist Studio settlement for CLEAVER publish |

## 13. Tests (studio-adjacent)

| Area | Evidence | Note |
| --- | --- | --- |
| Identity / session | `lib/auth/*.test.ts`, singleActive postgres | Strong |
| `persistMusicRelease` | `lib/domain/economics/*`, `lib/pilot/pilot.e2e.test.ts`, pilot publication tests | Domain-level |
| `/api/releases` HTTP | **No dedicated route test found** | Gap |
| Sepolia checkout | `lib/domain/payments/sepolia/*.test.ts` | Fail-closed |
| Fan-economy | `lib/fan-economy/*.test.ts` | Domain |
| Sovereignty | postgres tests under sovereignty | Present |

## 14. Documentation / ADR

- Pilot 002A/002B docs under `docs/pilot/`.
- C-BIND: `docs/C-BIND.md`.
- Actor identity: schema comments ADR-011 ActorId.
- Release/localStorage authority disclaimer: `lib/release/storage.ts`, `lib/domain/provenance.ts`.

## Capability classification matrix

| Capability | Class | Evidence |
| --- | --- | --- |
| Privy login + C-BIND Actor + session | **IMPLEMENTED_AND_TESTED** | 002B PASS; `actorSession`, identity routes |
| Studio auth gate | **IMPLEMENTED_AND_TESTED** | `StudioAuthGate`; auth lifecycle tests |
| Artist channel/profile edit | **IMPLEMENTED_NOT_VALIDATED** | `ChannelEditor` + profile API; no CLEAVER E2E recorded here |
| Release wizard → Prisma | **PARTIAL** | `POST /api/releases` + `persistMusicRelease`; dual localStorage; no HTTP route test; audio not durable |
| Collaborators / invites | **PARTIAL** | pages + `app/api/participations/*`; soft % validation in wizard |
| Sovereignty declarations | **IMPLEMENTED_NOT_VALIDATED** | UI + API + some postgres tests; CLEAVER run not evidenced |
| Durable audio upload for CLEAVER | **NOT_IMPLEMENTED** | No wizard upload pipeline |
| Band entity UI | **NOT_IMPLEMENTED** | Copy-only placeholders; fixtures in `lib/domain/payments/pilot/fiveBands.ts` |
| Live Base purchase | **BLOCKED** | Checkout 403 |
| Fan marketplace ownership | **MOCK_ONLY** | localStorage; `isOwned={false}` hard-coded on fan dashboard |
| Stellar fan-economy desk | **PARTIAL** | Domain + UI; text evidence; artist-URL for fan desk |
| On-chain signing UX | **NOT_IMPLEMENTED** | No page-level sign/write hooks |

## Artist Studio readiness for CLEAVER (summary)

**Can authenticate and enter Studio** with a stable Actor. **Can prepare metadata** for a release and persist rows. **Cannot** deliver a production-grade CLEAVER drop with durable audio, verified rights consent gate as a hard block, or live USDC checkout. Band-as-account is unsupported by design warnings in copy, not by product features.
