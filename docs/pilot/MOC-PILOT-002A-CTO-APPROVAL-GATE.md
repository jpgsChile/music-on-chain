# CTO approval gate

| Field | Value |
|-------|-------|
| **Purpose** | List the decisions that remain closed after MOC-PILOT-002A. |
| **Dependencies** | [Readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [001 decisions](./MOC-PILOT-001-CTO-DECISIONS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Five bands](./MOC-PILOT-001-FIVE-BAND-READINESS.md) · [Runbook](./MOC-PILOT-002A-PREPRODUCTION-RUNBOOK.md) |

<!-- doc-id: pilot/MOC-PILOT-002A-CTO-APPROVAL-GATE.md -->

This cycle does not start MOC-PILOT-002B.

| # | Decision | Current answer |
| --- | --- | --- |
| 1 | Accept the USDC proxy and the implementation hash as the test token | Observed only. Not accepted. |
| 2 | Authorize one `MOCAtomicPurchase` deployment on 84532 | Refused by the planner. |
| 3 | Name the deployer, order signer, and treasury addresses | Not created. |
| 4 | Choose two RPC operators and store URLs outside git | Proposed, not purchased. |
| 5 | Allow `fundingVerified` | Still false. |
| 6 | Allow accounting recognition | Still false. The accounting flag is rejected. |
| 7 | Authorize a preprod database migration | Not run. |
| 8 | Remove `LIVE_SUBMISSION_BUILD_LOCKED` | Not authorized. Flags cannot remove it. |
| 9 | Provide a development Privy app id | Absent. Session not validated. |
| 10 | Accept CLEAVER consent, receiving wallet, price, and shares | Not invented. |
| 11 | Set `MOC_CONTENT_URL_SECRET` outside git | Absent in this worktree. |

## What Carlos asks each band

Use the list in [five-band readiness](./MOC-PILOT-001-FIVE-BAND-READINESS.md): responsible person, invitation channel, `ActorRef` created by a real session, a Base Sepolia receiving address the band controls, written confirmation that test USDC is not money, cover, master, allowed preview, a whole-number test price, participant roles and shares that sum to 100 percent, and written collaborator consent. CLEAVER is first only after that packet exists. The other four bands use the same packet. Synthetic names in code are not those bands.

## Security classification

No CRITICAL or HIGH defect was introduced by this cycle. Medium: the USDC proxy admin can change the implementation behind the same address. Low: public Sepolia RPC was used for one read-only observation and is not a quorum. The public checkout, native transfer, localStorage grants, invented consent, and productive recognition stay closed.
