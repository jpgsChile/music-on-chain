# Documentation Hub

| Field | Value |
|-------|-------|
| **Purpose** | Single entry point for the living documentation system. Every doc under `docs/` must be reachable from here. |
| **Dependencies** | [`_system/STANDARDS.md`](./_system/STANDARDS.md) |
| **Status** | Active |
| **Owner** | Documentation Steward |
| **Last Updated** | 2026-11-10 |
| **Related Documents** | [Standards](./_system/STANDARDS.md) · [Backend Architecture](./backend-architecture/README.md) · [Data Model](./data-model/README.md) · [Sprints](./sprints/README.md) · [C-BIND/1](./C-BIND.md) · [CDR index](./cdr/README.md) · [Governance index](./governance/README.md) · [Integration plan](./integration/MOC-INT-001-PLAN.md) · [Web3 Trust-Native domain](./MOC-WEB3-TRUST-NATIVE-DOMAIN-CONVERGENCE.md) · [Economic & Rights Foundation](./MOC-ECONOMIC-RIGHTS-FOUNDATION.md) · [On-chain execution boundary](./MOC-ONCHAIN-EXECUTION-SETTLEMENT-BOUNDARY.md) · [Base settlement contract](./MOC-BASE-ONCHAIN-SETTLEMENT-CONTRACT.md) · [Base Sepolia deployment](./MOC-BASE-SEPOLIA-CONTROLLED-DEPLOYMENT.md) · [Dev/test environments](./MOC-DEVELOPMENT-TEST-ENVIRONMENT-ARCHITECTURE.md) · [Final Trust-Native validation](./MOC-FINAL-END-TO-END-WEB3-TRUST-NATIVE-ARCHITECTURE-VALIDATION.md) · [Stellar trust-native certification](./MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) · [Persistent economic ledger](./MOC-PERSISTENT-ECONOMIC-LEDGER-VERIFIED-ACTOR-SESSION.md) · [Verified Privy session](./MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) · [First real band pilot](./MOC-FIRST-REAL-BAND-PILOT.md) · [Root README](../README.md) · [Packages](../packages/README.md) |

---

## Judge path

Start here, in this order. Historical documents stay in the catalog below. They are not the first reading.

| Step | Document |
| --- | --- |
| Start here | [Root README](../README.md) |
| Architecture | [Stellar trust-native certification](./MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) · [C-BIND/1](./C-BIND.md) |
| Stellar | [Soroban contract index](../contracts/README.md) · [fan-economy-trust](../contracts/soroban/fan-economy-trust/src/lib.rs) |
| Certification | [Stellar trust-native certification](./MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) |
| Deep technical documentation | Catalog below. Backend architecture notes describe an earlier system view. The running application is the Next.js app in this repository. |

## How to use this system

1. Read [Documentation Standards](./_system/STANDARDS.md) before adding or editing docs.  
2. Find the **canonical** area below — update there instead of creating orphans.  
3. Every change bumps **Last Updated** and keeps **Related Documents** accurate.

---

## Catalog

### System

| Document | Purpose |
|----------|---------|
| [_system/STANDARDS.md](./_system/STANDARDS.md) | Docs-as-code rules, metadata, anti-duplication |

### Architecture & data (production backend)

| Document | Purpose |
|----------|---------|
| [backend-architecture/README.md](./backend-architecture/README.md) | NestJS modular monolith, BCs, ADRs, infra |
| [data-model/README.md](./data-model/README.md) | Domain → PostgreSQL/Prisma canonical model |
| [sprints/README.md](./sprints/README.md) | Sprint index |
| [sprints/sprint-0.md](./sprints/sprint-0.md) | Infrastructure-only Sprint 0 |

### Product & UX (experience layer)

