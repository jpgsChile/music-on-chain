# MOC-PILOT-002C — Frontend UX/UI audit

| Field | Value |
|-------|-------|
| **Purpose** | Journey-level and visual UX audit of Artist Studio and Fan surfaces for CLEAVER preparation and future Stellar/Fan pilots. |
| **Dependencies** | [Artist Studio audit](./MOC-PILOT-002C-ARTIST-STUDIO-AUDIT.md) · UX copy rules (`.cursor/rules/ux-copy.mdc`) |
| **Status** | Draft — audit only |
| **Owner** | Product / UX |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Multichain UX](./MOC-PILOT-002C-MULTICHAIN-UX-ASSESSMENT.md) · [Gap register](./MOC-PILOT-002C-PRIORITIZED-GAP-REGISTER.md) · [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-FRONTEND-UX-AUDIT.md -->

## Method

- **Static:** routes, components, `lib/i18n.ts`, CSS/layout.
- **Browser:** not executed (no listener on `127.0.0.1:3461` during audit). Visual claims below are **static-only** unless noted.

## Journey 1 — Artista nuevo

Landing → Login → Identidad → Perfil → Artist Studio.

| Step | Exists? | Evidence |
| --- | --- | --- |
| Landing | Yes | `app/page.tsx` |
| Login / connect | Yes | `ConnectArtist`, `Navigation`, Privy via `WagmiProvider` |
| Identity (C-BIND) | Yes (server) | `useCBindSession` → `/api/identity/session` |
| Perfil / canal | Yes | `/dashboard/channel` + `ChannelEditor` |
| Studio gate | Yes | `StudioAuthGate` in `dashboard/layout.tsx` |

**Friction / blockers**

- No post-login onboarding or artist-vs-fan role chooser.
- Connect modal shows wallet vs email cards but both call the same `handleConnect()` (`ConnectArtist.tsx`).
- Origin / ready failures recoverable without F5 (002B lifecycle); still possible origin-unknown friction.
- `privySetup` screen exposes `NEXT_PUBLIC_PRIVY_APP_ID` in UI when misconfigured (`WagmiProvider.tsx`).

**Abandonment risks:** first-time origin block; empty channel before marketplace recognition; no guided “first release” path from dashboard empty states beyond copy.

**Mobile:** nav is `flex-wrap` without hamburger (`Navigation.tsx`); studio sidebar scrolls horizontally on small screens (`StudioSidebar`).

## Journey 2 — CLEAVER (artista con obra)

Login → Perfil → Banda → Colaboradores → Release → Tracks → Declaraciones → Publicación.

| Step | Exists? | Evidence |
| --- | --- | --- |
| Login / Studio | Yes | as Journey 1 |
| Perfil | Yes | channel |
| **Banda** | **No UI** | Only warnings in i18n (“No uses la cuenta de la banda”); fixtures `fiveBands.ts` |
| Colaboradores | Partial | `/dashboard/collaborators`, wizard `StepCollaborators`, invites `/dashboard/join` |
| Release / tracks | Partial | wizard; metadata; audio not durable |
| Declaraciones | Yes | `/dashboard/sovereignty` |
| Publicación comercial | Blocked / soft | Prisma can persist; checkout closed; consent is banner not hard gate |

**Friction**

- Duplicate entries: `/dashboard/release` vs `/upload`; `/music` vs `/canciones`.
- Royalty split indicator soft (does not hard-block advance).
- Always-visible `checkoutClosed` / `consentRequired` on release page — clear for integrity, high cognitive load for CLEAVER dry-run.
- No draft save / exit confirm observed in wizard.

## Journey 3 — Fan nuevo

Landing → Registro → Descubrimiento → Artista → Música → Biblioteca.

| Step | Exists? | Notes |
| --- | --- | --- |
| Landing / marketplace section | Yes | `app/page.tsx` `#marketplace` |
| Registro dedicado fan | No | Same Privy connect as artist |
| Descubrimiento | Partial | `/artists`, marketplace cards; no search/filter/pagination |
| Artista | Partial | `/artist/[slug]` + legacy `/artists/[id]` mock stack |
| Biblioteca | Partial / broken | Section in `fan-dashboard`; **`isOwned={false}` hard-coded** (`app/fan-dashboard/page.tsx`) → owned audio unplayable |
| Fan gate | Inconsistent | Custom gate on fan-dashboard vs `StudioAuthGate variant="fan"` on `/dashboard/support` |

## Journey 4 — Fan Economy

Descubrimiento → Campaña → Tarea → Evidencia → Validación → Recompensa.

| Step | Exists? | Evidence |
| --- | --- | --- |
| Artist campaigns desk | Yes | `/dashboard/campaigns` → `CampaignDesk` |
| Fan participate | Partial | `/dashboard/support` → `SupportMusic` (artist-shaped URL) |
| Evidence | Partial | Single text field; no media upload |
| States in copy | Yes | i18n `stateAwaitingEvidence` … `stateRewardAuthorized` |
| Stellar proof display | Yes | `StellarProofCard`, demo `/demo/stellar-proof` |
| Release unused / reverse | No UI | Dead i18n keys only |

**Abandonment:** fan must enter `/dashboard/support`; shared mission form state across campaigns in `CampaignDesk` (single state object).

## Journey 5 — Interacción blockchain

| Step | Exists? |
| --- | --- |
| Connect account | Yes (Privy) |
| Explicit signing / tx pending / confirmed | **No** in product pages |
| Checkout confirm | UI present, permanently unavailable (`PurchaseModal` disabled; checkout API 403) |
| Error recovery for chain tx | N/A (no live studio txs) |
| Wrong-network UI | i18n key exists; **not rendered** |

## Visual / IA / a11y (static)

| Topic | Finding | Evidence |
| --- | --- | --- |
| Hierarchy | Studio uses shared `StudioPageHeader` / empty / loading | `StudioStates.tsx` |
| Navigation consistency | Strong inside studio sidebar; global nav dense | `StudioSidebar`, `Navigation` |
| Responsive | Breakpoints ad-hoc; **no** `@media` in `globals.css`; **no** `viewport` export in `app/layout.tsx` | files cited |
| Forms | Channel autosave states strong; wizard validation uneven | `ChannelEditor`, `StepCollaborators` |
| Empty / loading / error | Studio primitives good; analytics/royalties/tickets weak error branches | UX inventory |
| Transactional feedback | No real chain feedback loop | — |
| WCAG 2.2 AA | **Not measured in browser**; `role="alert"` on connect recovery; keyboard path for modal dialog present | static only |
| Contrast | Not measured (no live screenshots) | — |
| ES / EN | Studio/auth/fanDashboard keys dual-locale | `lib/i18n.ts` |
| Jargon leaks | Base Sepolia, on-chain, Stellar Testnet, MetaMask, env var name, Ledger/Entitlements in places | i18n lines noted in exploration |
| Visual system debt | Duplicate routes; orphan forms; vendor-named setup screen | — |

## Terminology vs product rules

Rules prefer Cuenta / avoid Wallet Address, Gas, RPC, Signer. Residual leaks remain (RPC provenance string, wallet in collaborator warnings, Base Sepolia in checkout copy). Stellar is intentionally visible in fan-economy/demo surfaces.

## CLEAVER UX risk (frontend)

Highest: durable media missing, band workflow missing, consent/checkout messaging without a clear “pilot dry-run success” path, mobile nav inadequate for field use, fan library broken if CLEAVER also demos fan side.
