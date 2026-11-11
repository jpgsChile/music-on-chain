# MOC-PILOT-002C — Executive decision brief

| Field | Value |
|-------|-------|
| **Purpose** | CTO-facing record of approved 002C decisions, UX-001 status, generic Artist Studio principles, and D6 readiness packet for R2 private media. |
| **Dependencies** | [Artist Studio audit](./MOC-PILOT-002C-ARTIST-STUDIO-AUDIT.md) · [Gap register](./MOC-PILOT-002C-PRIORITIZED-GAP-REGISTER.md) · [Generic Artist Studio directive](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) · [UX-001 containment](./MOC-PILOT-002C-UX001-CONTAINMENT.md) · [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [002B Identity PASS](./MOC-PILOT-002B-IDENTITY-GATE.md) |
| **Status** | Active — D1-B/D2/D3/D4/D5/D7 **approved**; **D6-G1 PASS**; **D6-G2 CODE_PASS_INTEGRATION_PENDING**; **G3–G6 PENDING** |
| **Owner** | CTO / Product |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Pilot index](./README.md) · [Media data model](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) · [Media threat model](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) · [R2 FinOps](./MOC-PILOT-002C-R2-FINOPS.md) · [Visual audit addendum](./MOC-PILOT-002C-VISUAL-AUDIT-ADDENDUM.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-EXECUTIVE-DECISION.md -->

## Audit & planning markers

| Marker | Meaning |
| --- | --- |
| `MOC_PILOT_002C_AUDIT_COMPLETE` | Audit cycle complete |
| `MOC_PILOT_002C_UX001_CONTAINMENT_PASS` | Automated deposit containment (visual still pending) |
| `MOC_PILOT_002C_R2_ARCHITECTURE_PLAN_READY` | R2/media planning packet ready for D6 review |

Baseline HEAD `71b49d547809169c938ac7b70a6e754c707fcbc0` on `feature/moc-pilot-002a` (+ local UX-001 / 002C docs in worktree).

**Architectural approval ≠ implementation authorization.** D6 remains PENDING.

## Alignment principles

1. Generic Artist Studio for bands and soloists interchangeably.
2. CLEAVER = first real **`ArtistProfile`**, administered by an authorized **`Actor`** — never a fictitious CLEAVER-only Actor.
3. No CLEAVER-specific business rules, schema, or routes.
4. Band ≠ shared wallet; C-BIND/1 unchanged.
5. Multi-admin = evolutionary (MVP: one authorized administrator per profile).
6. Checkout and commercial deposits remain blocked (**D5**).

## UX-001 status

| Item | State |
| --- | --- |
| Code containment | **Implemented** (`MOC_PILOT_002C_UX001_CONTAINMENT_PASS`) |
| Visual verification | **Pending** |
| Commercial deposits | **Blocked** |
| Live checkout | **Blocked** (`LIVE_SUBMISSION_BUILD_LOCKED`) |

## Matriz D1–D7 — estado CTO

| # | Decisión | Estado | Resumen |
| --- | --- | --- | --- |
| **D1-B** | Media: private durable storage + controlled playback | **APPROVED** | Primary provider: **Cloudflare R2 Standard**; domain uses a **MediaStoragePort** abstraction (no Cloudflare types in domain) |
| **D1-A** | Metadata-only | Superseded by D1-B | — |
| **D2** | Generic Studio identity | **APPROVED** | Actor administers ArtistProfile; CLEAVER first real profile; single admin MVP; multi-admin evolutionary |
| **D3** | Publish vs persist | **APPROVED** | DRAFT save allowed; PUBLISHED requires validated consents; persist ≠ publish |
| **D4** | Fan Experience in Studio sprint | **APPROVED** | **Out of scope** for this implementation sprint |
| **D5** | Checkout + commercial deposits | **APPROVED** | Remain **blocked**; no transfers |
| **D6-G1** | Authorization & MediaStoragePort | **APPROVED + DONE** | [G1 evidence](./MOC-PILOT-002C-D6-G1-EVIDENCE.md) |
| **D6-G2** | R2 private upload | **CODE_PASS_INTEGRATION_PENDING** | [G2 evidence](./MOC-PILOT-002C-D6-G2-EVIDENCE.md) — live R2 DEV not run |
| **D6-G3…G6** | Playback → pilot | **PENDING** | G2 does **not** authorize G3 |
| **D7** | 002C docs in hub/indexes | **APPROVED** | Keep registered and consistent |

## Code gaps vs approved decisions (do not fix in planning cycle)

| Decision | Code gap |
| --- | --- |
| D1-B | R2 adapter + MediaAsset + APIs (G2 code); live R2 DEV pending; wizard helper ready, UI not fully auto-wired |
| D2 | `requireProfileAdmin` ready (G1); releases still lack `artistProfileId` FK |
| D3 | `MusicRelease.status` defaults to / persists as **PUBLISHED** |
| D4 | N/A (scope exclusion) |
| D5 | Already locked — preserve |
| D7 | Indexes updated in this cycle |

## R2 readiness packet (for D6)

1. [MOC-PILOT-002C-R2-ARCHITECTURE.md](./MOC-PILOT-002C-R2-ARCHITECTURE.md) — port, adapter, presigned upload, reuse map  
2. [MOC-PILOT-002C-MEDIA-DATA-MODEL.md](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) — MediaAsset recommendation, DRAFT machine  
3. [MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md](./MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md)  
4. [MOC-PILOT-002C-R2-FINOPS.md](./MOC-PILOT-002C-R2-FINOPS.md) — scenarios A/B/C  
5. [MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) — gates G1–G6, **34–50 person-days**, ~8–10 weeks indicative with 2 engineers  

### Architecture recommendation (one-liner)

**Presigned PUT to private R2** via `MediaStoragePort` + **`MediaAsset`** rows + capability/short-TTL playback; masters never permanently public; preview generation/transcode **deferred** past first upload sprint.

### Critical path

G1 AuthZ/model → G2 R2 upload → G3 playback → G4 DRAFT/publish → G5 two-artist E2E → G6 pilot checklist (+ UX-001 visual).

## Conditions to approve D6

See [D6 plan § Conditions](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md#conditions-to-approve-d6): accept packet, assign Cloudflare ownership + staffing, reaffirm D4/D5/C-BIND freeze, accept MediaAsset (or alternate), acknowledge estimate band.

## Next step

**STOP after G2 code.** Await CTO review of [G2 evidence](./MOC-PILOT-002C-D6-G2-EVIDENCE.md), R2 DEV integration proof, and written approval of **D6-G3** before playback work. No commit / push / deploy without separate authorization.
