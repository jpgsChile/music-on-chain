# MOC-PILOT-001 — Evidencia de pruebas

| Field | Value |
|-------|-------|
| **Purpose** | Record what ran in this working tree and what did not. |
| **Dependencies** | [Purchase flow](./MOC-PILOT-001-PURCHASE-FLOW.md) · [PAY-002D test evidence](../payments/MOC-PAY-002D-INTEGRATION-TEST-EVIDENCE.md) |
| **Status** | Draft |
| **Owner** | QA |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Runbook](./MOC-PILOT-001-RELEASE-RUNBOOK.md) · [Content access](./MOC-PILOT-001-CONTENT-ACCESS-SECURITY.md) |

<!-- doc-id: pilot/MOC-PILOT-001-TEST-EVIDENCE.md -->

## LOCAL E2E VERIFIED

Command, from the pilot worktree, after the replay assertion expected a reverted receipt:

`npx vitest run lib/domain/payments/pilot/pilot.adversarial.test.ts`

Result: 24 passed, 0 failed. Duration about 22 seconds. Chain id 31337. Mock USDC. Ephemeral signer from `generatePrivateKey()` inside the process.

Covered there: 90/10 balances, historical 500 bps balances, expiry, wrong signer, mainnet rejection, browser token and price and recipients, missing treasury and wallet, incomplete shares, missing consent, idempotent retry, reverted and missing events, simulated finality disagreement, native and direct ERC-20 and simulation classification, content actor and expiry and tamper, profile mismatch, invitation reuse, postgres-hold plane, on-chain replay revert, wallet disconnect, public tree contains only `*-preview.wav`, and the PAY-002D verifier rejects chain 31337.

## BASE SEPOLIA E2E NOT YET VERIFIED

No transaction was broadcast. No contract was deployed to 84532. No RPC endpoint was called. Bytecode of the Circle candidate was not read.

## MOC-PILOT-001A and 001B

`pilot.postgres.test.ts` applies the migration SQL on Docker Postgres 16, database `moc_p4` at `127.0.0.1`. It rolls back a failed re-apply and a row, and rejects a duplicate evidence key. It does not write `EconomicRevenue`.

`pilot.http.test.ts` calls the audio route, the local purchase route, and the test library. A registered publication with an accepted invite hash buys at 90/10. An unknown `pub-` id is refused. Chain 84532 and browser prices are refused.

`pilot.publication.test.ts` persists a release and refuses a payable quote while the invite hash is absent.

The 11 timeouts from the first full run were saturation. Those suites use a 20 second budget and open PGlite. At the default worker count, `openIsolatedPrisma` did not finish. The same files passed alone. `maxWorkers` is now 2. Suite timeouts were not raised.

After that cap, `npm test` exited 0: 76 files, 465 tests. Foundry 1.8.5 offline: 77 passed. `tsc --noEmit` and ESLint on the pilot files exited 0. `docs-validate`: 172 docs, 0 warnings. `npm ci` installed dependencies in this worktree after the symlink to the main repository was removed.

`sepolia.live`, `sepolia.fork`, and the settlement local-EVM files excluded by `npm test` were not run.

Browser, without `.env.local`: `/` stops because Privy is not configured. That is not an artist session and it is not publication. `/pilot/local` completed a local purchase, showed one test-library row, and a `Range` read returned 206 and `RIFF`. Base Sepolia was not called.
