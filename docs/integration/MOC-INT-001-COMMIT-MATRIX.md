# MOC-INT-001 commit matrix

| Field | Value |
|-------|-------|
| **Purpose** | Define the atomic commit sequence, the tests each commit must run, and the commands to use later. Nothing here has been executed. |
| **Dependencies** | [Integration plan](./MOC-INT-001-PLAN.md) · [Dependency graph](./MOC-INT-001-DEPENDENCY-GRAPH.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Plan](./MOC-INT-001-PLAN.md) · [Dependency graph](./MOC-INT-001-DEPENDENCY-GRAPH.md) · [Hub](../README.md) |

<!-- doc-id: integration/MOC-INT-001-COMMIT-MATRIX.md -->

Commands below are proposals. Do not run them as part of this plan.

```text
git switch -c integrate/moc-int-001
```

Stage listed files with `git add -- path`. Stage hunks with `git add -p -- path`. Commit with a message file. Do not use `git add .`.

## C01 — Economics kernel

| | |
|--|--|
| Message | `feat(economics): record unverified funding and exact share basis points` |
| Purpose | Keep protocol fee at 1000 basis points, require an existing treasury Actor, and store `fundingStatus` without treating null as verified. |
| Previous | HEAD. |
| Migration | `prisma/migrations/20261012190000_revenue_funding_status/migration.sql` |
| Schema hunk | `EconomicRevenue.fundingStatus` only. |
| Tests | `lib/domain/economics/economics.test.ts`, `persist.test.ts`, `runtime.test.ts`, `traceability.test.ts`, `integrity.test.ts`, `execution/execution.test.ts`, and the Base execution tests touched in this diff. |
| Risk | A partial schema hunk can leave Prisma and SQL disagreeing. |
| Accept | Typecheck passes. Tests pass. Fee remains 1000 basis points. No settlement call is added. |
| Revert | `git revert` the commit. The column is additive. Removing it later is a restore, not a down migration. |

Files: `lib/domain/economics/policy.ts`, `money.ts`, `engine.ts`, `types.ts`, `store.ts`, `prismaStore.ts`, `index.ts`, `fromParticipation.ts`, `shareBps.ts`, `treasury.ts`, `assetIdentity.ts`, `execution/evidence.ts`, `execution/index.ts`, `execution/mockAdapter.ts`, `execution/orchestrator.ts`, `execution/prismaStore.ts`, `execution/store.ts`, `execution/types.ts`, `execution/base/env.ts`, `execution/base/sepoliaFlow.ts`, plus the tests named above.

## C02 — Catalog surface

| | |
|--|--|
| Message | `feat(economics): show catalog quotes as simulated sales` |
| Purpose | The catalog quote shows the kernel percent and does not claim a verified payment or a 90/10 settlement. |
| Previous | C01. |
| Migration | None. |
| Tests | `lib/domain/economics/studio.surface.test.ts`, `beneficiary.visibility.test.ts`. |
| Risk | Copy can still be read as a completed payout. The strings say the sale is simulated. |
| Accept | Catalog purchase still does not become the kernel settlement. The 90/10 catalog gap stays documented, not silently closed. |
| Revert | `git revert` the commit. |

Files: `lib/purchase.ts`, `components/PurchaseModal.tsx`, `components/economics/EconomicLedger.tsx`, `app/artists/[id]/page.tsx`, `app/artists/[id]/ArtistCatalog.tsx`, `app/dashboard/page.tsx`, `app/dashboard/royalties/page.tsx`, `app/dashboard/sales/page.tsx`, `app/api/economics/revenue/route.ts`, `app/api/economics/entitlements/route.ts`, `scripts/hackathon-rc/configure-rc-env.mjs`.

`lib/i18n.ts` hunks: Spanish and English fee subtitle, platform fee, creative pool, declared income, verified payment, funding not recorded, and the Stellar sentence that evidence is not a payment. Leave the `studio.sovereignty` blocks for C07.

## C03 — Soroban outbox