| Document | Purpose |
|----------|---------|
| [product-structure.md](./product-structure.md) | Product IA: Studio, Fan, Marketplace, About |
| [ux-audit.md](./ux-audit.md) | UX/copy audit notes |
| [vc-demo.md](./vc-demo.md) | Demo narrative for stakeholders |
| [ARTIST_PROFILE.md](./ARTIST_PROFILE.md) | Artist profile / channel (PoC + evolution) |
| [C-BIND.md](./C-BIND.md) | C-BIND/1 1.0.0 (CDR-008) consumption: Privy auth vs binding vs Actor |
| [MOC-MASP-P2-LOCAL-SOVEREIGNTY.md](./MOC-MASP-P2-LOCAL-SOVEREIGNTY.md) | Local sovereignty MVP: versioned participation consent, signed export, offline verifier |
| [MOC-MASP-P3-RIGHTS-TRUST.md](./MOC-MASP-P3-RIGHTS-TRUST.md) | Local rights persistence, dispute history, and signature trust |
| [MOC-MASP-P4-STUDIO.md](./MOC-MASP-P4-STUDIO.md) | Artist Studio declarations, consent, agreements, disputes, and verifiable export |
| [MOC-MASP-P5-JOURNEY.md](./MOC-MASP-P5-JOURNEY.md) | Authenticated studio journey, threat checks, signing-trust proposal, and migration rehearsal |
| [MOC-MASP-P6-GOVERNANCE.md](./MOC-MASP-P6-GOVERNANCE.md) | Privy audit, signing policy, and release-candidate plan. Not a deployment authorization |
| [governance/README.md](./governance/README.md) | CTO decision records. Distinct from ADR and CDR |
| [governance/MOC-GOV-MASP-001-CTO-DECISION.md](./governance/MOC-GOV-MASP-001-CTO-DECISION.md) | 2026-10-13 CTO authorization of MASP/1. Conversational trace, not a cryptographic signature |
| [MOC-IDENTITY-H1-SESSION-AUTHORITY.md](./MOC-IDENTITY-H1-SESSION-AUTHORITY.md) | Session authority audit. Binding is rechecked on sensitive requests. Reauthentication threshold is not activated |
| [integration/MOC-INT-001-PLAN.md](./integration/MOC-INT-001-PLAN.md) | Incremental consolidation plan. Does not execute commits |
| [integration/MOC-INT-001-COMMIT-MATRIX.md](./integration/MOC-INT-001-COMMIT-MATRIX.md) | Proposed atomic commit sequence and validation matrix |
| [integration/MOC-INT-001-DEPENDENCY-GRAPH.md](./integration/MOC-INT-001-DEPENDENCY-GRAPH.md) | Dependency graph of the uncommitted working tree |
| [integration/MOC-INT-004-HARNESS-BUILD.md](./integration/MOC-INT-004-HARNESS-BUILD.md) | Native Soroban test harness build. Not a certified WASM or a toolchain pin |
| [cdr/README.md](./cdr/README.md) | Canonical Decision Records: CDR vs ADR; CDR-008 pin; CDR-009 accepted 1.0.0 |
| [cdr/CDR-009-fan-economy-reward-protocol.md](./cdr/CDR-009-fan-economy-reward-protocol.md) | Accepted Fan Economy & Reward Protocol 1.0.0 (2026-09-23) |
| [MOC-WEB3-TRUST-NATIVE-DOMAIN-CONVERGENCE.md](./MOC-WEB3-TRUST-NATIVE-DOMAIN-CONVERGENCE.md) | Domain reconstruction: Actor, Work, Participation, Rights semantics |
| [MOC-ECONOMIC-RIGHTS-FOUNDATION.md](./MOC-ECONOMIC-RIGHTS-FOUNDATION.md) | Rights, Revenue, Distribution, Entitlement, Settlement, Fees |
| [MOC-ONCHAIN-EXECUTION-SETTLEMENT-BOUNDARY.md](./MOC-ONCHAIN-EXECUTION-SETTLEMENT-BOUNDARY.md) | Domain vs execution: Intent, Adapter, Receipt, idempotency |
| [MOC-BASE-ONCHAIN-SETTLEMENT-CONTRACT.md](./MOC-BASE-ONCHAIN-SETTLEMENT-CONTRACT.md) | MOCSettlement V1, Base adapter, USDC, replay, receipts |
| [MOC-BASE-ONCHAIN-SETTLEMENT-THREAT-MODEL.md](./MOC-BASE-ONCHAIN-SETTLEMENT-THREAT-MODEL.md) | V1 settlement threats and mitigations |
| [MOC-BASE-SEPOLIA-CONTROLLED-DEPLOYMENT.md](./MOC-BASE-SEPOLIA-CONTROLLED-DEPLOYMENT.md) | Base Sepolia controlled deploy, evidence, reconciliation |
| [MOC-BASE-SEPOLIA-RUNBOOK.md](./MOC-BASE-SEPOLIA-RUNBOOK.md) | Repeatable Sepolia deploy and settle steps |
| [MOC-DEVELOPMENT-TEST-ENVIRONMENT-ARCHITECTURE.md](./MOC-DEVELOPMENT-TEST-ENVIRONMENT-ARCHITECTURE.md) | Unit vs local EVM vs fork vs Sepolia; no faucet for daily work |
| [MOC-FINAL-END-TO-END-WEB3-TRUST-NATIVE-ARCHITECTURE-VALIDATION.md](./MOC-FINAL-END-TO-END-WEB3-TRUST-NATIVE-ARCHITECTURE-VALIDATION.md) | Final E2E Trust-Native architecture verdict |
| [MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md](./MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) | Certified fan-support path: PostgreSQL ledger, Soroban evidence, authority matrix |
| [MOC-PERSISTENT-ECONOMIC-LEDGER-VERIFIED-ACTOR-SESSION.md](./MOC-PERSISTENT-ECONOMIC-LEDGER-VERIFIED-ACTOR-SESSION.md) | Prisma economic ledger, verified Actor session, pilot MVP |
| [MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md](./MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) | Privy access token, server verifyAuth, AuthSubject, moc_actor_session |
| [MOC-FIRST-REAL-BAND-PILOT.md](./MOC-FIRST-REAL-BAND-PILOT.md) | Controlled Studio pilot with a real band (Cleaver / Mirrors) |
| [UPLOAD_WIZARD.md](./UPLOAD_WIZARD.md) | Upload / release wizard notes |

### Pilot — Artist Studio on Base Sepolia (local only)

