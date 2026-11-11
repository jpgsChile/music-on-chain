# MOC-PILOT-002C — Prioritized gap register

| Field | Value |
|-------|-------|
| **Purpose** | P0–P3 findings for CLEAVER and future Fan/Stellar pilots with evidence, effort, and CTO decision flags. |
| **Dependencies** | [Artist Studio audit](./MOC-PILOT-002C-ARTIST-STUDIO-AUDIT.md) · [Frontend UX](./MOC-PILOT-002C-FRONTEND-UX-AUDIT.md) · [Multichain UX](./MOC-PILOT-002C-MULTICHAIN-UX-ASSESSMENT.md) |
| **Status** | Draft — register only |
| **Owner** | Product / Architecture |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) · [UX-001 containment](./MOC-PILOT-002C-UX001-CONTAINMENT.md) · [Generic Artist Studio directive](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-PRIORITIZED-GAP-REGISTER.md -->

## Legend

| Severity | Meaning |
| --- | --- |
| P0 | Blocks CLEAVER operation or integrity/security |
| P1 | Significant friction for publish/navigation |
| P2 | Usability / future prep |
| P3 | Aesthetic / evolutionary |

Effort: **S** ≤2d · **M** ≤1–2w · **L** >2w (engineering estimate, not a quote).

## P0

| ID | Description | Evidence | Journey | Impact | Recommendation | Deps | Effort | CTO? |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G-001 | No durable audio pipeline for Studio publish | Wizard/`previewUrl`; `coverUrl.ts` notes; no upload API | CLEAVER | Published tracks lack durable audio | Define CLEAVER media strategy (object storage + signed URLs) or scope MVP as metadata-only with explicit disclaimer | Storage vendor | L | **Yes** |
| G-002 | Fan library hard-codes `isOwned={false}` | `app/fan-dashboard/page.tsx` | Fan | Purchased/owned audio unplayable | Wire ownership from authority (not localStorage alone) or hide library until real | Payments entitlement | M | Yes if fan demo in CLEAVER week |
| G-003 | Live checkout must remain closed for CLEAVER unless separately approved | `LIVE_SUBMISSION_BUILD_LOCKED`; release banners | CLEAVER commerce | Accidental live money flow | Keep blocked; CLEAVER success = Studio+identity+metadata (+ optional local pilot purchase) | 002A gate | — | **Yes** (confirm non-goals) |
| G-004 | Consent is advisory, not a hard publish gate | Release banners always show `consentRequired` | CLEAVER rights | Risk of “published” without recorded consent | Hard-block publish until sovereignty consent for CLEAVER works OR label releases as DRAFT/pilot | Sovereignty API | M | **Yes** |
| G-034 | Fan deposit UX invited real USDC into Base Sepolia (UX-001) | Was: `FanWalletCard` deposit modal + CEX links + “Base (listo)” with chainId 84532 | Fan | Wrong-network fund loss | **Contained 2026-11-01:** `assessUsdcDepositPolicy` fail-closed; deposit CTA/exchange links removed — see [UX-001 containment](./MOC-PILOT-002C-UX001-CONTAINMENT.md) | — | S | Contained; CTO review |

## P1

| ID | Description | Evidence | Journey | Impact | Recommendation | Deps | Effort | CTO? |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G-010 | No band-as-shared-wallet product; band vs soloist must share generic Studio | i18n warnings; `fiveBands` fixtures | First real profile | Confusion if band ≠ wallet | Model CLEAVER as real **`ArtistProfile`** administered by authorized **`Actor`**; same path for band/soloist; multi-admin evolutionary ([directive](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md)) | C-BIND (no change) | M–L | **Yes** (D2) |
| G-011 | Duplicate Studio routes (`release`/`upload`, `music`/`canciones`) | app/dashboard/* | Artist | Confusion, inconsistent banners | Collapse to single canonical paths | IA | S | No |
| G-012 | Connect modal fake branching (wallet vs email same handler) | `ConnectArtist.tsx` | Artist/Fan login | Expectation mismatch | Use Privy login methods intentionally or one CTA | Privy | S | No |
| G-013 | Fan Economy under `/dashboard/support` | layout special-case | Fan Economy | Fan feels “inside artist studio” | Move to `/fan/...` or rename IA | Routing | M | No |
| G-014 | Mobile: no hamburger / no viewport export / no globals media queries | `Navigation.tsx`, `layout.tsx`, `globals.css` | All | Field use on phone poor | Minimal responsive nav + viewport | Design | M | No |
| G-015 | `/api/releases` lacks dedicated HTTP tests | inventory | CLEAVER QA | Regressions undetected | Add route tests with ephemeral DB | QA | S | No |
| G-016 | Dual write Prisma + localStorage release cache | `lib/release/storage.ts` | CLEAVER | Stale/conflicting UX cache | Read path authority = Prisma only for Studio | — | S–M | No |
| G-017 | Legacy `/artists/[id]` mock vs `/artist/[slug]` | app routes | Fan discovery | Wrong artist data | Deprecate mock route | Content | S | No |

## P2

| ID | Description | Evidence | Journey | Impact | Recommendation | Deps | Effort | CTO? |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G-020 | Evidence = text only in Fan Economy | `SupportMusic.tsx` | Fan Economy | Weak proof UX | Optional URL/file later | Storage | M | Later |
| G-021 | Dead i18n for reverse/release funds | `studio.fanEconomy` keys | Fan Economy | Misleading roadmap | Hide keys or implement | — | S | No |
| G-022 | Shared mission form state in CampaignDesk | `CampaignDesk.tsx` | Artist campaigns | Wrong mission saved | Per-campaign form state | — | S | No |
| G-023 | Jargon leaks (Base Sepolia, RPC, env var) | `lib/i18n.ts`, WagmiProvider | All | Trust/support | Rewrite product copy; move tech to About | Copy | S | No |
| G-024 | No app-level `loading.tsx` / `error.tsx` | absent files | All | Uneven recovery | Add App Router boundaries | Next | S | No |
| G-025 | Profile API still wallet-address path | `app/api/artist/profile/[wallet]` | Identity | Drift from Actor-first | Prefer actorRef routes | Identity | M | Yes if public API freeze |
| G-026 | Orphan `ArtistProfileForm` / `WalletConnect` | unused imports | Debt | Confusion | Delete or wire | — | S | No |
| G-027 | Soft royalty 100% validator | `StepCollaborators` | CLEAVER | Bad splits published | Hard-block advance if ≠100% | — | S | No |
| G-028 | No wrong-network UI despite i18n | wallet.wrongNetwork unused | Future Base | — | Wire when checkout unlocks | Wagmi | S | With checkout |

## P3

| ID | Description | Evidence | Journey | Recommendation | Effort | CTO? |
| --- | --- | --- | --- | --- | --- | --- |
| G-030 | Analytics/royalties/tickets thin error states | pages | Studio | Align on StudioStates | S | No |
| G-031 | Passkey/vendor names in connect copy | i18n | Login | Softer product language | S | No |
| G-032 | Stellar branding on landing | HeroBanner | Marketing | Keep for investor demo or soften for CLEAVER consumer | S | Optional |
| G-033 | WCAG formal audit not run | no browser | All | Schedule axe/keyboard pass | M | No |

## Buckets for planning

### Before CLEAVER pilot (minimum)

- Decide G-001, G-003, G-004, G-010 (CTO).
- Fix G-011, G-012, G-015, G-016, G-027 if publishing is in scope.
- If any fan demo: G-002, G-014 (basic).

### Before Fan / Stellar pilot

- G-013, G-020, G-021, G-022, G-002 (authority), multichain IA from assessment doc.
- Keep Soroban contracts unchanged until product mode is clear.

### Later

- G-023–G-033, checkout unlock package (separate CTO gate), gas sponsorship research only.