| | |
|--|--|
| Message | `feat(fan-economy): add a durable publication outbox for evidence` |
| Purpose | Retry Soroban evidence publication with a lease and a recovery budget. Confirmation is not a payment. |
| Previous | C01, so the funding migration is already in history. |
| Migrations | `20261012210000_soroban_publication_intent`, then `20261012223000_soroban_publication_recovery_count`. |
| Schema hunk | `SorobanPublicationIntent` and the redemption relation only. |
| Tests | `lib/fan-economy/outbox/outbox.test.ts`, `slice.test.ts`, `materialization/proofExperience.test.ts`. |
| Risk | A worker could be mistaken for settlement. The certified contract is not modified. |
| Accept | Outbox states and the recovery cap match the current local processor. No new chain transaction is sent by the tests. |
| Revert | `git revert` the commit. Dropping the table later requires a restore. |

Files: `lib/fan-economy/outbox/intent.ts`, `processor.ts`, `events/ingest.ts`, `materialization/publish.ts`, `redeemApplication.ts`, `service.ts`, `app/api/fan-economy/route.ts`.

## C04 — Participation consent

| | |
|--|--|
| Message | `feat(participation): snapshot consent and classify a lost race as already bound` |
| Purpose | Store the consent hash on accept. Another Actor who loses the race receives `ALREADY_BOUND`. The same Actor and the same hash stay idempotent. |
| Previous | C01 and C03. |
| Migration | `20261012233000_participation_consent_hash`. |
| Schema hunk | `ParticipationInvite` consent columns only. |
| Tests | `lib/domain/participation/binding.distribution.test.ts`, `lib/domain/sovereignty/postgresConcurrency.test.ts`. `npm test` for those files uses ephemeral PostgreSQL for the concurrency file. |
| Risk | Splitting the two reads without the reclassification brings back `CONSENT_VERSION_MISMATCH` for a torn read. |
| Accept | One winner, one hash, the percent unchanged, and the loser classified as `ALREADY_BOUND`. |
| Revert | `git revert` the commit. Historical null hashes stay null. |

Files: `lib/domain/sovereignty/canonical.ts`, `lib/domain/sovereignty/consent.ts`, `lib/domain/participation/invite.ts`, `app/api/participations/accept/route.ts`.

## C05 — Rights persistence

| | |
|--|--|
| Message | `feat(sovereignty): persist versioned rights claims without legal title` |
| Purpose | Store claims, consent, agreements, and disputes. `legalTitle` stays false. Dispute effect stays `NONE`. |
| Previous | C04. |
| Migration | `20261012240000_rights_persistence`. |
| Schema hunk | Rights models only. |
| Tests | `lib/domain/sovereignty/rightsPersistence.test.ts`, `studioAgreement.postgres.test.ts`. |
| Risk | `ACCEPTED` can be misread as copyright. The schema constraint and the later UI copy say otherwise. |
| Accept | Consent reuse and a roster change after freeze fail. Entitlements are not written. |
| Revert | `git revert` the commit. |

Files: `lib/domain/sovereignty/rights.ts`, `rightsPersistence.ts`, `recovery.ts`. `recovery.ts` is included so the blocked state machine is not left untracked. It does not execute R2.

## C06 — Offline export

| | |
|--|--|
| Message | `feat(sovereignty): verify exports with an external trust anchor` |
| Purpose | `moc-sovereignty-export-v1` omits amounts by default. The key inside the package is not the anchor. |
| Previous | C05. |
| Migration | None. |
| Tests | `sovereignty.test.ts`, `integrity.test.ts`, `trust.test.ts`, `signingTrust.proposal.test.ts`. |
| Risk | A verifier might trust the embedded key. The tests require the external commitment. |
| Accept | Missing anchor yields `TRUST_ANCHOR_REQUIRED`. No production key is generated. |
| Revert | `git revert` the commit. |

Files: `export.ts`, `verify.ts`, `keys.ts`, `trust.ts`, `scripts/sovereignty/verify-export.ts`.

## C07 — Artist Studio

| | |
|--|--|
| Message | `feat(studio): add declaration, consent, and export to Artist Studio` |
| Purpose | The session Actor is the only authority. Operators cannot act on behalf of the artist. |
| Previous | C06. |
| Migration | None. |
| Tests | `studio.ui.test.ts`, `studio.auth.test.ts`, `studio.journey.postgres.test.ts`, `studio.threat.postgres.test.ts`, `lib/pilot/pilot.e2e.test.ts`. Journey and threat tests need ephemeral PostgreSQL. |
| Risk | The route is reachable locally. There is no feature flag yet. |
| Accept | Foreign actor, foreign origin, expired cookie, and tampered cookie fail. Rate limit stays process-local. |
| Revert | `git revert` the commit. |

