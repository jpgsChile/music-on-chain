# MOC-PILOT-001 — Matriz E2E

| Field | Value |
|-------|-------|
| **Purpose** | Trace the CLEAVER pilot journey and classify gaps. P0 blocks the first real testnet purchase. P1 blocks five bands. P2 waits. |
| **Dependencies** | [Audit](./MOC-PILOT-001-CURRENT-STATE-AUDIT.md) · [Purchase flow](./MOC-PILOT-001-PURCHASE-FLOW.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [CTO decisions](./MOC-PILOT-001-CTO-DECISIONS.md) · [Runbook](./MOC-PILOT-001-RELEASE-RUNBOOK.md) |

<!-- doc-id: pilot/MOC-PILOT-001-E2E-GAP-MATRIX.md -->

| Step | UI | API | Domain | Persistence | Chain | Evidence | End state | Gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Artist login | Studio auth | Privy verify | ActorRef | Session cookie | — | — | Session | P1 browser pass |
| ArtistProfile | Studio settings | `/api/artist/profile` | Actor, not wallet | Prisma | — | — | Profile | P1 |
| Receiving wallet | Profile / env | Server quote | Order rejects a missing wallet | Snapshot | — | — | Payable quote | P0 for Sepolia until a real wallet is bound |
| Release and track | Wizard | `/api/releases` | Work / release | Prisma | — | — | Draft or published | P1 |
| Consent | Studio | `/api/participations` | Consent required | Participation rows | — | — | Granted or blocked | P1 |
| Publication | Studio | Existing routes | Rights not invented here | DB | — | — | Public catalog row | P1 |
| Catalog | Marketplace | Server render | `data/artists.ts` | Files | — | — | Preview only | P2 copy |
| Purchase order | Public checkout closed. Local harness at `/pilot/local` | `POST /api/pilot/local-purchase` on localhost only | `buildPilotOrder` | In-memory in the request | 31337 only | Snapshot hash | OPEN then executed locally | P0 to persist on Sepolia |
| EIP-712 | — | Server builds typed data | `authorization.ts` | — | Local signer is ephemeral | Digest | Signed only in tests | P0 CTO signer |
| USDC allowance | — | — | Local mint and approve | — | Mock USDC on 31337 | — | Allowance | P0 real USDC allowance |
| Atomic execution | Button disabled | — | `MOCAtomicPurchase` unchanged | — | Local Ganache verified | Receipt | EXECUTION_VALIDATED locally | P0 deploy on 84532 |
| Finality | Notice says testnet is unavailable | — | Simulated two-source ancestry | — | Not Base | Labeled simulation | FINALITY_CONFIRMED only as simulation | P0 real RPC pair |
| Reconciliation | — | — | Preview, no second payout | — | Balances matched 90/10 and 500 bps | Preview MATCHED | ECONOMIC_MATCHED | P1 operator view |
| Accounting | — | — | Eligible, not recognized | No ledger write | — | — | ACCOUNTING_ELIGIBLE | P2 until a later gate |
| Content grant | Preview player. Local harness sets a short audio URL after the local purchase | `/api/content/audio` with Range | Grant after three planes | Not a public URL | — | Capability HMAC | Granted only for that actor | P0 a real secret and a Sepolia grant |
| Fan library | Local list plus notice | — | `libraryEntry` | localStorage is not a grant | — | — | Hidden unless granted | P1 replace localStorage |
| Admin report | Sales notice | — | `buildSalesReport` | — | — | Anomaly list | No duplicate payment in the fixture | P1 live rows |

## P0 still open for a real Base Sepolia purchase

Signer custody, purchase contract address, bytecode check of the Circle test token, two independent RPCs, and a persisted order that the public checkout can execute. Those are CTO gates. They are not implemented here.

## P0 closed locally

Native transfer is not presented as a confirmed USDC purchase. Masters are not served from `public/`. A local atomic purchase can be verified without a second settlement.
