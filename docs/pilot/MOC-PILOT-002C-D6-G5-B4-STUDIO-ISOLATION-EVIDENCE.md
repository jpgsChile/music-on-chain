# MOC-PILOT-002C — D6-G5-B4 Studio Isolation Evidence (G5-13)

| Field | Value |
|-------|-------|
| **Purpose** | Evidence for authorized G5-B4: Gate 0 P0 security verification + G5-13 dual-artist Studio catalog isolation via synthetic harness. |
| **Dependencies** | [B4A1 adapter](./MOC-PILOT-002C-D6-G5-B4A1-SECURE-ADAPTER-EVIDENCE.md) · [G5-A](./MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md) · [G5-A1](./MOC-PILOT-002C-D6-G5-A1-AUTHZ-EVIDENCE.md) · [B1+B3](./MOC-PILOT-002C-D6-G5-B1-B3-EVIDENCE.md) · [Test matrix](./MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G5_B4_G5_13_TECHNICAL_PASS`** |
| **Owner** | Architecture / Application Security / QA |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [B4A1](./MOC-PILOT-002C-D6-G5-B4A1-SECURE-ADAPTER-EVIDENCE.md) · [B2](./MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md) · [B3A](./MOC-PILOT-002C-D6-G5-B3A-CLIENT-AUTHORITY-EVIDENCE.md) · [Hub](../README.md) · [Pilot hub](./README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G5-B4-STUDIO-ISOLATION-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G5_B4_G5_13_TECHNICAL_PASS`**

Gate 0 P0 + G5-13-01…13 **PASS** on local DEV. Technical PASS only — **not** CTO acceptance.

Does **not** emit `MOC_PILOT_002C_D6_G5_B_MULTIARTIST_PASS`.  
Does **not** authorize G5-10, G5-B5, G5-C/D/G6, or HTTP publish.

Preserved: G4 ACCEPTED_DEV · G5-A · G5-A1 · B1+B3 PARTIAL · B3A/B2/B4A1 CTO accepted · G5-14 PASS · G5-09 observation unresolved · G5-20 `DEFERRED_BY_CTO`.

---

## 1. CTO authorization

| Item | Value |
| --- | --- |
| Authorization | **`MOC_PILOT_002C_D6_G5_B4_IMPLEMENTATION_AUTHORIZED`** |
| Prior adapter | **`MOC_PILOT_002C_D6_G5_B4A1_TECHNICAL_ACCEPTED_BY_CTO`** |
| Scope | Minimal harness + P0 verification + G5-13 + cleanup + evidence |
| Entrypoint | `/pilot/studio-harness` (not Privy `/dashboard/music`) |

---

## 2. Branch, HEAD, worktree

| Item | Value |
| --- | --- |
| Branch | `feature/moc-pilot-002a` |
| HEAD | `71b49d547809169c938ac7b70a6e754c707fcbc0` |
| Historical expected | `71b49d5` — **match** |
| Worktree | Pre-existing dirty tree preserved; B4 changes additive |
| Run id | `g5b4-1794342801565-b2ea7e` |
| Machine evidence | `/tmp/moc-g5a-runs/g5b4-1794342801565-b2ea7e/evidence.json` (no raw tokens) |

---

## 3. Changed-file inventory

| Path | Role |
| --- | --- |
| `scripts/pilot/g5b4-run.mjs` | Gate 0 + G5-13 orchestration |
| `scripts/pilot/g5a-lib.mjs` | CDP DOM helpers (`snapshotStudioHarness`, navigate/wait) |
| `app/pilot/studio-harness/page.tsx` | Propagate `searchParams` into guard (forged query deny) |
| `app/pilot/studio-harness/StudioHarnessClient.tsx` | `studio-harness-profile` selector |
| `lib/pilot/studioSyntheticHarnessGuard.ts` | Allow local Next-injected `x-forwarded-host`; deny non-local |
| `lib/pilot/studioSyntheticHarnessGuard.test.ts` | Guard unit updates |
| `lib/pilot/studioSyntheticHarness.http.postgres.test.ts` | Forwarded-host cases |
| This evidence + hubs | Registration |

**Unchanged:** Privy session verify · C-BIND/1 · `requireProfileAdmin` · `HTTP_PUBLISH_DEV_ACTIVATION = false` · Prisma schema/migrations.

---

## 4. Gate 0 — P0 loopback proof

| Check | Result |
| --- | --- |
| `next start -H 127.0.0.1 -p 3016` | Listener **`127.0.0.1:3016`** via `ss` |
| `next dev -H 127.0.0.1 -p 3015/3017` | Listener **`127.0.0.1:3015`** / **`127.0.0.1:3017`** via `ss` |
| Bound to `0.0.0.0` / `::` | **No** |
| Flag alone accepted as proof | **No** |

---

## 5. Synthetic Actor provenance

| Item | Value |
| --- | --- |
| Actors | `moc:actor:g5b4-a-…b936` ≠ `moc:actor:g5b4-b-…b936` |
| Run embedding | Both actor refs contain `g5b4-1794342801565-b2ea7e` |
| Session resolve | `resolveSessionActor` → expected actor refs |
| Bindings | `VIGENTE` |
| Foreign synthetic | `moc:actor:g5b4-x-other-run-zzzz` → **403** `SYNTHETIC_ACTOR_NOT_AUTHORIZED` |
| Inventory | Actors, bindings, sessions, profiles, works, DRAFT releases — run-owned |

Naming is not sole provenance: verified session + run inventory + foreign deny.

---

## 6. Real Next.js HTTP security results

| Probe | Result |
| --- | --- |
| Flag OFF whoami/page | **503** `HARNESS_DISABLED`; no actor leak |
| `next start` production + flags ON | whoami **403** `PRODUCTION_FORBIDDEN`; page deny, no actor leak |
| Anonymous whoami | **401** |
| Invalid session | **401** |
| Forged actor header/query | **403** `IDENTITY_OVERRIDE_FORBIDDEN` |
| Nonlocal `Host` (raw) | Deny (≥400, no identity leak; Next may 500 before guard) |
| Forwarded host `evil.example` | **403** `FORWARDED_HOST_REJECTED` |
| Valid synthetic whoami | **200** keys only: `ok`, `actorRef`, `runId`, `expiresAt` |

Guard refinement: non-local forwarded host still denied; local Next-injected forwarded host allowed when Host is also local (required for real Next lifecycle).

---

## 7. Fixture inventory

| Resource | A | B |
| --- | --- | --- |
| Actor | `moc:actor:g5b4-a-…b936` | `moc:actor:g5b4-b-…b936` |
| Profile | `cmwb5f29p0000qplvtu37r65t` | `cmwb5f2al0001qplvsqq977zn` |
| Release DRAFT | `cmwb5f2eh0003qplvhiklefpk` | `cmwb5f2fu0007qplv6dushsks` |
| Title | `G5B4 Draft A …b936` | `G5B4 Draft B …b936` |
| Token fp | `093950689456` | `09baa90e67d9` |

No media · no R2 · no PUBLISHED · no CLEAVER.

---

## 8. G5-13-01…13 matrix

| ID | Pass | Evidence summary |
| --- | --- | --- |
| G5-13-01 | **PASS** | DEV PG 5434/`moc_pilot_identity`; publish OFF; loopback `ss` |
| G5-13-02 | **PASS** | Distinct actors + profiles |
| G5-13-03 | **PASS** | Chrome debug ports 36725 ≠ 33077; isolated cookies |
| G5-13-04 | **PASS** | DOM `studio-harness-actor` + `studio-harness-profile` match session |
| G5-13-05 | **PASS** | A list shows only Draft A id/title |
| G5-13-06 | **PASS** | B list shows only Draft B id/title |
| G5-13-07 | **PASS** | Reload preserves isolation |
| G5-13-08 | **PASS** | Own GET 200; foreign GET **404** `NOT_FOUND`; cross profile **403** `PROFILE_FORBIDDEN` |
| G5-13-09 | **PASS** | Anon harness DOM `denied` / `UNAUTHENTICATED` |
| G5-13-10 | **PASS** | Query override → DOM `IDENTITY_OVERRIDE_FORBIDDEN`; API 403 |
| G5-13-11 | **PASS** | No CLEAVER text in harness catalog |
| G5-13-12 | **PASS** | Residual zero after cleanup |
| G5-13-13 | **PASS** | Gate 0 live HTTP fail-closed |

Shared catalog: `StudioReleaseCatalog` (same as `/dashboard/music` data path).

---

## 9. Browser DOM evidence (no secrets)

Selectors exercised: `studio-harness-actor`, `studio-harness-profile`, `studio-music-list`, `studio-release-item`, `studio-release-title`, `studio-release-id`, `studio-harness-denied`.

---

## 10. Cross-profile API

| Call | Status |
| --- | --- |
| A → own release | **200** |
| A → B release (A profile) | **404** `NOT_FOUND` |
| B → A release (B profile) | **404** `NOT_FOUND` |
| A session → B `artistProfileId` list | **403** `PROFILE_FORBIDDEN` |

---

## 11. Cleanup counts

| Item | Count |
| --- | --- |
| Releases deleted | 2 |
| Works deleted | 2 |
| Profiles deleted | 2 |
| Sessions revoked / deleted | 3 / 3 |
| Bindings deleted | 3 |
| Actors deleted | 3 |
| Residuals | **all 0** |

Harness processes stopped; adapter not left running. Publish remains **OFF**.

---

## 12. HTTP publish OFF · No R2 · No Privy/C-BIND changes

| Check | Result |
| --- | --- |
| `HTTP_PUBLISH_DEV_ACTIVATION` | **`false`** (source + post-run) |
| R2 | **Not accessed** |
| Privy / C-BIND / `requireProfileAdmin` | **Unmodified** |

---

## 13. Residual risks

| Risk | Note |
| --- | --- |
| G5-09 | Anonymous MASTER GET HTTP 400 ≠ independent public ACL proof — still open |
| Nonlocal Host via Next | May surface as 500 before guard; still no identity leak |
| `MOC_DEV_LOOPBACK_LISTENER` | Remains declarative; B4 requires operational `ss` proof each run |
| Multi-artist product PASS | **Not claimed** |

---

## 14. Exact technical disposition

| Item | Value |
| --- | --- |
| Marker | **`MOC_PILOT_002C_D6_G5_B4_G5_13_TECHNICAL_PASS`** |
| G5-B MULTIARTIST | **Not emitted** |
| Next | **STOP — AWAIT CTO REVIEW** |
| Not authorized next | G5-10 · G5-B5 · G5-C/D/G6 · publish · commit/push/deploy |