Files: `studio.ts`, `studioView.ts`, `rateLimit.ts`, `p3Postgres.ts`, `app/api/studio/sovereignty/route.ts`, `app/dashboard/sovereignty/page.tsx`, `components/studio/StudioSidebar.tsx`.

`lib/i18n.ts` hunks: `studio.nav.sovereignty` and `studio.sovereignty` in both locales.

## C08 — Session authority regression

| | |
|--|--|
| Message | `test(identity): reject studio consent after the binding is revoked` |
| Purpose | Keep the H1 proof that a still-valid cookie cannot consent once the binding is not vigente. |
| Previous | C07. |
| Migration | None. No change to C-BIND/1 or `actorSession.ts`. |
| Tests | `lib/auth/sessionAuthority.postgres.test.ts` on ephemeral PostgreSQL. |
| Risk | None beyond test runtime. The production check already exists on HEAD. |
| Accept | Revoked, missing, conflicting, mismatched, expired, and tampered cases write no `RightsConsent`. |
| Revert | `git revert` the commit. |

## C09 — Governance docs

| | |
|--|--|
| Message | `docs(governance): record the accepted MASP decisions and the identity audit` |
| Purpose | Keep the ADR text, the CTO record, and the H1 report with the code they describe. |
| Previous | C08. |
| Migration | None. |
| Tests | `npm run docs:validate`. |
| Risk | Docs can be read as a deploy authorization. Each record says it is not. |
| Accept | Validator passes. No ADR is marked accepted beyond MOC-GOV-MASP-001. |
| Revert | `git revert` the commit. |

Files: the seven MASP ADRs, `docs/governance/**`, `docs/MOC-MASP-P2` through `P6`, `docs/MOC-IDENTITY-H1-SESSION-AUTHORITY.md`, `docs/C-BIND.md`, `docs/MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md`, `docs/backend-architecture/adr/README.md`, and the MASP catalog hunks of `docs/README.md`. Leave the integration catalog hunks for C10.

## C10 — This plan

| | |
|--|--|
| Message | `docs(integration): add the incremental consolidation plan` |
| Purpose | Preserve the sequence before or after the code commits. It does not change behavior. |
| Previous | None for runtime. History is cleaner if it is last. |
| Migration | None. |
| Tests | `npm run docs:validate`. |
| Risk | None. |
| Accept | The three integration documents and their hub rows are the whole commit. |
| Revert | `git revert` the commit. |

Files: `docs/integration/MOC-INT-001-PLAN.md`, `MOC-INT-001-COMMIT-MATRIX.md`, `MOC-INT-001-DEPENDENCY-GRAPH.md`, and the integration rows in `docs/README.md`.

## Cumulative validation

| After | Docs | tsc | Unit tests | Ephemeral Postgres | Local E2E | C-BIND | Economics | Concurrency | Export | Outbox |
|-------|------|-----|------------|--------------------|-----------|--------|-----------|-------------|--------|--------|
| C01 | — | yes | economics files | — | Base tests in C01 | untouched | yes | — | — | — |
| C02 | — | yes | surface and beneficiary | — | — | untouched | catalog still simulated | — | — | — |
| C03 | — | yes | outbox and slice | outbox tests if they open Postgres | — | untouched | fees unchanged | — | — | yes |
| C04 | — | yes | binding distribution | concurrency file | — | untouched | percent unchanged | yes | — | — |
| C05 | — | yes | rights persistence | agreement file | — | untouched | no entitlement write | — | — | — |
| C06 | — | yes | sovereignty and signing | — | — | untouched | — | — | yes | — |
| C07 | — | yes | studio UI and pilot | journey and threat | — | untouched | — | — | with journey | — |
| C08 | — | yes | session authority | that file | — | engine tests still pass | — | — | — | — |
| C09 | yes | yes | full `npm test` | included in `npm test` | `npm run test:e2e` | `lib/c-bind/engine.test.ts` | full economics files | concurrency file | signing file | outbox file |
| C10 | yes | — | — | — | — | — | — | — | — | — |

Ephemeral PostgreSQL is local Docker, not a shared database. Do not point `DATABASE_URL` at a shared server. Privy visual login, Sepolia, and Soroban RPC are out of this matrix.

## Not in the sequence

`.agents/**`, `skills-lock.json`, `docs/MOC-FINAL-END-TO-END-WEB3-TRUST-NATIVE-ARCHITECTURE-VALIDATION.md`, and `prisma/dev.db`.