| Document | Purpose |
|----------|---------|
| [pilot/README.md](./pilot/README.md) | Pilot index. 001 conditional. 002A conditional, checkout locked |
| [pilot/MOC-PILOT-002A-READINESS-REPORT.md](./pilot/MOC-PILOT-002A-READINESS-REPORT.md) | 002A local preparation and gaps |
| [pilot/MOC-PILOT-002A-BASE-SEPOLIA-VERIFICATION.md](./pilot/MOC-PILOT-002A-BASE-SEPOLIA-VERIFICATION.md) | Read-only Base Sepolia USDC observation |
| [pilot/MOC-PILOT-002A-RPC-ARCHITECTURE.md](./pilot/MOC-PILOT-002A-RPC-ARCHITECTURE.md) | Independent RPC operators |
| [pilot/MOC-PILOT-002A-PRIVY-INTEGRATION.md](./pilot/MOC-PILOT-002A-PRIVY-INTEGRATION.md) | Privy development setup, session not validated |
| [pilot/MOC-PILOT-002A-PURCHASE-ORDER-PERSISTENCE.md](./pilot/MOC-PILOT-002A-PURCHASE-ORDER-PERSISTENCE.md) | Server purchase order on PostgreSQL |
| [pilot/MOC-PILOT-002A-CONTRACT-DEPLOYMENT-PLAN.md](./pilot/MOC-PILOT-002A-CONTRACT-DEPLOYMENT-PLAN.md) | Deploy plan that does not broadcast |
| [pilot/MOC-PILOT-002A-SIGNER-AND-TREASURY.md](./pilot/MOC-PILOT-002A-SIGNER-AND-TREASURY.md) | Role separation without keys |
| [pilot/MOC-PILOT-002A-CHECKOUT-STATE-MACHINE.md](./pilot/MOC-PILOT-002A-CHECKOUT-STATE-MACHINE.md) | Checkout states and fail-closed flags |
| [pilot/MOC-PILOT-002A-TEST-EVIDENCE.md](./pilot/MOC-PILOT-002A-TEST-EVIDENCE.md) | 002A test evidence |
| [pilot/MOC-PILOT-002A-PREPRODUCTION-RUNBOOK.md](./pilot/MOC-PILOT-002A-PREPRODUCTION-RUNBOOK.md) | Preprod sequence, not executed |
| [pilot/MOC-PILOT-002A-CTO-APPROVAL-GATE.md](./pilot/MOC-PILOT-002A-CTO-APPROVAL-GATE.md) | Closed CTO decisions |
| [pilot/MOC-PILOT-002B-PRE-OPERATIONS.md](./pilot/MOC-PILOT-002B-PRE-OPERATIONS.md) | 002B-PRE operational preparation |
| [pilot/MOC-PILOT-002B-PRE-ACTIVATION-MANIFEST.md](./pilot/MOC-PILOT-002B-PRE-ACTIVATION-MANIFEST.md) | Activation resource states |
| [pilot/MOC-PILOT-002B-PRE-CTO-APPROVALS.md](./pilot/MOC-PILOT-002B-PRE-CTO-APPROVALS.md) | Separate approvals A through G |
| [pilot/MOC-PILOT-002B-PRIVY-ROOT-CAUSE.md](./pilot/MOC-PILOT-002B-PRIVY-ROOT-CAUSE.md) | Privy origin mismatch and local recovery |
| [pilot/MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md](./pilot/MOC-PILOT-002B-AUTH-E2E-EVIDENCE.md) | Real login not executed |
| [pilot/MOC-PILOT-002B-AUTH-LIFECYCLE.md](./pilot/MOC-PILOT-002B-AUTH-LIFECYCLE.md) | Login → logout → relogin without F5 |
| [pilot/MOC-PILOT-002B-IDENTITY-GATE.md](./pilot/MOC-PILOT-002B-IDENTITY-GATE.md) | Final identity evidence and commit inventory |
| [pilot/MOC-PILOT-002B-SESSION-HARDENING.md](./pilot/MOC-PILOT-002B-SESSION-HARDENING.md) | Single active MOC session per Actor |
| [pilot/MOC-PILOT-002B-ARTIST-STUDIO-READINESS.md](./pilot/MOC-PILOT-002B-ARTIST-STUDIO-READINESS.md) | Studio path without a real session |
| [pilot/MOC-PILOT-002B-CHECKOUT-INTEGRATION.md](./pilot/MOC-PILOT-002B-CHECKOUT-INTEGRATION.md) | Checkout remains locked |
| [pilot/MOC-PILOT-002B-SECURITY-REVIEW.md](./pilot/MOC-PILOT-002B-SECURITY-REVIEW.md) | 002B security findings |
| [pilot/MOC-PILOT-002B-CTO-DECISION.md](./pilot/MOC-PILOT-002B-CTO-DECISION.md) | Conditional marker and human origin action |
| [pilot/MOC-PILOT-002C-ARTIST-STUDIO-AUDIT.md](./pilot/MOC-PILOT-002C-ARTIST-STUDIO-AUDIT.md) | Studio functional/technical audit |
| [pilot/MOC-PILOT-002C-FRONTEND-UX-AUDIT.md](./pilot/MOC-PILOT-002C-FRONTEND-UX-AUDIT.md) | Frontend UX audit |
| [pilot/MOC-PILOT-002C-MULTICHAIN-UX-ASSESSMENT.md](./pilot/MOC-PILOT-002C-MULTICHAIN-UX-ASSESSMENT.md) | Base / Stellar UX assessment |
| [pilot/MOC-PILOT-002C-PRIORITIZED-GAP-REGISTER.md](./pilot/MOC-PILOT-002C-PRIORITIZED-GAP-REGISTER.md) | P0–P3 gap register |
| [pilot/MOC-PILOT-002C-EXECUTIVE-DECISION.md](./pilot/MOC-PILOT-002C-EXECUTIVE-DECISION.md) | 002C executive decision brief |
| [pilot/MOC-PILOT-002C-VISUAL-AUDIT-ADDENDUM.md](./pilot/MOC-PILOT-002C-VISUAL-AUDIT-ADDENDUM.md) | Visual UX-001…009 addendum |
| [pilot/MOC-PILOT-002C-UX001-CONTAINMENT.md](./pilot/MOC-PILOT-002C-UX001-CONTAINMENT.md) | Fail-closed USDC deposit containment |
| [pilot/MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md](./pilot/MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md) | Generic multi-artist Studio design constraints |
| [pilot/MOC-PILOT-002C-R2-ARCHITECTURE.md](./pilot/MOC-PILOT-002C-R2-ARCHITECTURE.md) | Cloudflare R2 media architecture (D1-B plan) |
| [pilot/MOC-PILOT-002C-MEDIA-DATA-MODEL.md](./pilot/MOC-PILOT-002C-MEDIA-DATA-MODEL.md) | MediaAsset + DRAFT publish model |
| [pilot/MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md](./pilot/MOC-PILOT-002C-MEDIA-SECURITY-THREAT-MODEL.md) | Media upload/playback threat model |
| [pilot/MOC-PILOT-002C-R2-FINOPS.md](./pilot/MOC-PILOT-002C-R2-FINOPS.md) | R2 cost scenarios A/B/C |
| [pilot/MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md](./pilot/MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) | Gates G1–G6; G1–G4 ACCEPTED_DEV; G5–G6 not authorized |
| [pilot/MOC-PILOT-002C-D6-G1-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G1-EVIDENCE.md) | G1 AuthZ + MediaStoragePort evidence |
| [pilot/MOC-PILOT-002C-D6-G2-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G2-EVIDENCE.md) | **D6_G2_PASS** — R2 DEV + CORS + browser harness |
| [pilot/MOC-PILOT-002C-D6-G2-R2-DEV-SETUP.md](./pilot/MOC-PILOT-002C-D6-G2-R2-DEV-SETUP.md) | Operator checklist; CORS verified on moc-media-dev |
| [pilot/MOC-PILOT-002C-D6-G3-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G3-EVIDENCE.md) | **D6_G3_PASS** — controlled PREVIEW playback |
| [pilot/MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md](./pilot/MOC-PILOT-002C-D6-G4-A-DOMAIN-AUDIT.md) | **G4-A AUDIT_PASS** — release domain & wizard audit |
| [pilot/MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md](./pilot/MOC-PILOT-002C-D6-G4-B-IMPLEMENTATION-BRIEF.md) | G4-B brief — D-G4-01…07 ACCEPTED; gate ACCEPTED_DEV |
| [pilot/MOC-PILOT-002C-D6-G4-B1-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G4-B1-EVIDENCE.md) | **D6_G4_B1_PASS** — schema / DRAFT foundation |
| [pilot/MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G4-B2-FOUNDATION-EVIDENCE.md) | **D6_G4_B2_FOUNDATION_PASS** — policy services (not public) |
| [pilot/MOC-PILOT-002C-D6-G4-B3-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G4-B3-EVIDENCE.md) | **D6_G4_B3_DRAFT_API_PASS** — DRAFT-first HTTP cutover |
| [pilot/MOC-PILOT-002C-D6-G4-B4-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G4-B4-EVIDENCE.md) | **D6_G4_B4_DRAFT_WIZARD_PASS** — Studio wizard DRAFT + media |
| [pilot/MOC-PILOT-002C-D6-G4-B5-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G4-B5-EVIDENCE.md) | **D6_G4_B5_CONSENT_PASS** — Consent governance (HTTP publish inactive) |
| [pilot/MOC-PILOT-002C-D6-G4-B6-READINESS-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G4-B6-READINESS-EVIDENCE.md) | **D6_G4_B6_READINESS_PASS** — DEV publish readiness; HTTP inactive |
| [pilot/MOC-PILOT-002C-D6-G4-B6A-ACTIVATION-CANDIDATE.md](./pilot/MOC-PILOT-002C-D6-G4-B6A-ACTIVATION-CANDIDATE.md) | **D6_G4_B6A_ACTIVATION_READY** — HTTP publish candidate, still inactive |
| [pilot/MOC-PILOT-002C-D6-G4-B6B-LIVE-HTTP-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G4-B6B-LIVE-HTTP-EVIDENCE.md) | **D6_G4_B6B_LIVE_HTTP_PASS** — temporary DEV HTTP publish, then restored off |
| [pilot/MOC-PILOT-002C-D6-G4-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G4-EVIDENCE.md) | B7 **D6_G4_BLOCKED** matrix; gate later ACCEPTED_DEV |
| [pilot/MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md](./pilot/MOC-PILOT-002C-D6-G4-CTO-ACCEPTANCE.md) | **D6_G4_ACCEPTED_DEV** — human DEV acceptance after B8A |
| [pilot/MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G4-B8-REMEDIATION-EVIDENCE.md) | **D6_G4_B8_REMEDIATION_PASS** — successor DRAFT; gate accepted later |
| [pilot/MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G4-B8A-DB-INTEGRITY-EVIDENCE.md) | **D6_G4_B8A_DB_INTEGRITY_PASS** — one direct successor in PostgreSQL |
| [pilot/MOC-PILOT-002C-D6-G5-TECHNICAL-SCOPE.md](./pilot/MOC-PILOT-002C-D6-G5-TECHNICAL-SCOPE.md) | **G5 DESIGN_APPROVED** — scope; implementation not authorized |
| [pilot/MOC-PILOT-002C-D6-G5-TEST-MATRIX.md](./pilot/MOC-PILOT-002C-D6-G5-TEST-MATRIX.md) | **G5 DESIGN_APPROVED** — cases G5-01…30; G5-20 DEFERRED_BY_CTO |
| [pilot/MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md](./pilot/MOC-PILOT-002C-D6-G5-INCREMENTAL-IMPLEMENTATION-PLAN.md) | **G5 DESIGN_APPROVED** — gates A–D; G5-A technical PASS; B–D not authorized |
| [pilot/MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G5-A-HARNESS-EVIDENCE.md) | **D6_G5_A_HARNESS_PASS** — dual Chrome contexts; G5-01…04 |
| [pilot/MOC-PILOT-002C-D6-G5-A1-AUTHZ-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G5-A1-AUTHZ-EVIDENCE.md) | **D6_G5_A1_AUTHZ_PASS** — real GET /api/releases AuthZ via Chrome |
| [pilot/MOC-PILOT-002C-D6-G5-B1-B3-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G5-B1-B3-EVIDENCE.md) | **D6_G5_B1_B3_PARTIAL** — dual onboarding+DRAFT; G5-14 was GAP (historical) |
| [pilot/MOC-PILOT-002C-D6-G5-B3A-CLIENT-AUTHORITY-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G5-B3A-CLIENT-AUTHORITY-EVIDENCE.md) | **D6_G5_B3A_TECHNICAL_PASS** — CLIENT_AUTHORITY; **G5-14 = PASS** |
| [pilot/MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G5-B2-PRIVATE-MEDIA-EVIDENCE.md) | **D6_G5_B2_TECHNICAL_PASS** — dual READY media; G5-06…09 |
| [pilot/MOC-PILOT-002C-D6-G5-B4A1-SECURE-ADAPTER-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G5-B4A1-SECURE-ADAPTER-EVIDENCE.md) | **D6_G5_B4A1_TECHNICAL_PASS** — synthetic Studio harness adapter |
| [pilot/MOC-PILOT-002C-D6-G5-B4-STUDIO-ISOLATION-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G5-B4-STUDIO-ISOLATION-EVIDENCE.md) | **D6_G5_B4_G5_13_TECHNICAL_PASS** — dual Studio catalog isolation |
| [pilot/MOC-PILOT-002C-D6-G5-B4-STUDIO-ISOLATION-EVIDENCE.md](./pilot/MOC-PILOT-002C-D6-G5-B4-STUDIO-ISOLATION-EVIDENCE.md) | **D6_G5_B4_G5_13_TECHNICAL_PASS** — dual Studio catalog isolation |
| [pilot/MOC-PILOT-001-CURRENT-STATE-AUDIT.md](./pilot/MOC-PILOT-001-CURRENT-STATE-AUDIT.md) | Capability inventory |
| [pilot/MOC-PILOT-001-E2E-GAP-MATRIX.md](./pilot/MOC-PILOT-001-E2E-GAP-MATRIX.md) | Journey and P0/P1/P2 gaps |
| [pilot/MOC-PILOT-001-BASE-SEPOLIA-CONFIGURATION.md](./pilot/MOC-PILOT-001-BASE-SEPOLIA-CONFIGURATION.md) | Fail-closed chain manifest |
| [pilot/MOC-PILOT-001-PURCHASE-FLOW.md](./pilot/MOC-PILOT-001-PURCHASE-FLOW.md) | Server order, local execution, separate planes |
| [pilot/MOC-PILOT-001-CONTENT-ACCESS-SECURITY.md](./pilot/MOC-PILOT-001-CONTENT-ACCESS-SECURITY.md) | Masters outside public/, short capabilities |
| [pilot/MOC-PILOT-001-FIVE-BAND-READINESS.md](./pilot/MOC-PILOT-001-FIVE-BAND-READINESS.md) | Shared checklist, synthetic bands |
| [pilot/MOC-PILOT-001-TEST-EVIDENCE.md](./pilot/MOC-PILOT-001-TEST-EVIDENCE.md) | Commands and omissions |
| [pilot/MOC-PILOT-001-RELEASE-RUNBOOK.md](./pilot/MOC-PILOT-001-RELEASE-RUNBOOK.md) | GO/NO-GO. No deploy executed |
| [pilot/MOC-PILOT-001-CTO-DECISIONS.md](./pilot/MOC-PILOT-001-CTO-DECISIONS.md) | Decisions required before MOC-PILOT-002 |

