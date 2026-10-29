# MOC-PILOT-001 — Auditoría del estado actual

| Field | Value |
|-------|-------|
| **Purpose** | Inventory of Artist Studio and purchase capabilities at local `main` `a2e654cdc3157963d8bee02c1ea30fb720b6da3f`, after the local pilot corrections in this working tree. |
| **Dependencies** | [Pilot index](./README.md) · [PAY-002D risks](../payments/MOC-PAY-002D-REMAINING-RISKS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Gap matrix](./MOC-PILOT-001-E2E-GAP-MATRIX.md) · [First band pilot](../MOC-FIRST-REAL-BAND-PILOT.md) |

<!-- doc-id: pilot/MOC-PILOT-001-CURRENT-STATE-AUDIT.md -->

Baseline checked: local `main` and `feature/moc-pay-002d1` were both `a2e654c`. `origin/main` was `5212c35` (local main is 24 commits ahead). `MOC-CHECKPOINT-01` remains at `/home/pablo/.local/share/moc-checkpoints/MOC-CHECKPOINT-01` and was not read or modified. `prisma/dev.db` was not used.

A capability is WORKING only when a real path was exercised. Types, mocks, and unit tests alone stay below WORKING.

| Area | Class | Evidence |
| --- | --- | --- |
| Privy session and ActorRef binding | PARTIAL | Existing C-BIND/1 routes and tests. This cycle did not log in a browser. |
| ArtistProfile persistence | PARTIAL | `app/api/artist/profile` exists. Ownership must follow ActorRef. The public page no longer special-cases CLEAVER. |
| Release and track upload | PARTIAL | Studio wizard exists. Masters are no longer public URLs. Publish was not re-run in a browser. |
| Participation and consent | PARTIAL | Existing invite/accept routes. The pilot order refuses missing consent. |
| Public catalog | PARTIAL | `data/artists.ts` renders CLEAVER and SOU from data. Five synthetic bands live in the test fixture, not as fake public profiles. |
| USDC checkout | BROKEN before this tree; now fail-closed | `PurchaseModal` called `payWithNative` / `parseEther`. It no longer sends a transaction. |
| MOCAtomicPurchase | WORKING locally | Foundry contract unchanged. Ganache chain 31337 executed a 90/10 and a 500 bps purchase in Vitest. |
| EIP-712 signer | MISSING for Base Sepolia | Ephemeral test keys only. Config activation is locked. |
| Evidence verifier PAY-002D | WORKING offline | Still rejects chain id 31337. It is not a Sepolia funding proof. |
| Finality | PARTIAL | Policy and mock RPC exist. This cycle adds a labeled local simulation. No operational RPC. |
| Reconciliation | WORKING as preview | `buildReconciliationPreview` matched the local purchase. `fundingVerified` stays false. |
| Accounting recognition | MISSING by policy | Eligible can be computed. Recognized stays closed. |
| Content access | PARTIAL | Masters moved out of `public/`. Grants are pure and tested. The HTTP stream stays closed without `MOC_CONTENT_URL_SECRET`. |
| Fan library | PARTIAL | Domain library entry follows the grant. The browser list is still local and is labeled as not a real purchase. |
| Admin sales | PARTIAL | A pure report groups band, release, and status. The studio page shows the testnet notice. It does not list chain sales yet. |
| PostgreSQL migrations | UNVERIFIED in this run | Existing ephemeral tests remain in the repo. This cycle did not apply them again. |
| Base Sepolia purchase | MISSING | No deploy, no broadcast, no bytecode read. |
