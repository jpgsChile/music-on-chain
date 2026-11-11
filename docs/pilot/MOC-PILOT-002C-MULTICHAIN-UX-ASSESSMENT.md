# MOC-PILOT-002C — Multichain UX assessment (Base / Stellar)

| Field | Value |
|-------|-------|
| **Purpose** | Assess how Base (Artist Studio) and Stellar/Soroban (Fan Economy) should appear to users without proposing unauthorized bridging or chain changes. |
| **Dependencies** | [Artist Studio audit](./MOC-PILOT-002C-ARTIST-STUDIO-AUDIT.md) · [Frontend UX](./MOC-PILOT-002C-FRONTEND-UX-AUDIT.md) · [C-BIND](../C-BIND.md) |
| **Status** | Draft — assessment only; no blockchain architecture changes |
| **Owner** | Architecture / Web3 UX |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Gap register](./MOC-PILOT-002C-PRIORITIZED-GAP-REGISTER.md) · [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-MULTICHAIN-UX-ASSESSMENT.md -->

## Current product split (as implemented)

| Surface | Intended rail | User-visible today |
| --- | --- | --- |
| Artist Studio | Base / EVM + Privy | Login via Privy; `MusicRelease.network` default `"base"`; checkout **blocked** |
| Fan Economy / proofs | Stellar / Soroban | Campaigns, support desk, Stellar proof cards, demo page |
| Marketplace / fan dashboard | Mixed / mock | Ownership often localStorage; Stellar links on landing/demo |

**C-BIND/1** already provides chain-independent Actor identity (`ActorRef` ≠ wallet ≠ Privy subject). This is the correct backbone for multichain UX.

## Evaluation criteria

### 1. Separación Artist / Fan

- **Today:** Shared Privy login; Studio vs fan-dashboard vs `/dashboard/support` (fan desk under artist path).
- **Risk:** Role confusion; CLEAVER artist may land in fan tools via support URL.
- **Direction:** Keep one Actor; separate **product modes** (Studio vs Fan) with clear nav IA — not separate logins unless product requires it.

### 2. Wallet abstraction

- Spanish UI prefers **Cuenta**.
- Privy embeds wallets; Connect modal still mentions MetaMask/Coinbase.
- `ActorWallet` is capability-only in schema — align all fan/artist copy to that model.

### 3. Network abstraction

- Exposing “Base Sepolia” and “Stellar Testnet” in product copy increases support burden.
- Prefer environment labels (“entorno de prueba”) on artist commerce surfaces until mainnet.
- Keep chain names on **Who We Are / demo / technical** surfaces if needed for investors.

### 4. Identidad independiente de blockchain

- **Strength:** Implemented and tested (002B).
- Do not reintroduce wallet-as-primary-id in profile APIs that still accept `[wallet]` path segments (`app/api/artist/profile/[wallet]/route.ts` — review before CLEAVER).

### 5. Transacciones y firmas explícitas

- Artist publish today is **off-chain Prisma**, not a chain signature.
- Fan-economy Stellar materialization must remain labeled as evidence/demo when not a payment (`stellarExplanation` pattern in i18n).
- When Base checkout unlocks later: explicit confirm → pending → result; never silent broadcast.

### 6. Gas sponsorship (future only)

- Not implemented; do not promise in CLEAVER MVP copy.
- If considered later: product language “sin costo de red” with fail-closed when sponsor unavailable.

### 7–8. Errores de red y confirmación

- Auth origin/ready recovery exists.
- No studio chain tx state machine in UI.
- Checkout path fail-closed (good). Fan-economy should keep fail-closed on proof/RPC failures without inventing success.

### 9. Transferencia de contexto Artist ↔ Fan

- Same Actor can theoretically use both desks.
- Missing: explicit mode switcher and deep-links that preserve Actor session without remount races (session hardening helps).

### 10. Duplicación de perfiles / cuentas

- Mitigated by C-BIND uniqueness `(issuer, subject)` → one Actor.
- Residual: `ArtistProfile.wallet` lookup and legacy mock artist pages can show **different** public faces than Actor channel.

### 11. Seguridad y consentimiento

- Sovereignty/consent surfaces exist; release page warns but does not hard-block publish on missing consent.
- Checkout locked protects financial integrity.
- Do not bridge Base↔Stellar assets for CLEAVER; no automatic interoperability proposed.

## Bridging / interoperability

**No bridging recommended** for CLEAVER or immediate Fan pilot. Functional need is not demonstrated: Artist publishes metadata on MOC Postgres; Fan campaigns are a separate economic story. Cross-rail messaging should be narrative (“same Artist identity”), not token bridges.

## Recommendations (UX architecture only)

1. Product modes: **Studio (Base-ready)** vs **Fan (Stellar-aware)** under one Actor.
2. Hide testnet chain brands from primary CTAs; keep in advanced/demo.
3. Treat Stellar proof UI as **certified activity**, not payment, until accounting says otherwise.
4. Before unlocking Base checkout: ship explicit signing journey + network-switch UI (keys already partially in i18n).
5. Never use unverified chain addresses as Actor identity.

## Out of scope (explicit)

- No Soroban contract changes.
- No C-BIND/1 changes.
- No Base Sepolia activation.
- No schema migrations in this audit.
