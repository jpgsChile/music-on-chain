# MOC-PILOT-002A test evidence

| Field | Value |
|-------|-------|
| **Purpose** | Record which checks ran in this worktree and which Base Sepolia actions were not performed. |
| **Dependencies** | [Readiness](./MOC-PILOT-002A-READINESS-REPORT.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [001 evidence](./MOC-PILOT-001-TEST-EVIDENCE.md) · [Runbook](./MOC-PILOT-002A-PREPRODUCTION-RUNBOOK.md) |

<!-- doc-id: pilot/MOC-PILOT-002A-TEST-EVIDENCE.md -->

The matrix in `sepolia.checkout.test.ts` is a local domain walk. It is not a Base Sepolia transaction. Scenarios covered there: consent missing, wallet missing, treasury missing, bad participations, browser price, token, and chain, mainnet refusal, bad signature, expiry, replay, allowance or balance failure, contract revert, ambiguous receipt, same-operator finality, pending finality, reorg, snapshot mismatch, second settlement, premature grant, other fan, expired capability, revoked session, payer change, disabled checkout, five in-memory orders, one buyer with five releases, declarative flags, and postgres failure withheld.

`sepolia.postgres.test.ts` used ephemeral PostgreSQL 16 in Docker, database `moc_p4` on 127.0.0.1. It rolled `PilotCheckoutOrder` back with `down.sql`, rejected `fundingVerified = true`, stored one idempotent order, and serialized two updates. `EconomicRevenue` stayed at 0. Shared Supabase was not contacted.

USDC reads against `https://sepolia.base.org` were `eth_call` and storage reads only. The reverting `transferFrom` call did not change state.

Not executed, and not counted as passed: Base Sepolia deployment, a signed purchase, `sepolia.live`, `sepolia.fork`, a real Privy login, and an artist publication in the browser.

Command results in this worktree on 2026-10-29:

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0 |
| `npx eslint` on the files added in this cycle | exit 0 |
| `npx eslint . --ext .ts,.tsx` | 14 errors and 2 warnings, all in files this cycle did not change |
| `npm run lint` (`next lint`) | On 002A this exited 1 because Next.js 16.1.6 treats `lint` as a directory. 002B-PRE points the script at ESLint. |
| `npx vitest run` on the two new Sepolia files | 12 passed |
| `npm test` | 78 files, 477 tests, exit 0 |
| `forge test --offline` | 77 passed |
| Ephemeral PostgreSQL 16 | included in `sepolia.postgres.test.ts` |
| `node scripts/docs-validate.mjs` | 183 docs, 0 warnings |
| Browser `http://127.0.0.1:3461/` | Spanish screen: session unavailable, no artist or fan session |
| `POST` and `GET /api/checkout/base-sepolia` | 403, `checkoutStatus: BLOCKED`, `transactionHash: null` |

`sepolia.live` and `sepolia.fork` stay excluded by `npm test`. They were not run. A skipped file is not a pass. No Base Sepolia transaction was sent.