### Payments (forensic audit, read-only)

| Document | Purpose |
|----------|---------|
| [payments/MOC-PAY-001A-AS-IS.md](./payments/MOC-PAY-001A-AS-IS.md) | AS-IS purchase, ledger, and settlement paths at `ba53bf7`. Not an implementation |
| [payments/MOC-PAY-001A-GAP-ANALYSIS.md](./payments/MOC-PAY-001A-GAP-ANALYSIS.md) | AS-IS → risk → TO-BE matrix for a minimal verifiable payment |
| [payments/MOC-PAY-001A-DEPENDENCY-MAP.md](./payments/MOC-PAY-001A-DEPENDENCY-MAP.md) | Dependencies of that minimum. Stellar stays evidence, not a MOC migration |

### Payments (architecture proposal, not an implementation)

| Document | Purpose |
|----------|---------|
| [payments/MOC-PAY-001B-DOMAIN.md](./payments/MOC-PAY-001B-DOMAIN.md) | Purchase, evidence, and grant aggregates. Reuses the economic kernel |
| [payments/MOC-PAY-001B-MONEY-MODEL.md](./payments/MOC-PAY-001B-MONEY-MODEL.md) | Atomic units, USDC versus native value, fees, and rounding |
| [payments/MOC-PAY-001B-ECONOMIC-SNAPSHOT.md](./payments/MOC-PAY-001B-ECONOMIC-SNAPSHOT.md) | Immutable price, policy, and participation snapshot |
| [payments/MOC-PAY-001B-STATE-MACHINES.md](./payments/MOC-PAY-001B-STATE-MACHINES.md) | Separate lifecycles for order, payment, obligation, settlement, and access |
| [payments/MOC-PAY-001B-LEDGER.md](./payments/MOC-PAY-001B-LEDGER.md) | Obligation journal versus controlled funds |
| [payments/MOC-PAY-001B-SETTLEMENT-OPTIONS.md](./payments/MOC-PAY-001B-SETTLEMENT-OPTIONS.md) | Atomic split, deferred settlement, and direct payments |
| [payments/MOC-PAY-001B-CONTENT-DELIVERY.md](./payments/MOC-PAY-001B-CONTENT-DELIVERY.md) | Access grant after verified payment |
| [payments/MOC-PAY-001B-THREAT-MODEL.md](./payments/MOC-PAY-001B-THREAT-MODEL.md) | Payment threats, mitigations, and residual risk |
| [payments/MOC-PAY-001B-IMPLEMENTATION-ROADMAP.md](./payments/MOC-PAY-001B-IMPLEMENTATION-ROADMAP.md) | Proposed phases PAY-001C through PAY-005. Not an execution permit |
| [payments/MOC-PAY-001B-CTO-DECISIONS.md](./payments/MOC-PAY-001B-CTO-DECISIONS.md) | Approved rules versus decisions still open |
| [payments/MOC-PAY-001C-IMPLEMENTATION.md](./payments/MOC-PAY-001C-IMPLEMENTATION.md) | Local simulated purchase vertical. Not a real payment |
| [payments/MOC-PAY-001C-TEST-MATRIX.md](./payments/MOC-PAY-001C-TEST-MATRIX.md) | Cases covered on ephemeral PostgreSQL |
| [payments/MOC-PAY-001C-SECURITY-BOUNDARIES.md](./payments/MOC-PAY-001C-SECURITY-BOUNDARIES.md) | Fail-closed simulation, session authority, and what stays blocked |
| [payments/MOC-PAY-001C-GAPS-TO-PAY-002.md](./payments/MOC-PAY-001C-GAPS-TO-PAY-002.md) | What this vertical does not prove |
| [payments/MOC-PAY-001D-HARDENING-REPORT.md](./payments/MOC-PAY-001D-HARDENING-REPORT.md) | Findings and local fixes before any consolidation |
| [payments/MOC-PAY-001D-TEST-EVIDENCE.md](./payments/MOC-PAY-001D-TEST-EVIDENCE.md) | Suites executed and suites left unrun |
| [payments/MOC-PAY-001D-INTEGRATION-READINESS.md](./payments/MOC-PAY-001D-INTEGRATION-READINESS.md) | Whether the simulated vertical can be consolidated locally |

