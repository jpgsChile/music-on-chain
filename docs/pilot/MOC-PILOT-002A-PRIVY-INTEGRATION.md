# Privy development integration

| Field | Value |
|-------|-------|
| **Purpose** | Describe the current Privy gate and the steps required before an artist or fan session can be called real. |
| **Dependencies** | [Readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [C-BIND/1](../C-BIND.md) · [Verified session](../MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Studio publication](./MOC-PILOT-001-PURCHASE-FLOW.md) · [CTO gate](./MOC-PILOT-002A-CTO-APPROVAL-GATE.md) |

<!-- doc-id: pilot/MOC-PILOT-002A-PRIVY-INTEGRATION.md -->

This worktree has no `NEXT_PUBLIC_PRIVY_APP_ID`. The home screen says the session is unavailable. It does not display a candidate id, a database URL, or a wallet. `classifyPrivyAppId` returns `MISSING`, `PLACEHOLDER`, or `PRESENT_UNVERIFIED`. `PRESENT_UNVERIFIED` is not a completed login. `privySessionValidated()` is false.

Identity canon is unchanged. `ActorRef` is not a wallet. Profile ownership stays on `ActorRef`. C-BIND/1 was not edited.

## Procedure when a development app exists

1. Create a Privy application that is not the production application.
2. Allow only the development and preview origins that Carlos names.
3. Set the callback URLs on that application.
4. Put `NEXT_PUBLIC_PRIVY_APP_ID` in an untracked env file on the preprod host.
5. Do not copy a production app id or secret into this repository.
6. Restart the app and sign in as an artist, then as a fan, on the development app.
7. Confirm logout, expiry, wallet change, and network change against that app before calling authentication validated.

Until step 6 is executed, Artist Studio publication in the browser remains not executed. The server publication modules from MOC-PILOT-001 stay in place. They still require a real actor session and a consent hash. This cycle did not add a CLEAVER profile or a consent row.
