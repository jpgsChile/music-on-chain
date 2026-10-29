# MOC-PILOT-001 — Preparación de cinco bandas

| Field | Value |
|-------|-------|
| **Purpose** | Show how five bands share one checklist, with CLEAVER as a reference and four synthetic bands for tests. |
| **Dependencies** | [C-BIND/1](../C-BIND.md) · [Artist profile](../ARTIST_PROFILE.md) · [Audit](./MOC-PILOT-001-CURRENT-STATE-AUDIT.md) |
| **Status** | Draft |
| **Owner** | Product |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [First band notes](../MOC-FIRST-REAL-BAND-PILOT.md) · [Runbook](./MOC-PILOT-001-RELEASE-RUNBOOK.md) |

<!-- doc-id: pilot/MOC-PILOT-001-FIVE-BAND-READINESS.md -->

CLEAVER stays the reference name already present in the catalog. This cycle does not add a contract, a rights assignment, or personal data for that band. The public artist page reads `artist.wallet` for every slug. The previous CLEAVER-only branch was removed.

`lib/domain/payments/pilot/fiveBands.ts` holds five rows and one checklist: invitation, ActorRef, wallet, consent. The other four names (Banda Norte, Puerto Gris, Sala Vacía, Estudio Lumen) are synthetic. Their wallets are obvious test addresses. Invitations are single use. A second consume throws `INVITATION_REUSED`.

`assertProfileBelongsToActor` refuses a session whose ActorRef differs from the profile. A matching wallet is not enough.

What is still required before five real bands sell on testnet:

- A real invitation and a real ActorRef per band.
- A receiving wallet that the band controls. The synthetic addresses are not those wallets.
- Confirmed collaborator consent. The fixture does not invent it for CLEAVER.
- Separate catalog rows, which the artist array already supports without a per-band component.
- The Sepolia gates in [CTO decisions](./MOC-PILOT-001-CTO-DECISIONS.md).

## What Carlos asks each band

The repository does not contain this information. Each band supplies it before a test purchase:

1. The name the catalog should show, and who may accept an invitation.
2. An invitation channel. The ActorRef is created by the session. It is not a wallet.
3. The Base Sepolia address that should receive test USDC, controlled by the band.
4. Written confirmation that test USDC is not money.
5. Cover, audio, and the seconds that may be public as a preview.
6. The test price as a whole number of test USDC.
7. Each participant's role and share. The shares of the creative pool must sum to 100%.
8. A consent record from each collaborator. A missing invite hash does not publish a payable quote.
9. Nothing in this list is filled in here for CLEAVER or for the four synthetic bands.

Spanish and English checkout copy both say TESTNET, test USDC, and that this is not a purchase with real money.