### Payments (verified payment design, not an implementation)

| Document | Purpose |
|----------|---------|
| [payments/MOC-PAY-002A-AS-IS-DEPENDENCIES.md](./payments/MOC-PAY-002A-AS-IS-DEPENDENCIES.md) | What the verifier may reuse from the baseline |
| [payments/MOC-PAY-002A-PAYMENT-CORRELATION.md](./payments/MOC-PAY-002A-PAYMENT-CORRELATION.md) | How a USDC transfer can be bound to one order |
| [payments/MOC-PAY-002A-VERIFIER-ARCHITECTURE.md](./payments/MOC-PAY-002A-VERIFIER-ARCHITECTURE.md) | Server-side verifier. The client cannot set verified funding |
| [payments/MOC-PAY-002A-FINALITY-AND-REORG.md](./payments/MOC-PAY-002A-FINALITY-AND-REORG.md) | Base L2 stages versus an economic verified transition |
| [payments/MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md](./payments/MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md) | Evidence states and uniqueness without a migration |
| [payments/MOC-PAY-002A-THREAT-MODEL.md](./payments/MOC-PAY-002A-THREAT-MODEL.md) | Payment attribution threats and the tests they require |
| [payments/MOC-PAY-002A-TEST-STRATEGY.md](./payments/MOC-PAY-002A-TEST-STRATEGY.md) | Deterministic PAY-002B tests. No live chain in this phase |
| [payments/MOC-PAY-002A-CTO-DECISIONS.md](./payments/MOC-PAY-002A-CTO-DECISIONS.md) | Recommendations still waiting for a decision |
| [payments/MOC-PAY-002A1-CONTRACT-SPEC.md](./payments/MOC-PAY-002A1-CONTRACT-SPEC.md) | Atomic purchase contract shape. Not a Solidity implementation |
| [payments/MOC-PAY-002A1-SNAPSHOT-AUTHORIZATION.md](./payments/MOC-PAY-002A1-SNAPSHOT-AUTHORIZATION.md) | How the contract would bind a server snapshot |
| [payments/MOC-PAY-002A1-BENEFICIARY-POLICY.md](./payments/MOC-PAY-002A1-BENEFICIARY-POLICY.md) | When an order is payable, and what a wallet is not |
| [payments/MOC-PAY-002A1-SECURITY-REVIEW.md](./payments/MOC-PAY-002A1-SECURITY-REVIEW.md) | Contract threats and verification beyond the event |
| [payments/MOC-PAY-002A1-FINALITY-VERIFICATION.md](./payments/MOC-PAY-002A1-FINALITY-VERIFICATION.md) | RPC-observable finality without a confirmation count |
| [payments/MOC-PAY-002A1-ACCOUNTING-AND-RECONCILIATION.md](./payments/MOC-PAY-002A1-ACCOUNTING-AND-RECONCILIATION.md) | Recognize and settle in one ledger commit. No second payout |
| [payments/MOC-PAY-002A1-CTO-DECISIONS.md](./payments/MOC-PAY-002A1-CTO-DECISIONS.md) | Contract decisions still open |
| [payments/MOC-PAY-002A2-EIP712-SPEC.md](./payments/MOC-PAY-002A2-EIP712-SPEC.md) | Exact purchase authorization schema. Not a deployed contract |
| [payments/MOC-PAY-002A2-SIGNER-SECURITY.md](./payments/MOC-PAY-002A2-SIGNER-SECURITY.md) | Testnet signer rules. No key is created here |
| [payments/MOC-PAY-002A2-RECIPIENTS-AND-GAS.md](./payments/MOC-PAY-002A2-RECIPIENTS-AND-GAS.md) | Sixteen-line cap and canonical recipient list |
| [payments/MOC-PAY-002A2-ERC20-SECURITY.md](./payments/MOC-PAY-002A2-ERC20-SECURITY.md) | Atomic USDC pull and split, without a sweep |
| [payments/MOC-PAY-002A2-VERIFICATION-AND-FINALITY.md](./payments/MOC-PAY-002A2-VERIFICATION-AND-FINALITY.md) | Event, Transfer proof, and finalized-head checks |
| [payments/MOC-PAY-002A2-ACCOUNTING-INVARIANTS.md](./payments/MOC-PAY-002A2-ACCOUNTING-INVARIANTS.md) | One database transaction. No second settlement |
| [payments/MOC-PAY-002A2-CTO-DECISION-MATRIX.md](./payments/MOC-PAY-002A2-CTO-DECISION-MATRIX.md) | What a local POC may assume, and what stays closed |
| [payments/MOC-PAY-002B-CONTRACT-IMPLEMENTATION.md](./payments/MOC-PAY-002B-CONTRACT-IMPLEMENTATION.md) | Local immutable purchase contract |
| [payments/MOC-PAY-002B-TEST-EVIDENCE.md](./payments/MOC-PAY-002B-TEST-EVIDENCE.md) | Local EVM test evidence |
| [payments/MOC-PAY-002B-GAS-REPORT.md](./payments/MOC-PAY-002B-GAS-REPORT.md) | Local gas against the provisional budget |
| [payments/MOC-PAY-002B-SECURITY-FINDINGS.md](./payments/MOC-PAY-002B-SECURITY-FINDINGS.md) | Local security findings |
| [payments/MOC-PAY-002B-BACKEND-INTEGRATION-CONTRACT.md](./payments/MOC-PAY-002B-BACKEND-INTEGRATION-CONTRACT.md) | Future backend integration surface |
| [payments/MOC-PAY-002C-CONTRACT-SECURITY-AUDIT.md](./payments/MOC-PAY-002C-CONTRACT-SECURITY-AUDIT.md) | Local security audit of the purchase contract |
| [payments/MOC-PAY-002C-ECDSA-PROVENANCE.md](./payments/MOC-PAY-002C-ECDSA-PROVENANCE.md) | OpenZeppelin ECDSA provenance |
| [payments/MOC-PAY-002C-EIP712-CROSS-LANGUAGE.md](./payments/MOC-PAY-002C-EIP712-CROSS-LANGUAGE.md) | Solidity and TypeScript EIP-712 comparison |
| [payments/MOC-PAY-002C-ABI-INTERFACE.md](./payments/MOC-PAY-002C-ABI-INTERFACE.md) | Typed ABI surface for a later backend |
| [payments/MOC-PAY-002C-STATIC-ANALYSIS.md](./payments/MOC-PAY-002C-STATIC-ANALYSIS.md) | Slither and compiler findings |
| [payments/MOC-PAY-002C-INTEGRATION-READINESS.md](./payments/MOC-PAY-002C-INTEGRATION-READINESS.md) | What a later integration may assume |
| [payments/MOC-PAY-002D1-VERIFIER-ARCHITECTURE.md](./payments/MOC-PAY-002D1-VERIFIER-ARCHITECTURE.md) | Offline pure verifier for synthetic purchase evidence |
| [payments/MOC-PAY-002D1-EVIDENCE-SCHEMA.md](./payments/MOC-PAY-002D1-EVIDENCE-SCHEMA.md) | Typed receipts, logs, and verifier results |
| [payments/MOC-PAY-002D1-ADVERSARIAL-TESTS.md](./payments/MOC-PAY-002D1-ADVERSARIAL-TESTS.md) | Adversarial cases for the offline verifier |
| [payments/MOC-PAY-002D1-FINALITY-INTERFACE.md](./payments/MOC-PAY-002D1-FINALITY-INTERFACE.md) | Pure synthetic finality evaluation |
| [payments/MOC-PAY-002D1-INTEGRATION-BOUNDARIES.md](./payments/MOC-PAY-002D1-INTEGRATION-BOUNDARIES.md) | Read-only domain adapters; no revenue writes |
| [payments/MOC-PAY-002D2-PERSISTENCE-ARCHITECTURE.md](./payments/MOC-PAY-002D2-PERSISTENCE-ARCHITECTURE.md) | Isolated PostgreSQL evidence model |
| [payments/MOC-PAY-002D2-IDEMPOTENCY-CONCURRENCY.md](./payments/MOC-PAY-002D2-IDEMPOTENCY-CONCURRENCY.md) | Idempotent retries and conflict rules |
| [payments/MOC-PAY-002D3-RPC-ADAPTER-CONTRACT.md](./payments/MOC-PAY-002D3-RPC-ADAPTER-CONTRACT.md) | Mockable RPC port; no operational endpoints |
| [payments/MOC-PAY-002D3-FINALITY-POLICY.md](./payments/MOC-PAY-002D3-FINALITY-POLICY.md) | Two-source Base Sepolia finality policy |
| [payments/MOC-PAY-002D3-RECONCILIATION-PREVIEW.md](./payments/MOC-PAY-002D3-RECONCILIATION-PREVIEW.md) | Kernel-backed reconciliation preview |
| [payments/MOC-PAY-002D-INTEGRATION-TEST-EVIDENCE.md](./payments/MOC-PAY-002D-INTEGRATION-TEST-EVIDENCE.md) | Integration test commands and omissions |
| [payments/MOC-PAY-002D-REMAINING-RISKS.md](./payments/MOC-PAY-002D-REMAINING-RISKS.md) | Residual risks and CTO decisions |
| [payments/MOC-PAY-002D4-EVIDENCE-STATE-MACHINE.md](./payments/MOC-PAY-002D4-EVIDENCE-STATE-MACHINE.md) | Separated execution, finality, accounting planes |
| [payments/MOC-PAY-002D4-POSTGRESQL-CONCURRENCY.md](./payments/MOC-PAY-002D4-POSTGRESQL-CONCURRENCY.md) | Real ephemeral PostgreSQL concurrency evidence |
| [payments/MOC-PAY-002D4-FINALITY-ANCESTRY.md](./payments/MOC-PAY-002D4-FINALITY-ANCESTRY.md) | parentHash ancestry; height alone insufficient |
| [payments/MOC-PAY-002D4-ACCOUNTING-SEMANTICS.md](./payments/MOC-PAY-002D4-ACCOUNTING-SEMANTICS.md) | ADR for already-settled atomic transfers |
| [payments/MOC-PAY-002D4-RECONCILIATION-VALIDATION.md](./payments/MOC-PAY-002D4-RECONCILIATION-VALIDATION.md) | Snapshot-policy reconciliation preview rules |
| [payments/MOC-PAY-002D4-SECURITY-GATE.md](./payments/MOC-PAY-002D4-SECURITY-GATE.md) | Fail-closed controls before operational RPC |

