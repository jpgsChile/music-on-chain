# MOC-PILOT-002C — Generic Artist Studio architectural directive

| Field | Value |
|-------|-------|
| **Purpose** | Binding design constraints for the generic Artist Studio MVP. CLEAVER is the first real ArtistProfile validation case, not a product dependency. |
| **Dependencies** | [Executive decision](./MOC-PILOT-002C-EXECUTIVE-DECISION.md) · [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md) · [Media data model](./MOC-PILOT-002C-MEDIA-DATA-MODEL.md) · [C-BIND](../C-BIND.md) |
| **Status** | Active — design constraint; D1–D5/D7 approved; **D6-G1…G3 ACCEPTED**; G4-A audit done; G4-B not authorized |
| **Owner** | Principal Software Architect |
| **Last Updated** | 2026-11-04 |
| **Related Documents** | [UX-001 containment](./MOC-PILOT-002C-UX001-CONTAINMENT.md) · [D6 plan](./MOC-PILOT-002C-D6-IMPLEMENTATION-PLAN.md) · [First real band pilot](../MOC-FIRST-REAL-BAND-PILOT.md) · [Hub](../README.md) |

<!-- doc-id: pilot/MOC-PILOT-002C-GENERIC-ARTIST-STUDIO-DIRECTIVE.md -->

## Product definition

Music On Chain builds a **generic** Artist Studio MVP that works **indistinctly** for bands and solo artists.

- **CLEAVER** is the first **real `ArtistProfile`** used for validation.
- That profile is administered by an **authorized `Actor`** (a real person with explicit rights) — not by inventing an exclusive or fictitious “CLEAVER Actor”.
- Additional artists or bands follow the **same** path.
- CLEAVER is **not** a functional, technical, or data dependency of the MVP.

This document records invariants for later implementation. It does **not** authorize onboarding, Prisma models, migrations, Studio feature work, payment activation, or C-BIND/1 changes.

## Identity model (Actor vs ArtistProfile)

| Concept | Role |
| --- | --- |
| `ActorRef` | Identity of the Actor (person/session). Not necessarily the public brand of a band. |
| `ArtistProfile` | Administered artistic profile (band or soloist). CLEAVER is one instance among many. |
| Authorization | An Actor administers a profile only under **explicit** permissions. |

**Withdrawn formulation:** “pilot as solo Actor CLEAVER” / create a CLEAVER-only Actor. Incorrect and incompatible with a generic MVP.

## Invariants

1. No business rule depends on CLEAVER’s name, slug, wallet, or any CLEAVER-specific identifier.
2. Onboarding is reusable for any band or solo artist — same product behavior.
3. `ActorRef` represents Actor identity, not necessarily a band’s public identity.
4. `ArtistProfile` represents the administered artistic profile.
5. One person may participate in multiple artistic profiles under explicit permissions (participation model).
6. Collaborators, rights, and participation relationships persist and isolate per artistic context.
7. CLEAVER / The SOU fixtures must not be used as real operational data.
8. Adding a second artist must not require code changes or artist-specific configuration.
9. A band is not assumed to be a shared wallet.
10. Remain conceptually compatible with a future Fan experience on Stellar / Soroban.
11. **Multi-administrator** access to one `ArtistProfile` is an **evolutionary** capability — **not** MVP default unless the CTO later approves it. MVP assumes a single authorized administrator Actor per profile unless that decision changes.

## Media (D1-B)

- Durable private object storage is required for the MVP.
- **Approved primary provider:** Cloudflare R2 Standard.
- Domain code must use a storage **port/adapter**; do not couple domain types to Cloudflare SDKs.
- Masters are never exposed via permanent public URLs; playback uses short-lived grants.
- Planning packet: [R2 architecture](./MOC-PILOT-002C-R2-ARCHITECTURE.md). Implementation waits on **D6**.

## Publish (D3)

- Releases may be saved as **DRAFT**.
- **PUBLISHED** requires validated registered consents (and media readiness per publish policy).
- Persisting a row in PostgreSQL alone must never imply published.

## Checkout and deposits (D5)

- Live checkout remains fail-closed (`LIVE_SUBMISSION_BUILD_LOCKED`).
- Commercial USDC deposits remain fail-closed (UX-001 policy).
- Neither unlocks via this directive or via D1-B media work.

## Fan Experience (D4)

- Fan Experience is **out of scope** for the Artist Studio media implementation sprint.

## Future acceptance (not executed now)

Two independent artists must be able to:

- Authenticate
- Configure their respective profiles
- Create releases
- Administer their own data
- Keep permission isolation

…without artist-specific code or configuration.

**Do not run this E2E until a CTO-authorized implementation cycle.**

## Non-goals (until CTO approval)

- Multi-artist / multi-admin onboarding implementation
- New Prisma models or migrations
- C-BIND/1 changes
- Base contract changes
- Stellar / Soroban changes
- Payment or commercial deposit activation
- CLEAVER-exclusive Actor or schema
