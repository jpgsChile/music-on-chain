# MOC-PILOT-002C — D6-G2 evidence (R2 Private Upload)

| Field | Value |
|-------|-------|
| **Purpose** | Evidence for D6-G2 private media upload and live R2 DEV verification: MediaAsset, R2 adapter, APIs, integrity, CORS, browser harness. |
| **Dependencies** | [G1 evidence](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) · [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md) · [R2 DEV setup](./MOC-PILOT-002C-D6-G2-R2-DEV-SETUP.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G2_PASS`** |
| **Owner** | Architecture / Backend / Application Security |
| **Last Updated** | 2026-11-04 |
| **Related Documents** | [Threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [FinOps](./MOC-PILOT-002C-R2-FINOPS.md) · [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G2-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G2_PASS`**

Emitted 2026-11-04 after live R2 object upload, SHA-256 verify, AuthZ isolation, private ACL, CORS preflight, and Chromium harness upload via `/pilot/media-upload`.

G3–G6 remain **PENDING**. No commit / push / deploy in this cycle.

Baseline: `feature/moc-pilot-002a` @ `71b49d547809169c938ac7b70a6e754c707fcbc0` + local G1/G2/UX-001 worktree.

| Criterion | Status |
| --- | --- |
| Automated G1/G2 unit tests | **Pass** (23 incl. harness guard; live gated separately) |
| Live R2 suite | **Pass** (7/7) |
| Typecheck / docs:validate | **Pass** |
| Local Postgres MediaAsset migration | **Applied** on `127.0.0.1:5434` |
| SHA-256 from R2 GetObject | **Pass** |
| Cross-profile isolation | **Pass** |
| Bucket private (anonymous GET) | **Pass** (status 400) |
| CORS preflight `http://localhost:3000` | **Pass** (OPTIONS 204, ACAO set) |
| Browser harness upload | **Pass** (Chromium → READY) |

## 1. Pre-flight (CORS final — 2026-11-04)

| Check | Result |
| --- | --- |
| Path | `/home/pablo/Pablo/MoC/moc-pilot-002a` |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d547809169c938ac7b70a6e754c707fcbc0` |
| Prior local work | Preserved |

## 2. Environment (no secrets)

| Item | Observation |
| --- | --- |
| `DATABASE_URL` | Localhost `127.0.0.1:5434` |
| R2_* vars | Present in `.env.local` (gitignored) — values not logged |
| `R2_BUCKET` | `moc-media-dev` |
| Endpoint host | `*.r2.cloudflarestorage.com` (matches live HeadBucket) |
| Admin R2 / CF API tokens | **Absent** — CORS inspected via OPTIONS only (object token cannot GetBucketCors) |
| Production / Vercel | **Not modified** |

Note: `R2_ACCOUNT_ID` length/shape does not prefix the endpoint host segment; endpoint+bucket still resolve correctly for HeadBucket/PUT. Hygiene follow-up only.

## 3. CORS diagnosis

### Effective policy (observed via OPTIONS — no admin credential used)

| Probe | Status | ACAO | ACAM | ACAH |
| --- | ---: | --- | --- | --- |
| OPTIONS + Origin `http://localhost:3000` + ACRH `content-type,content-length` | **204** | `http://localhost:3000` | `PUT, GET, HEAD` | `content-type, content-length` |
| OPTIONS + ACRH `content-type` only | **204** | `http://localhost:3000` | `PUT, GET, HEAD` | `content-type` |
| OPTIONS + Origin `http://evil.example` | **403** | null | — | — |
| OPTIONS without ACRH | **403** | null | — | — (expected; browsers always send ACRH) |

### Presigned PUT (adapter)

- Transport: `presigned_put` to path-style `/{bucket}/{key}` on the DEV endpoint host.
- Client headers required by grant: `Content-Type`, `Content-Length`.
- Observed `X-Amz-SignedHeaders`: `content-length;host` (Content-Type sent by browser; Length auto-set by UA).
- **Never logged** full signed URL / signature.

### Browser headers (harness / `uploadDurableMedia`)

1. Intent/complete: `Content-Type: application/json` + session cookie to **app origin** (same-origin; not R2 CORS).
2. R2 PUT: `Content-Type` from grant (+ browser `Content-Length` for body). Triggers preflight with ACRH covering those names.

Root cause of prior failure: bucket CORS missing/not effective (OPTIONS 403, ACAO null). After admin CORS on `moc-media-dev`, preflight succeeds. App S3 token remains object-scoped (Get/PutBucketCors AccessDenied — least privilege preserved).

## 4. Browser harness proof

| Step | Result |
| --- | --- |
| `MOC_MEDIA_UPLOAD_HARNESS=1` + `http://localhost:3000/pilot/media-upload` | Served 200 |
| Synthetic 1×1 PNG COVER | Uploaded |
| MediaAsset | **READY** (`ma_e28bf6aa…`) |
| `verifiedSha256` vs file | **Match** |
| ArtistProfile isolation | Profile owned by harness Actor |
| Anonymous GET of object | **Denied** |
| R2 PUT response ACAO | `http://localhost:3000` |
| Post-proof DB cleanup | Soft-DELETED only (no storage delete) |

Script used for Chromium automation: `scripts/pilot/browser-cors-upload.mjs` (ephemeral Playwright; not a product dependency). Session seed: `scripts/pilot/seed-cors-harness-session.mjs` → `.env.local.harness-session` (gitignored).

## 5. Node live metrics (sample)

| Kind | sizeBytes | putMs | completeMs | ready | publicDenied |
| --- | ---: | ---: | ---: | --- | --- |
| COVER | 27 | 1003 | 1243 | true | true |
| PREVIEW | 31 | 866 | 944 | true | true |
| MASTER | 262144 | 846 | 899 | true | true |

## 6. Security matrix

| Scenario | Result |
| --- | --- |
| READY after SHA match | Pass |
| Wrong hash → FAILED | Pass |
| Cross-profile complete | Denied |
| Unauthenticated intent | 401 |
| Complete idempotent | Pass |
| Anonymous public read | Denied |
| Wrong Origin preflight | 403 |
| Missing R2 config fail-closed | Pass (unit) |
| Expired signed URL | Not re-run this cycle |
| Revoked session mid-flight | Not re-run this cycle |

## 7. Validations (2026-11-04 CORS final)

| Command | Result |
| --- | --- |
| `MOC_R2_LIVE_TEST=1` live R2 suite | **7 pass** |
| G1/G2 unit + harness guard | **23 pass** (6 live skipped without flag) |
| `npm run typecheck` | Pass |
| `npm run docs:validate` | Pass (211 docs) |

## 8. Residual risks

- Sync SHA of large masters may stress serverless memory/time.
- Orphan sweeper not scheduled.
- Studio wizard not yet wired to `uploadDurableMedia` (harness only).
- Align `R2_ACCOUNT_ID` with endpoint host segment for operator clarity.

## 9. Intact product gates

D4 Fan out of scope · D5 checkout/deposits blocked · C-BIND untouched · **no G3** playback · no publish · no production.

## 10. G3 readiness (not authorized)

G2 PASS unblocks evaluation of D6-G3 (`createReadGrant` / PREVIEW capability). Requires separate CTO authorization. Keep masters grant-gated; no permanent public URLs.

## STOP

**D6-G2 closed.** Do not start G3 until explicitly authorized.
