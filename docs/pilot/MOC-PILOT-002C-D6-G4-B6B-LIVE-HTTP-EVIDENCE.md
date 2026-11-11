# MOC-PILOT-002C — D6-G4-B6B live DEV HTTP publish

| Field | Value |
|-------|-------|
| **Purpose** | Record the temporary, authorized DEV HTTP publish window, the real PostgreSQL transition, and the mandatory restoration to fail-closed. |
| **Dependencies** | [G4-B6A](./MOC-PILOT-002C-D6-G4-B6A-ACTIVATION-CANDIDATE.md) · [G4-B6](./MOC-PILOT-002C-D6-G4-B6-READINESS-EVIDENCE.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_B6B_LIVE_HTTP_PASS`** |
| **Owner** | Architecture / Application Security |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B6B-LIVE-HTTP-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_B6B_LIVE_HTTP_PASS`**

HTTP publish is **inactive again**. **G4 PASS is not declared.**

**STOP:** no B7, G5, G6, commit, push, merge, or deploy.

## 1. Authorization

CTO, 2026-11-05, conversation: temporary controlled activation of HTTP publish **only on DEV**, synthetic data, real PostgreSQL validation, then close. Not a production authorization and not a permanent enablement.

## 2. Pre-flight

| Check | Result |
| --- | --- |
| Branch / HEAD | `feature/moc-pilot-002a` / `71b49d5` |
| Baseline | 102/102 (G1–B6A) |
| PostgreSQL | `127.0.0.1:5434` → container port 5432, database `moc_pilot_identity` |
| Migration B5 | Applied |
| Residual synthetic rows before the run | 0 releases, 0 consents, 0 `b6` actors |
| R2 | Bucket `moc-media-dev` (DEV). Secrets not recorded. |
| Production connection | Not used |

## 3. Activation window

Before: `HTTP_PUBLISH_DEV_ACTIVATION = false`.

During the window only:

- constant set to `true`
- server process `NODE_ENV=development`
- server process `MOC_HTTP_PUBLISH_DEV=1`
- Next.js DEV on `127.0.0.1:3000` (the previous unlocked `next dev` was stopped so this process could take the lock, then replaced)

`NODE_ENV=production` with the constant still `true` returned `enabled: false`.

The test helper `setHttpPublishEndpointEnabledForTests` was not used. Client body, query, and headers were not the activation path.

## 4. Synthetic fixtures

| Kind | Identifier |
| --- | --- |
| Owner actor | `moc:actor:g4b6b-owner` |
| Stranger actor | `moc:actor:g4b6b-stranger` |
| Profiles | `profile-g4b6b-owner`, `profile-g4b6b-stranger` |
| Releases | titles `G4-B6B Replay`, `G4-B6B Race` |
| Media | `g4b6b-master-replay`, `g4b6b-preview-replay`, `g4b6b-master-race`, `g4b6b-preview-race` |
| Idempotency | `g4b6b-pub-replay`, `g4b6b-pub-race` |

Session: real `issueActorSession` row plus `IdentityBinding` VIGENTE. The HTTP route resolved that bearer through `requireActorSession` / `requireProfileAdmin`. No route mock.

Media:  private synthetic bytes in `moc-media-dev` under `profiles/profile-g4b6b-owner/`. A read grant was a short-lived signed URL, not a public object URL. The signed URL is not copied here.

## 5. HTTP and PostgreSQL

| Step | Result |
| --- | --- |
| First `POST …/publish` | **200**, `idempotent: false`, status `PUBLISHED`, `publishedAt` set, `tokenId` null |
| Persisted row | `PUBLISHED`, `publishedAt` not null, `tokenId` null |
| Replay same key | **200**, `idempotent: true`, still one release row |
| Stranger profile | **404** |
| Two concurrent posts on the race fixture | at most one non-idempotent success; one `PUBLISHED` row |
| Response body | no `storageKey`, no R2 host, no presigned query |
| Checkout orders / economic revenue counts | unchanged |
| Deposits / Sepolia checkout | remain blocked |

## 6. Restoration

Constant restored to `false`. The activated process was stopped. A new Next DEV process listens on `127.0.0.1:3000` **without** `MOC_HTTP_PUBLISH_DEV`.

A fresh synthetic DRAFT (`G4-B6B Inactive`) against that process returned **403 `PUBLISH_HTTP_INACTIVE`** and stayed `DRAFT` with `publishedAt` null. That fixture was deleted in the same test.

## 7. Cleanup

After both runs: actors 0, releases 0, consents 0, media rows 0. The four R2 keys return `NotFound`. No historical release was present to modify. No `migrate reset`.

## 8. Regression

| Pack | Result |
| --- | --- |
| Live HTTP (PostgreSQL DEV + R2 DEV) | **1 passed** |
| Restored 403 | **1 passed**, live suite skipped |
| G1–B6A harness | **102 passed** (25 files) |
| `tsc --noEmit` | exit 0 |
| `prisma validate` | valid |
| `docs:validate` | 222 docs, 0 warnings |
| `git diff --check` | clean |
| Browser | not used |

## 9. Residual risks

1. The DEV server on port 3000 was restarted without the publish flag. It is not the original process from 16:08.
2. HTTP publish can be opened again only by editing the server constant and setting the non-public env together, and never in production by that pair alone.
3. G4 PASS is still not declared.

## 10. Worktree

No commit / push / merge / deploy.