### Domain features (PoC / evolving)

| Document | Purpose |
|----------|---------|
| [ticket-nft-system.md](./ticket-nft-system.md) | Tickets / events |
| [crowdfunding-contract-base.md](./crowdfunding-contract-base.md) | Crowdfunding on Base notes |
| [PR_CORE_SKELETON.md](./PR_CORE_SKELETON.md) | Core Protocol packages PR notes |

### Code packages

| Document | Purpose |
|----------|---------|
| [packages/README.md](../packages/README.md) | `@moc/*` Core Protocol packages |

---

## Canonical ownership (avoid duplicates)

```mermaid
flowchart LR
  HUB[docs/README Hub]
  STD[_system/STANDARDS]
  ARCH[backend-architecture]
  DM[data-model]
  SP[sprints]
  PROD[product-structure / UX]

  HUB --> STD
  HUB --> ARCH
  HUB --> DM
  HUB --> SP
  HUB --> PROD
  ARCH -->|aggregates deep dive| DM
  SP -->|implements| ARCH
  SP -->|schema from| DM
```

---

## Adding a document

Same PR must:

1. Add/update the file with full metadata  
2. Register it in this catalog (or the folder README linked here)  
3. Link at least one **Related Document** back to a hub  

See [Standards — Before creating](./_system/STANDARDS.md#before-creating-a-new-document).
