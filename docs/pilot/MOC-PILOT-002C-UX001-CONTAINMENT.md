# MOC-PILOT-002C — UX-001 USDC deposit containment

| Field | Value |
|-------|-------|
| **Purpose** | Record the fail-closed fix that stops the UI from inviting real USDC deposits into a test environment (Base Sepolia / chainId 84532). |
| **Dependencies** | [Visual audit addendum](./MOC-PILOT-002C-VISUAL-AUDIT-ADDENDUM.md) · [Gap register](./MOC-PILOT-002C-PRIORITIZED-GAP-REGISTER.md) |
| **Status** | Active — containment implemented; **visual verification pending**; awaiting CTO review |
| **Owner** | Architecture / Application Security |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Generic Artist Studio directive](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) · [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-UX001-CONTAINMENT.md -->

## Marker

**`MOC_PILOT_002C_UX001_CONTAINMENT_PASS`** (automated / code containment)

Baseline HEAD `71b49d547809169c938ac7b70a6e754c707fcbc0` on `feature/moc-pilot-002a`. No commit, push, deploy, migration, or chain transaction in the containment cycle.

**Visual verification:** still **pending** (browser confirmation of closed deposit UX before treating the surface as demo-safe). See [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md).

## Verification (2026-11-01)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `vitest` `usdcDepositPolicy` (84532 / 8453 / unknown / non-Base) | 4/4 pass |
| `vitest` `actorSession` + `authLifecycle` | 26/26 pass (no auth regression) |
| `vitest` `sepolia.readiness` + checkout activation filter | Pass; `liveSubmissionPermitted === false` |
| ESLint on containment files | Pass |
| `npm run docs:validate` | 203 docs OK |
| FanWalletCard exchange URLs / deposit CTA | Absent in code |
| Browser visual confirmation | **Pending** |

## Root cause

`components/FanWalletCard.tsx` exposed an active “Depositar USDC” flow that:

- Copied the account address as a deposit destination.
- Linked to Coinbase and Binance.
- Displayed `appChain.id` (default **84532**, Base Sepolia via `lib/wagmi.ts`).
- Labeled the environment as “Base (listo)” / “USDC en Base”.

There was no switch-network guard and no fail-closed policy: users could be induced to send mainnet funds to a test context.

## Before → after

| Aspect | Before | After |
| --- | --- | --- |
| Environment label | “Base (listo)” | “Base Sepolia — Entorno de pruebas” (ES) / equivalent EN |
| Deposit CTA | Active modal opener | Removed; closed status only |
| Exchange links | Coinbase / Binance | Absent |
| Address hint | “Cópialo para depositar” | “No es un destino para enviar fondos” |
| Policy | Implicit | `assessUsdcDepositPolicy` — `depositsEnabled` always `false` |
| Other chainIds | Would still open deposit UX | Still closed (fail-closed) |

## Files modified

- `lib/auth/usdcDepositPolicy.ts` (new)
- `lib/auth/usdcDepositPolicy.test.ts` (new)
- `components/FanWalletCard.tsx`
- `lib/i18n.ts` (`fanWallet.*` ES/EN)
- This document

## Checkout

Unchanged: `LIVE_SUBMISSION_BUILD_LOCKED` / `/api/checkout/base-sepolia` remains fail-closed. No payment activation.

## Residual risks

- Users can still copy the truncated/full account id from the card or advanced panel; copy is framed as session/test identity, not a deposit destination. Residual social-engineering risk if users ignore warnings.
- Mainnet `NEXT_PUBLIC_BASE_CHAIN=mainnet` also keeps deposits disabled until an explicit future enablement.
- External wallets can still receive transfers outside the app — UI containment only.

## Architectural note

Commercial deposit enablement requires a separate CTO authorization and dedicated controls — never inferred from chainId alone.
