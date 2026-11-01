# Artist Studio readiness

| Field | Value |
|-------|-------|
| **Purpose** | Record how far the artist path can go without a real Privy session or invented consent. |
| **Dependencies** | [Auth evidence](./MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md) · [Five bands](./MOC-PILOT-001-FIVE-BAND-READINESS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-30 |
| **Related Documents** | [Hub](../README.md) · [Checkout](./MOC-PILOT-002B-CHECKOUT-INTEGRATION.md) · [Security](./MOC-PILOT-002B-SECURITY-REVIEW.md) |

<!-- doc-id: pilot/MOC-PILOT-002B-ARTIST-STUDIO-READINESS.md -->

## Path

`StudioAuthGate` waits for Privy `ready`, then for `useCBindSession`. Without `authenticated` it shows the connect selector. A binding error stays on the session message and now has **Reintentar**. An eight-second wait replaces the studio spinner. The gate still requires the server binding before `StudioIdentityProvider` supplies `actorRef`. Wallet remains a capability, not the identity.

The release screen states that holder consent is required and that purchase is closed. A missing artist account is called out. CLEAVER stays without a wallet and without consent. No synthetic consent was written.

## Result

ARTIST_STUDIO_READY is not met. Publication was not executed. Persistence of a new release was not exercised in this cycle. The wizard can still be opened only after a real binding, which this cycle does not have.
