# MOC-PILOT-002C — D6-G4-B4 evidence (Artist Studio Wizard DRAFT + durable media)

| Field | Value |
|-------|-------|
| **Purpose** | Evidence that the Artist Studio release wizard persists DRAFT releases with private durable MediaAssets (G2), uses B3 DRAFT-first APIs, never auto-publishes or mints, and that dashboards are profile-scoped. |
| **Dependencies** | [G4-B3](./MOC-PILOT-002C-D6-G4-B3-EVIDENCE.md) · [G4-B2](./MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md) · [G2](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) · [G3](./MOC-PILOT-002C-D6-G3-EVIDENCE.md) · [Generic Studio](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) · [UX-001](./MOC-PILOT-002C-UX001-CONTAINMENT.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_B4_DRAFT_WIZARD_PASS`** |
| **Owner** | Architecture / Studio / Application Security |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B4-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_B4_DRAFT_WIZARD_PASS`**

Emitted 2026-11-05 after wizard DRAFT + durable media integration, dashboard profile scoping, ES/EN copy, and regression packs green.

D-G4-01…07 remain **PROPOSED — CTO REVIEW**. Publish stays fail-closed. **G4 PASS not declared.**

**STOP:** no B5, no publish enablement, no commit/push/merge/deploy.

Baseline: `feature/moc-pilot-002a` @ `71b49d547809169c938ac7b70a6e754c707fcbc0` + local worktree through B4.

## 1. Pre-flight

| Check | Result |
| --- | --- |
| Branch / HEAD | `feature/moc-pilot-002a` / `71b49d5…` |
| DEV migrations | 12 up to date |
| Baseline | **76** passed (B3 pack) |
| Prior gates | G1–G3, G4-A, B1–B3, UX-001 preserved |

## 2. Wizard audit (before → after)

| Topic | Before | After (B4) |
| --- | --- | --- |
| Active artist | Wallet / catalog name | `useArtistProfile` → **`artistProfileId`** (server AuthZ) |
| Temp files | `blob:` + `data:` cover | Local `blob:` UI only; durable via `uploadDurableMedia` |
| Multi-track | Local File state | Per-track `masterMediaAssetId` / `previewMediaAssetId` |
| Mint | `mintSongNFT` on critical path | **Removed** from save path |
| `/api/releases` | POST → auto PUBLISHED | POST/PATCH **DRAFT** + idempotency |
| localStorage | `savePublishedRelease` as authority | sessionStorage preference for draft id only |
| Refresh | Lost unsaved Files | Resumes DRAFT metadata from API + session key |
| Upload failure | Opaque publish error | Recoverable phase (`uploading` / `error`) |

## 3. DRAFT flow

```text
Select file → (optional local blob UI)
  → saveDraft
    → uploadDurableMedia COVER/MASTER (PREVIEW optional)
    → POST /api/releases (idempotent) or PATCH :id
    → status=DRAFT, publishedAt=null
Publish button → disabled (PUBLISH_GATE)
Mint → not executed
```

## 4. MediaAsset persistence

- COVER / MASTER / PREVIEW kinds via G2 intent→PUT→complete.
- Incomplete DRAFT allowed without PREVIEW (requirement surfaced in UI).
- Client never persists `blob:` / `data:` / storageKey / signed URLs as authority.
- MASTER never returned as public URL from release APIs.

## 5. Dashboards

| Surface | Change |
| --- | --- |
| Music | `artistProfileId` + list DRAFT/PUBLISHED with labels |
| Sales | Fetches profile-scoped releases; **PUBLISHED only** for titles |
| EconomicLedger | Profile-scoped; **PUBLISHED only** in owner catalog |

## 6. Tests

| Pack | Result |
| --- | --- |
| `draftWizard.contract.test.ts` | Pass |
| `wizardDraft.http.postgres.test.ts` | Pass (COVER+MASTER DRAFT, PREVIEW patch, idempotent, publish 403) |
| G1–G3 + B1–B3 + B4 + economics | **82 passed** (22 files) |
| `npx tsc --noEmit` | exit 0 |
| `npx prisma validate` | schema valid |
| `npm run docs:validate` | **218** docs OK |
| `git diff --check` | clean |

### Chromium / live R2

R2 DEV credentials and Chrome are present on the workstation. **No authenticated Studio browser E2E harness** was executed in this cycle (requires live Next session + profile cookie). Durable path proven via postgres HTTP + memory/R2 unit stacks from G2/G3. **Do not claim browser E2E PASS.**

## 7. CTO decisions

D-G4-01…07 remain **PROPOSED — CTO REVIEW**. No inference of ACCEPTED. Publish endpoint remains fail-closed.

## 8. Residual risks → B5

1. Separate PREVIEW file picker UX still minimal (optional incomplete DRAFT).  
2. Orphan R2 objects after abandoned uploads — cleanup deferred (G2 orphan policy).  
3. Full Chromium Studio login E2E still outstanding.  
4. Consent UX for multi-party publish still B5+.

## 9. Diff / worktree

Key paths: `lib/upload/useSongUploadWizard.ts`, `components/release-wizard/*`, `types/upload.ts`, `lib/release/fetchStudioReleases.ts`, dashboards Music/Sales, `EconomicLedger`, `lib/i18n.ts`, B4 tests + this evidence.

No commit / push / merge / deploy.
