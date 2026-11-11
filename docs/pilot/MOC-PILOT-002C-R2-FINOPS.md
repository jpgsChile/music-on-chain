# MOC-PILOT-002C — Cloudflare R2 FinOps estimate

| Field | Value |
|-------|-------|
| **Purpose** | Cost model for private media on Cloudflare R2 Standard under D1-B scenarios; inform D6 budgeting. |
| **Dependencies** | [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Draft — estimates; prices cited from Cloudflare docs retrieved **2026-11-01** |
| **Owner** | FinOps / Cloud Storage |
| **Last Updated** | 2026-11-01 |
| **Related Documents** | [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-R2-FINOPS.md -->

## Price source

| Item | Value | Source |
| --- | --- | --- |
| Document | [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/) | Fetched 2026-11-01; page “Last updated Oct 30, 2026” |
| Storage (Standard) | **$0.015 / GB-month** | Same |
| Class A | **$4.50 / million** | Same |
| Class B | **$0.36 / million** | Same |
| Egress to Internet | **Free** (R2) | Same footnote policy on CF docs |
| Free tier (Standard only) | 10 GB-month storage; 1M Class A; 10M Class B / month | Same |

**Assumption:** MVP uses **R2 Standard** (CTO-approved), not Infrequent Access (IA has retrieval fees and 30-day minimum).

Rounding: Cloudflare rounds billable units up; estimates below use continuous math then note rounding risk (+$0.02–few dollars at small scale).

**Do not treat free tier as capacity planning for growth scenarios** — show both “with free tier” and “list price without free tier”.

## Storage footprint formulas

Per track objects (assumption matching charter):

- Master 50 MB, Preview 10 MB, Cover 2 MB (1 cover per track upper bound)

Per-track total = 62 MB = 0.060546875 GB

Additional Class A: ~3 PUTs per track (master+preview+cover) at create; completes/heads add A/B ops.

Playback assumption: 1 Class B `GetObject` per reproduction (preview). Masters rarely streamed in Studio sprint.

## Scenario A — Private pilot

| Input | Value |
| --- | --- |
| Artists | 5 |
| Tracks / artist | 20 |
| Tracks total | 100 |
| Plays / month | 10,000 |

| Component | Usage | Free tier | Billable | Est. $/mo |
| --- | --- | --- | --- | --- |
| Storage | 100 × 62 MB ≈ **6.05 GB** | 10 GB | 0 | **$0.00** |
| Class A (steady; rare reupload) | ≪ 1M | 1M | 0 | **$0.00** |
| Class B (plays) | 10k | 10M | 0 | **$0.00** |
| Egress R2 | — | free | — | **$0.00** |
| **R2 subtotal** | | | | **~$0 / mo** |
| List price if no free tier | 6.05×0.015 + ops≈0 | | | **~$0.09 / mo** |

Annual R2 (with free tier): **~$0–2** (rounding/noise).  
**Not zero program cost** — see non-R2 below.

## Scenario B — Growth

| Input | Value |
| --- | --- |
| Artists | 100 |
| Tracks | 2,000 |
| Plays / month | 250,000 |

| Component | Usage | Free tier | Billable | Est. $/mo |
| --- | --- | --- | --- | --- |
| Storage | 2000 × 62 MB ≈ **121.1 GB** | 10 | 111.1 | **~$1.67** |
| Class A | assume &lt;1M / mo | 1M | 0 | **$0** |
| Class B | 250k | 10M | 0 | **$0** |
| Egress | free | | | **$0** |
| **R2 subtotal** | | | | **~$1.7 / mo** (~$20 / yr) |
| Without free tier | 121.1×0.015 | | | **~$1.82 / mo** |

## Scenario C — Scale

| Input | Value |
| --- | --- |
| Artists | 1,000 |
| Tracks / artist | 30 |
| Tracks | 30,000 |
| Plays / month | 2,000,000 |

| Component | Usage | Free tier | Billable | Est. $/mo |
| --- | --- | --- | --- | --- |
| Storage | 30k × 62 MB ≈ **1,816 GB** | 10 | 1,806 | **~$27.09** |
| Class A | bursty; assume 100k–500k | 1M | 0–0 | **~$0–0** |
| Class B | 2M | 10M | 0 | **$0** |
| Egress | free | | | **$0** |
| **R2 subtotal** | | | | **~$27 / mo** (~$325 / yr) |

### Abuse / unforeseen growth (Class B)

If plays hit **50M / month** Class B: (50M − 10M) / 1M × $0.36 ≈ **$14.40 / mo** extra.  
At **500M** Class B: ≈ **$176 / mo** ops alone — motivate rate limits and CDN/cache for covers only (not masters).

## Non-R2 cost categories (must budget)

| Category | Pilot (A) | Notes |
| --- | --- | --- |
| Transcoding / preview gen | $0 if manual upload; **$50–300/mo** later if Workers/VM FFmpeg | Out of G2 mandatory scope |
| Backups / versioning | R2 object versions or second bucket: **+10–100% storage** | Recommend enable versioning for masters |
| Observability | Existing stack + CF analytics; **$0–50/mo** | Log volume |
| Next.js / Vercel compute | Intent + complete + capability APIs; modest | Higher if proxy upload (rejected) |
| Postgres growth | Asset metadata rows small vs audio | Monitor TOAST if legacy data-URLs remain |
| Engineering | See [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) person-days | Dominant cost for MVP |
| Maintenance | ~0.2–0.5 FTE after launch for media ops | Orphan sweeper, quotas |

**Pilot all-in monthly (ops):** R2 ≈ $0 + CF account + app hosting already paid + **eng amortization**.

## Storj reference (not implementing)

| Dimension | R2 Standard (approved) | Storj (reference) |
| --- | --- | --- |
| Egress | Documented free from R2 | Typically charged — verify current Storj price sheet at decision time |
| API model | S3-compatible | S3-compatible |
| Fit | Aligns with ADR-004 S3 port | Viable alternate adapter later |
| MVP | **Selected** | Compare only; no dual-run |

Exact Storj $/GB not pinned here without a simultaneous fetch of their public pricing on 2026-11-01; treat as **qualitative alternative**. Re-quote before any dual-cloud decision.

## FinOps controls to ship with G2+

1. Per-Actor / per-profile storage quota.
2. Alert at 50% / 80% of scenario budget.
3. Deny ListBuckets to app credentials.
4. Separate buckets: `moc-media-prod` vs `moc-media-dev` (names illustrative).
5. Never assume free tier covers Scenario B+ in board materials — show list price.

## Summary table

| Scenario | R2 $/mo (w/ free tier) | R2 $/yr | Dominant risk |
| --- | --- | --- | --- |
| A Pilot | ~$0 | ~$0–2 | Eng time; dirty blob URLs |
| B Growth | ~$1.7 | ~$20 | Quotas; still tiny vs eng |
| C Scale | ~$27 | ~$325 | Ops Class B if viral plays; backup multiplier |
