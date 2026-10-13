# Architecture Decision Records

| Field | Value |
|-------|-------|
| **Purpose** | Index of Architecture Decision Records. |
| **Dependencies** | [Architecture README](../README.md) · [Standards](../../_system/STANDARDS.md) |
| **Status** | Active |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Architecture](../README.md) · [Data Model Decisions](../../data-model/15-business-decisions.md) · [C-BIND/1](../../C-BIND.md) · [CDR-009](../../cdr/CDR-009-fan-economy-reward-protocol.md) · [Hub](../../README.md) · [Governance index](../../governance/README.md) · [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [MASP/6 governance package](../../MOC-MASP-P6-GOVERNANCE.md) |

<!-- doc-id: backend-architecture/adr/README.md -->


| ID | Title | Status |
|----|-------|--------|
| [ADR-001](./ADR-001-nestjs-modular-monolith.md) | NestJS modular monolith | Accepted |
| [ADR-002](./ADR-002-postgresql-prisma.md) | PostgreSQL + Prisma | Accepted |
| [ADR-003](./ADR-003-redis-bullmq.md) | Redis + BullMQ | Accepted |
| [ADR-004](./ADR-004-s3-ipfs-content.md) | S3 + IPFS content strategy | Accepted |
| [ADR-005](./ADR-005-base-usdc-settlement.md) | Base + USDC settlement | Accepted |
| [ADR-006](./ADR-006-alchemy-rpc.md) | Alchemy as chain access layer | Accepted |
| [ADR-007](./ADR-007-circle-payments.md) | Circle as USDC payment rail | Accepted |
| [ADR-008](./ADR-008-event-driven-royalties.md) | Event-driven royalty allocation | Accepted |
| [ADR-009](./ADR-009-cqrs-read-models.md) | CQRS-light read models | Accepted |
| [ADR-010](./ADR-010-hexagonal-ports.md) | Hexagonal ports & @moc packages | Accepted |
| [ADR-011](./ADR-011-identity-tenancy.md) | Identity & tenancy model | Accepted |
| [ADR-012](./ADR-012-api-versioning.md) | API versioning & compatibility | Accepted |
| [ADR-013](./ADR-013-fan-economy-persistence-transactional-consistency.md) | Fan Economy persistence & transactional consistency. Amended 2026-09-23 for Trust Execution. | Accepted |
| [ADR-014](./ADR-014-fan-economy-redemption-economic-kernel-integration.md) | Fan Economy redemption → economic kernel integration | Accepted |
| [MASP-ADR-001](./MASP-ADR-001-hybrid-artist-registry.md) | Hybrid artist registry | Accepted — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) |
| [MASP-ADR-002](./MASP-ADR-002-actor-recovery-governance.md) | Actor recovery governance. R2 blocked | Partially accepted — R2 blocked. Deadlines, quorums, and reassignment not approved |
| [MASP-ADR-003](./MASP-ADR-003-rights-claim-vs-agreement.md) | Rights claim versus agreement | Accepted — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) |
| [MASP-ADR-004](./MASP-ADR-004-revenue-participation-independence.md) | Revenue participation independence | Accepted — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) |
| [MASP-ADR-005](./MASP-ADR-005-dispute-governance.md) | Dispute governance | Accepted — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) |
| [MASP-ADR-006](./MASP-ADR-006-sovereignty-export-v1.md) | Sovereignty export v1 | Conditionally accepted — production issuance blocked |
| [MASP-ADR-007](./MASP-ADR-007-registry-authority-boundary.md) | Registry authority boundary | Accepted — [MOC-GOV-MASP-001](../../governance/MOC-GOV-MASP-001-CTO-DECISION.md) |

## ADR format

Each ADR states **Context → Decision → Consequences → Alternatives considered**.
