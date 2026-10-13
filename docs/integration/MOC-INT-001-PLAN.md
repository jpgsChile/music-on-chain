# MOC-INT-001 integration plan

| Field | Value |
|-------|-------|
| **Purpose** | Record the non-destructive consolidation plan for the uncommitted working tree. This document does not execute commits, branches, or tags. |
| **Dependencies** | [Commit matrix](./MOC-INT-001-COMMIT-MATRIX.md) · [Dependency graph](./MOC-INT-001-DEPENDENCY-GRAPH.md) · [Documentation Hub](../README.md) · Checkpoint MOC-CHECKPOINT-01 |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Commit matrix](./MOC-INT-001-COMMIT-MATRIX.md) · [Dependency graph](./MOC-INT-001-DEPENDENCY-GRAPH.md) · [MOC-GOV-MASP-001](../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [Identity H1](../MOC-IDENTITY-H1-SESSION-AUTHORITY.md) |

<!-- doc-id: integration/MOC-INT-001-PLAN.md -->

## Preservation

| Check | Result |
|-------|--------|
| Repository | `/home/pablo/Pablo/MoC/music-on-chain` |
| HEAD | `5212c35e17c3d527c9b448baeb1a86a246efa534` |
| Branch | `main` |
| Index | Clean. No staged changes. |
| Working tree | 126 porcelain paths. Same set as MOC-CHECKPOINT-01. |
| Snapshot | `/home/pablo/.local/share/moc-checkpoints/MOC-CHECKPOINT-01` |
| Snapshot hashes | 125 files, 986 420 bytes, rechecked. No mismatch. |
| Divergence after the checkpoint | None at the start of this plan. |
| `prisma/dev.db` | Present in Git status, excluded from the snapshot, excluded from every proposed commit. |

The checkpoint manifest hash of the porcelain listing matched the listing read at the start of this plan. After these documents were written, the only extra divergence is this folder plus the catalog rows in `docs/README.md`. The snapshot copy of every file, including `docs/README.md`, still matches the manifest. Porcelain is now 129 paths: the original 126 plus these three documents. No secrets were opened.

## Inventory

126 paths: 53 modified tracked files and 73 untracked paths. Zero tracked deletions. Zero renames. Zero submodules.

| Domain | Paths in the checkpoint classification | Role in the sequence |
|--------|----------------------------------------|----------------------|
| DATABASE | 6 | Split by hunk across C01, C03, C04, and C05. `dev.db` is the seventh database path and is not committed. |
| ECONOMICS | 26 | C01 and C02. |
| FRONTEND | 8 | C02, plus the Studio nav line in C07. |
| GOVERNANCE | 3 | C09, plus this plan as C10. |
| IDENTITY | 3 | Docs in C09. The new session test is under TESTS and lands in C08. |
| MASP | 30 | C04 takes `consent.ts` and `canonical.ts`. C05–C07 take the rest. |
| SOROBAN | 7 | C03. |
| TESTS | 28 | Each test lands with the implementation it imports. |
| OTHER | 14 | Twelve skill files and `skills-lock.json` stay on hold. One RC script line lands in C02. |

These three plan files and their hub rows are additional documentation created by this analysis. They are not part of the 126.

## Files that must be split by hunks

| File | Why one commit would mix domains |
|------|-----------------------------------|
| `prisma/schema.prisma` | Adds `fundingStatus`, the Soroban outbox, participation consent columns, and the rights tables. |
| `lib/i18n.ts` | Economics copy (fee, declared income, funding) and Artist Studio declaration copy, in Spanish and English. |
| `docs/README.md` | Catalog rows for MASP and identity, plus the rows for this plan. |

No other tracked file needs a hunk split. `lib/domain/sovereignty/integrity.test.ts` and `lib/domain/sovereignty/sovereignty.test.ts` import both participation consent and the export verifier, so they move as whole files into C06, after both dependencies exist.

## Proposed branch

Later, and only when execution is authorized:

```text
git switch -c integrate/moc-int-001
```

Start from `5212c35e17c3d527c9b448baeb1a86a246efa534`. Do not create the branch in this phase. Do not create a tag. Promotion to production, preproduction, or the certified release candidate stays blocked.

## Sequence

The order follows migration timestamps and compile dependencies. Details, tests, and rollback are in the [commit matrix](./MOC-INT-001-COMMIT-MATRIX.md).

| ID | Commit | Requires |
|----|--------|----------|
| C01 | Economics kernel: funding status, basis points, treasury | HEAD |
| C02 | Catalog surface: simulated sale, not kernel settlement | C01 |
| C03 | Soroban publication outbox and recovery count | C01 schema order |
| C04 | Participation consent snapshot and `ALREADY_BOUND` | C01 `shareBps` |
| C05 | Rights persistence, no legal title | C04 consent helpers |
| C06 | Offline export and external anchor | C05 |
| C07 | Artist Studio declarations | C06 |
| C08 | Revoked-binding consent regression | C07 |
| C09 | MASP governance and identity audit docs | C08 so the docs describe the tree |
| C10 | This integration plan | Can be committed first or last. It does not change runtime. |

## Holds

| Item | Decision |
|------|----------|
| `.agents/**`, `skills-lock.json` | Not product source. Leave untracked unless a later tooling decision says otherwise. |
| `docs/MOC-FINAL-END-TO-END-WEB3-TRUST-NATIVE-ARCHITECTURE-VALIDATION.md` | Pre-existing untracked note. Not required to compile any slice. |
| `prisma/dev.db` | Local database. Do not commit. |

## Promotion blockers

MASP/1 is closed as documentation. H1 and H1A are closed locally. Recent reauthentication is pending. Global session revocation is proposed and not authorized. R2 is blocked. Real Privy visual login was not validated. Institutional keys are not authorized. Shared-database migrations are blocked. Deploy to production, preproduction, or the certified release candidate is blocked. Real settlement is blocked. Catalog purchase still does not apply the kernel 90/10; that gap stays open. The certified FanEconomyTrust contract is immutable and is not in this diff.

## Simulation

The sequence can be committed coherently if `prisma/schema.prisma`, `lib/i18n.ts`, and `docs/README.md` are staged by hunk. A single commit of the whole schema would mix funding, outbox, consent, and rights, and would skip the atomic rule. If hunk staging is refused, stop. Do not replace the sequence with one mixed commit.

No `git add`, commit, switch, checkout, reset, clean, stash, restore, cherry-pick, rebase, or tag was run for this plan.
