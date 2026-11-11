# MOC-PILOT-002C — D6-G4-B5 evidence (Consent & Rights Governance)

| Field | Value |
|-------|-------|
| **Purpose** | Evidence that D-G4-01…07 are formally ACCEPTED and that individual, durable, verifiable participation consent is integrated with internal publish policy — without enabling HTTP publish for end users. |
| **Dependencies** | [G4-B4](./MOC-PILOT-002C-D6-G4-B4-EVIDENCE.md) · [G4-B2](./MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md) · [G4-B brief](./MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) |
| **Status** | Active — **`MOC_PILOT_002C_D6_G4_B5_CONSENT_PASS`** |
| **Owner** | Architecture / Domain / Application Security |
| **Last Updated** | 2026-11-05 |
| **Related Documents** | [Generic Studio](./MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) · [UX-001](./MOC-PILOT-002C-UX001-CONTAINMENT.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-D6-G4-B5-EVIDENCE.md -->

## Closure marker

**`MOC_PILOT_002C_D6_G4_B5_CONSENT_PASS`**

Emitted 2026-11-05 after formal D-G4 ACCEPTED closure, durable consent persistence, Studio consent board, domain publish revalidation, and regression packs green.

**HTTP publish for end users remains inactive** (`PUBLISH_HTTP_INACTIVE` / B6). **G4 PASS not declared.**

**STOP:** no B6 HTTP publish enablement, no commercial unlock, no commit/push/merge/deploy.

Baseline: `feature/moc-pilot-002a` @ `71b49d547809169c938ac7b70a6e754c707fcbc0` + local worktree through B5.

## 1. Pre-flight

| Check | Result |
| --- | --- |
| Branch / HEAD | `feature/moc-pilot-002a` / `71b49d5…` |
| Baseline B4 | **82** passed |
| Prior gates | G1–G3, G4-A, B1–B4 preserved |
| C-BIND/1 | Untouched |
| DEV Postgres :5434 | Not required for PGlite pack (ephemeral); live migrate optional |

## 2. Formal decision closure

| ID | Outcome | Date | Authority | Scope |
| --- | --- | --- | --- | --- |
| D-G4-01…07 | **ACCEPTED** | 2026-11-05 | CTO | DEV implementation & tests |

Source: explicit human CTO approval in conversation. No additional approvals inferred.

Registered in:

- `docs/pilot/MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md`
- `docs/pilot/MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md`
- `lib/domain/release/publishPolicy.ts` → `D_G4_DECISION_STATUS = "ACCEPTED"`

Restrictions: no production, no commercial activation, no commit/push/merge/deploy from this acceptance alone.

## 3. Consent model

Single publish-time interpretation (D-G4-03):

```text
ParticipationConsentRecord (durable, server hash)
  ⊕ ParticipationInvite accept (stamps invite + durable record)
  ⊕ optional RightsConsent (reconcile branch)
  → consentReconcile → VERIFIED | STALE | ABSENT | LEGACY_UNVERIFIED
  → evaluatePublishPolicy (requires VERIFIED per participant; no admin proxy)
```

| Rule | Enforcement |
| --- | --- |
| Each participant accepts own terms | `acceptParticipationConsent` / invite accept bound to session Actor |
| Admin cannot accept for third parties | `ADMIN_PROXY_FORBIDDEN` |
| Invite ≠ acceptance | Issued invite without `acceptedAt` → ABSENT |
| Revoked / obsolete | `revokedAt` or hash mismatch → STALE |
| Bound to release + version + economics | Payload v2 includes `releaseVersion` + bps |
| No retroactive invention | Classifier never invents hashes |
| Client hash not authority | Mismatch → `CLIENT_HASH_REJECTED` |

Owner self-consent uses server statement id `moc.g4.economic_participation.owner_self.v1` — session alone is not consent.

## 4. Persistence

Additive migration: `prisma/migrations/20261105180000_g4_b5_participation_consent/` (+ `down.sql`).

Model: `ParticipationConsentRecord` (participationId, releaseId, releaseVersion, actorRef, payloadHash, consentVersion, consentPurpose, statementId, source, acceptedAt, revokedAt).

`CONSENT_VERSION = "2"` (includes `releaseVersion` in canonical payload).

## 5. Publish policy integration

| Module | B5 change |
| --- | --- |
| `publishPolicy.ts` | Decisions ACCEPTED → evaluate by default |
| `publishService.ts` | Loads durable consent snapshots inside txn; no client hash input |
| `publishActivation.ts` | Formal acceptance true; **HTTP endpoint still false** |
| `POST …/publish` | Returns **403 `PUBLISH_HTTP_INACTIVE`** until B6 |

## 6. API & UX

| Surface | Behavior |
| --- | --- |
| `GET/POST /api/releases/:id/consent` | Board / request / accept / revoke (AuthZ) |
| `/dashboard/consent` | Studio board ES/EN — pending / accepted / stale / publish blocked |
| Mint / checkout / deposits | Unchanged fail-closed |

## 7. Tests

| Pack | Result |
| --- | --- |
| `consentService.postgres.test.ts` | Pass (owner, invite, proxy, revoke, splits, version, multi-party, hash, deposits) |
| `publishService.postgres.test.ts` | Pass (consent required, happy, MASTER deny, historical) |
| `consentReconcile.test.ts` / `publishPolicy.test.ts` | Pass |
| HTTP publish | `PUBLISH_HTTP_INACTIVE`; client hash rejected when HTTP test-enabled |
| G1–B5 regression pack | **97 passed** (24 files) |
| `npx tsc --noEmit` | exit 0 |
| `npx prisma validate` | schema valid |
| `npm run docs:validate` | **219+** docs OK |
| `git diff --check` | clean |

## 8. Residual risks → B6

1. HTTP publish enablement still explicit (B6).  
2. Live DEV Postgres migrate of B5 table may still be pending if :5434 was down.  
3. Consent UX is Studio board only — wizard CTA to consent page optional polish.  
4. RightsClaim lattice remains secondary evidence path.

## 9. Diff / worktree

Key paths: `ParticipationConsentRecord` migration, `consentService.ts`, `consent.ts` v2, `publishService`/`publishActivation`/`publishPolicy`, consent API + dashboard, i18n, B5 tests, this evidence.

No commit / push / merge / deploy.
