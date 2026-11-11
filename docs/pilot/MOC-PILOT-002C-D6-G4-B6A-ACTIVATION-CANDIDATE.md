# MOC-PILOT-002C — D6-G4-B6A activation candidate

| Field | Value |
|-------|-------|
| **Purpose** | Record the controlled HTTP publish contract and the still-disabled DEV activation candidate. |
| **Dependencies** | [G4-B6 readiness](./MOC-PILOT-002C-D6-G4-B6-READINESS-EVIDENCE.md) · [G4-B5](./MOC-PILOT-002C-D6-G4-B5-EVIDENCE.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_B6A_ACTIVATION_READY`** |
| **Owner** | Architecture / Application Security |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B6A-ACTIVATION-CANDIDATE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_B6A_ACTIVATION_READY`**

HTTP publish remains **inactive**. **G4 PASS is not declared.**

**STOP:** do not flip the activation constant, do not start B7, do not commit, push, merge, or deploy.

Baseline: `feature/moc-pilot-002a` @ `71b49d5` + local worktree.

## 1. Pre-flight

| Check | Result |
| --- | --- |
| Branch / HEAD | `feature/moc-pilot-002a` / `71b49d5` |
| Prior pack | 97 passed (G1–B5) |
| PostgreSQL DEV | `127.0.0.1:5434` / `moc_pilot_identity` |
| Migration B5 | Applied |
| Residual synthetic rows | releases 0, consents 0, `b6` actors 0 |
| B6 docs | Plan and brief reconciled to READINESS_PASS; HTTP still inactive |

## 2. Activation mechanism

`isHttpPublishEndpointEnabled()` in `lib/domain/release/publishActivation.ts`:

1. `NODE_ENV=production` → false, before any other signal.
2. Isolated tests may opt in only with `setHttpPublishEndpointEnabledForTests` (`NODE_ENV=test`).
3. A future DEV enablement requires **both** `HTTP_PUBLISH_DEV_ACTIVATION === true` (server constant, currently **false**) and `MOC_HTTP_PUBLISH_DEV=1`, and only when `NODE_ENV=development`.
4. Client body, query, headers, and `NEXT_PUBLIC_*` are ignored. Bypass attempts are audited.
5. Rollback is reverting the constant and unsetting the env. No migration.

The constant was **not** flipped in this gate.

## 3. HTTP contract

`POST /api/releases/:id/publish` requires an authenticated profile admin. When the test harness enables the endpoint, `publishRelease` revalidates DRAFT, READY MASTER and PREVIEW, VERIFIED consent, exact 10_000 bps, and profile ownership inside the transaction. Responses do not include storage keys. The path does not mint and does not open checkout, deposits, or Fan grants.

## 4. Harness results

`lib/domain/release/publishHttp.activation.postgres.test.ts` (PGlite, not live DEV): **5 passed**.

| Case | Result |
| --- | --- |
| Valid DRAFT → PUBLISHED | 200, `publishedAt` set, `tokenId` null |
| Missing MASTER / PREVIEW / consent / revoked consent / bad splits | 422 |
| Foreign actor | 404 |
| Replay | idempotent |
| Concurrent calls | at most one non-idempotent transition; row PUBLISHED |
| Client activation flags | 403 `PUBLISH_HTTP_INACTIVE` |
| MASTER | no `storageKey` in JSON |
| Checkout / deposits | blocked |
| After each case | `isHttpPublishEndpointEnabled() === false` |
| Env or `NEXT_PUBLIC_*` without the server constant | false in development and production |

## 5. Validation

| Pack | Result |
| --- | --- |
| G1–B6A isolated regression | **102 passed** (25 files) |
| `npx tsc --noEmit` | exit 0 |
| `npx prisma validate` | schema valid |
| `npm run docs:validate` | **221** docs OK |
| `git diff --check` | clean |
| Browser | not executed |
| Live DEV HTTP | not enabled |

## 6. Residual risks

1. Enabling HTTP still requires an explicit later edit of the server constant plus the non-public env, and a separate authorization.
2. Concurrent proof in this gate is the isolated harness. Live PostgreSQL concurrency remains the B6 readiness test.
3. No browser session was exercised.

## 7. Worktree

No commit / push / merge / deploy.
