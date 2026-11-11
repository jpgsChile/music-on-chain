# MOC-PILOT-002C — Visual audit addendum

| Field | Value |
|-------|-------|
| **Purpose** | Contrast CTO visual observations on key surfaces with code evidence; prioritize deposit and funding risk. Complements—does not replace—the five 002C audit reports. |
| **Dependencies** | [Frontend UX audit](./MOC-PILOT-002C-FRONTEND-UX-AUDIT.md) · [Artist Studio audit](./MOC-PILOT-002C-ARTIST-STUDIO-AUDIT.md) · [Gap register](./MOC-PILOT-002C-PRIORITIZED-GAP-REGISTER.md) · [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) |
| **Status** | Draft — visual addendum; UX-001 contained separately |
| **Owner** | Product / Security / UX |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Multichain UX](./MOC-PILOT-002C-MULTICHAIN-UX-ASSESSMENT.md) · [UX-001 containment](./MOC-PILOT-002C-UX001-CONTAINMENT.md) · [Generic Artist Studio directive](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-VISUAL-AUDIT-ADDENDUM.md -->

## Marker

**`MOC_PILOT_002C_VISUAL_REVIEW_COMPLETE`**

CTO visual evidence accepted as input. Code confirmation completed for UX-001…UX-009. No transfers, signatures, or purchases executed in this cycle. No browser re-run required where code fully explains the observation.

Baseline HEAD for prior audit: `71b49d547809169c938ac7b70a6e754c707fcbc0`.

## Surfaces contrasted

| Surface | Primary code |
| --- | --- |
| `/artists` | `app/artists/page.tsx`, `components/ArtistCard.tsx`, `data/artists.ts` |
| `/artist/cleaver` | `app/artist/[slug]/page.tsx`, fixture `slug: "cleaver"` in `data/artists.ts` |
| `/#marketplace` | `app/page.tsx` + marketplace section / `HeroBanner` |
| `/fan-dashboard` | `app/fan-dashboard/page.tsx`, `components/FanWalletCard.tsx` |
| Modal Depositar USDC | `FanWalletCard` buy modal |
| `/dashboard` | `app/dashboard/page.tsx` |

---

## UX-001 — Depósito USDC, red y chainId 84532

| Field | Finding |
| --- | --- |
| Confirmed in code | **Yes** |
| Files | `components/FanWalletCard.tsx`; `lib/wagmi.ts` (`appChain` = `baseSepolia` unless `NEXT_PUBLIC_BASE_CHAIN=mainnet`); `lib/i18n.ts` `fanWallet.*` |
| Data source | Address from Privy/wagmi user wallet (runtime). Chain id from `appChain.id` (**84532** = Base Sepolia). Copy hardcodes “Base (listo)” / “USDC en Base”. |
| Action state | **Active UI** that opens external Coinbase/Binance links and copies the address. **No** in-app USDC transfer, **no** `wallet_switchEthereumChain`, **no** guard that verifies the user’s exchange/network before send. |
| Controls against wrong environment | Warning text only (`warningText`). Advanced panel shows numeric chain id. Step 1 label says **“Entorno: Base (listo)”** while default config is **Sepolia (84532)** — branding/network mismatch. |
| Impact | **Security / funds:** user can send mainnet USDC (or wrong asset) to a Sepolia-oriented address narrative; irreversible loss. **UX:** false confidence (“Base listo”). **Commercial:** looks like a real deposit rail. |
| Visual vs untested | Visual: modal + chainId display. Untested here: actual CEX deposit outcome (not executed). |
| Minimal fix | (1) Label environment explicitly as “Base Sepolia (prueba)” when `appChain.id === 84532`. (2) Remove or gate external deposit CTAs until a sponsored/test faucet path exists. (3) Never imply mainnet Base while chainId is 84532. |
| Severity | **P0** |
| Maps to | Extends **G-003**, **G-023**, **G-028**; new deposit-specific risk |

---

## UX-002 — Campaña “New Album Funding”, deadline ~29/06/2026, botón Aportar

| Field | Finding |
| --- | --- |
| Confirmed in code | **Yes** |
| Files | `data/artists.ts` (`crowdfunding.title: "New Album Funding"`, `deadline: "2026-06-30"`); `components/CrowdfundingCard.tsx` (`formatDeadline` with `toLocaleDateString("es", …)`); `components/ContributeModal.tsx`; i18n `crowdfunding.contribute` = “Aportar” |
| Data source | **Static fixture** in `data/artists.ts` — not Prisma, not chain. |
| Action state | **Aportar opens modal** (active). Confirm button in modal is **`disabled`** and labeled checkout unavailable; `handleConfirm` only sets error string. |
| Deadline 29 vs 30 | ISO `2026-06-30` parsed as UTC midnight → in America/Santiago displays as **29 jun 2026** (`formatDeadline` forced `"es"`). Visual “29/06/2026” matches code timezone effect. |
| Impact | UX: looks like live funding. Commercial: false scarcity/progress. Security: low (funds not taken in-app) but trust risk if fans believe they contributed. |
| Minimal fix | Mark campaign as “demo / no live funding”; or hide Aportar until real rail; fix deadline formatting with locale + explicit date-only parsing. |
| Severity | **P1** (trust); not P0 while contribute confirm stays disabled |
| Maps to | **G-003**, marketplace mock themes in Studio audit |

---

## UX-003 — Precios, disponibilidad y progreso desde fixtures/mocks

| Field | Finding |
| --- | --- |
| Confirmed in code | **Yes** |
| Files | `data/artists.ts` — CLEAVER tracks `price: 1|2`, crowdfunding `raisedAmount: 1250` / `targetAmount: 5000`, NFT ticket `price: 20` / `supply: 300`; `lib/crowdfunding.ts` localStorage (unused by current disabled contribute path); ownership localStorage modules |
| Data source | **Mock/fixture**. Progress bar uses fixture raised (or optional override prop — not chain). |
| Action state | Display **active**; purchase/contribute/ticket confirms **disabled / unavailable**. |
| Impact | Commercial confusion; CLEAVER public page looks “live”. |
| Minimal fix | Badge “Demo / datos de ejemplo” on artist public surfaces; drive Studio catalog from Prisma for Actor-backed artists. |
| Severity | **P1** |
| Maps to | Studio audit MOCK_ONLY fan surfaces; **G-016**, **G-017** |

---

## UX-004 — Predominancia Stellar Hackathon sobre descubrimiento musical

| Field | Finding |
| --- | --- |
| Confirmed in code | **Yes** |
| Files | `components/HeroBanner.tsx`; i18n `hero.judgeEyebrow`: “Music On Chain · Stellar Hackathon”; primary CTA → `/demo/stellar-proof`; marketplace links secondary |
| Data source | Copy + certified tx hash constant in HeroBanner (not marketplace DB). |
| Action state | Links **active** (demo / explorer). |
| Impact | UX IA: investor/hackathon story dominates fan music discovery. CLEAVER discovery diluted on landing. |
| Minimal fix | For CLEAVER pilot landing: demote hackathon block or swap hero to Marketplace/CLEAVER; keep Stellar proof under `/demo` or About. |
| Severity | **P1** for CLEAVER consumer pilot; **P2** if audience is judges/investors |
| Maps to | Multichain assessment § branding; **G-032** |

---

## UX-005 — Inconsistencia 0/3 y «Tu estudio está listo»

| Field | Finding |
| --- | --- |
| Confirmed in code | **Yes** |
| Files | `app/dashboard/page.tsx`: `setupDone` from `[hasChannel, hasSales \|\| currentArtist, hasSales]`; `StudioProgress` `current={setupDone} total={3}`; empty state title i18n `studio.dashboard.emptyTitle` = **“Tu estudio está listo”** when `!hasSales` |
| Data source | Profile (API/Prisma) + `getArtistByWallet` fixture + local stats — **not** a single coherent checklist. |
| Logic issue | Empty title claims “listo” while progress can show **0/3** (no channel, no sales, wallet not mapped to fixture). Middle step can flip true via fixture wallet match without a published work. Copy contradicts progress. |
| Impact | Artist onboarding confusion; CLEAVER may think Studio is complete when checklist is empty. |
| Minimal fix | Rename emptyTitle to “Empieza aquí” / tie progress steps 1:1 to channel + first release + first sale; remove fixture shortcut from setup checklist. |
| Severity | **P1** |
| Maps to | New relative to G-register; aligns with onboarding gaps in Frontend UX audit |

---

## UX-006 — Separación modos Artist / Fan

| Field | Finding |
| --- | --- |
| Confirmed in code | **Yes** |
| Files | `components/Navigation.tsx` (Artist Studio + Fan links, same Privy connect); `app/dashboard/layout.tsx` (StudioAuthGate); `app/fan-dashboard/page.tsx` (ad-hoc gate); `/dashboard/support` fan desk under artist path |
| Data source | N/A (IA) |
| Action state | Both modes reachable with same session. |
| Impact | Role confusion; CLEAVER artist may open fan deposit UI. |
| Minimal fix | Clear mode switcher / distinct fan base path; hide Depositar USDC from artist-critical demos if unused. |
| Severity | **P1** |
| Maps to | **G-013**, Multichain UX §1 |

---

## UX-007 — Contenido ES/EN inconsistente

| Field | Finding |
| --- | --- |
| Confirmed in code | **Yes** |
| Files | Fixture strings in `data/artists.ts` (EN: “New Album Funding”, “Help us fund…”, benefits); `CrowdfundingCard` `PERK_LABELS` hard-coded **Spanish**; `formatDeadline(..., "es")` ignores UI locale; chrome via `lib/i18n.ts` is dual-locale |
| Data source | Mixed fixture + i18n |
| Impact | Broken bilingual product surface on CLEAVER page. |
| Minimal fix | Move campaign copy into i18n or locale maps; use `useLocale()` in `formatDeadline`; localize perk labels. |
| Severity | **P2** (P1 if CLEAVER demo must be fully ES) |
| Maps to | Frontend UX ES/EN note; copy debt |

---

## UX-008 — Jerarquía de tarjetas de artistas

| Field | Finding |
| --- | --- |
| Confirmed in code | **Yes** (structure) |
| Files | `ArtistCard.tsx`: avatar → “Ver artista →” before name/description; equal grid on `/artists` |
| Visual (CTO) | Hierarchy weak / CTA before identity |
| Impact | Discovery scan cost; CLEAVER not visually primary beyond being one fixture among N. |
| Minimal fix | Name first; optional featured CLEAVER slot for pilot; reduce link-before-title. |
| Severity | **P2** |
| Maps to | Frontend visual debt; **G-030**-class |

---

## UX-009 — Estados comerciales (compra, financiación, entradas)

| Field | Finding |
| --- | --- |
| Confirmed in code | **Yes** |
| Files | `PurchaseModal.tsx` (confirm **disabled**, `checkoutUnavailable`); `ContributeModal.tsx` (confirm **disabled**); `TicketPurchaseModal.tsx` (`handleBuy` sets unavailable; confirm disabled pattern); `TestnetCheckoutNotice`; API `checkout/base-sepolia` 403 |
| Data source | Quotes from fixtures/helpers; **no** live settlement |
| Action state | UI browsable; **money movement blocked** in-app |
| Impact | Positive for safety if labeled; negative if CTAs look live (Aportar enabled until modal). |
| Minimal fix | Disable or relabel outer Aportar/Comprar as “No disponible”; keep fail-closed backend. |
| Severity | **P1** trust / **P0** if any path still submits value (none found in these modals) |
| Maps to | **G-003**, **G-028** |

---

## Priority matrix (addendum)

| ID | Severity | Theme |
| --- | --- | --- |
| UX-001 | **P0** | Deposit / wrong-network fund loss risk |
| UX-002 | P1 | Demo crowdfunding looks live |
| UX-003 | P1 | Fixture economics on public pages |
| UX-004 | P1/P2 | Hackathon hero vs music discovery |
| UX-005 | P1 | Checklist vs “estudio listo” contradiction |
| UX-006 | P1 | Artist/Fan mode bleed |
| UX-007 | P2 | Locale inconsistency |
| UX-008 | P2 | Card hierarchy |
| UX-009 | P1 | Commercial CTAs vs disabled confirm |

---

## Mapping UX-001…009 ↔ G-001…033

| Visual ID | Related gap IDs | Notes |
| --- | --- | --- |
| UX-001 | G-003, G-023, G-028 | New P0 nuance: deposit CTA + Sepolia id vs “Base” copy |
| UX-002 | G-003 | Crowdfunding fixture + disabled contribute |
| UX-003 | G-016, G-017 | Mock prices/progress/catalog |
| UX-004 | G-032 | Stellar Hackathon hero predominance |
| UX-005 | *(new; nearest onboarding gaps in Frontend UX)* | Progress vs emptyTitle; fixture `currentArtist` shortcut |
| UX-006 | G-013 | Artist/Fan IA separation |
| UX-007 | *(copy/i18n; Frontend UX)* | Fixture EN + forced `es` dates |
| UX-008 | G-030-class | ArtistCard hierarchy |
| UX-009 | G-003, G-028 | Disabled purchase/contribute/tickets |
| — | G-001, G-002, G-004, G-010… | Not newly evidenced by these six surfaces; remain from prior audit |

---

## Deposit & funding investigation summary (priority)

1. **In-app contribute/purchase do not move funds** (disabled confirms) — good fail-closed for commerce modals.
2. **Depositar USDC is more dangerous:** it instructs external deposits to the user’s address while advertising “Base” and exposing **84532** — classic wrong-network loss pattern. Treat as **P0 copy/CTA containment** before any CLEAVER fan demo.
3. **Crowdfunding progress and “Aportar”** are fixture theater; confirm stays closed — P1 trust labeling.

## Explicit non-actions

No code changes, no other docs updated, no DB, no contracts, no commit/push/deploy, no transfers/signatures/purchases.

## CTO next step

Review this addendum alongside **D1–D7** in the [executive brief](./MOC-PILOT-002C-EXECUTIVE-DECISION.md). UX-001 containment is **implemented in code**; **visual verification remains pending** before any public deposit messaging in pilot demos.

**STOP.**
