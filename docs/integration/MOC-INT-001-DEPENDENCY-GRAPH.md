# MOC-INT-001 dependency graph

| Field | Value |
|-------|-------|
| **Purpose** | Show which uncommitted changes depend on which others, and which pairs must stay together. |
| **Dependencies** | [Integration plan](./MOC-INT-001-PLAN.md) · [Commit matrix](./MOC-INT-001-COMMIT-MATRIX.md) · [C-BIND/1 consumption](../C-BIND.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Plan](./MOC-INT-001-PLAN.md) · [Commit matrix](./MOC-INT-001-COMMIT-MATRIX.md) · [C-BIND/1 consumption](../C-BIND.md) · [MASP-ADR-004](../backend-architecture/adr/MASP-ADR-004-revenue-participation-independence.md) |

<!-- doc-id: integration/MOC-INT-001-DEPENDENCY-GRAPH.md -->

## Graph

```mermaid
flowchart TD
  head["HEAD 5212c35 C-BIND/1 unchanged"]
  c01["C01 economics kernel and fundingStatus"]
  c02["C02 catalog simulated sale"]
  c03["C03 Soroban outbox"]
  c04["C04 participation consent"]
  c05["C05 rights persistence"]
  c06["C06 offline export"]
  c07["C07 Artist Studio"]
  c08["C08 revoked-binding test"]
  c09["C09 governance docs"]
  head --> c01
  c01 --> c02
  c01 --> c03
  c01 --> c04
  c03 --> c04
  c04 --> c05
  c05 --> c06
  c06 --> c07
  c07 --> c08
  c08 --> c09
```

C02 does not feed C03 or C04. It sits after C01 because the catalog copy reads the kernel percent. C03 sits before C04 so a checkout that applies migrations never sees the consent migration before the outbox migrations.

## Edges that are real

| From | To | Why |
|------|----|-----|
| ActorRef and C-BIND/1 | Sessions | Already on HEAD. This diff does not change `lib/c-bind` or `lib/auth/actorSession.ts`. |
| Sessions | C08 | The new test calls `requireActorSession` and then Studio consent. |
| `shareBps` | `consent.ts` | Participation consent converts a percent to basis points before hashing. |
| `consent.ts` and `canonical.ts` | `invite.ts` | Accept stores that hash and classifies a lost race as `ALREADY_BOUND`. |
| `consent.ts` | Export | The package classifies historical participation consent. It does not create a rights title. |
| Rights tables | Studio and export | Declarations, agreements, and the package read those rows. |
| Funding column | Economics stores | `fundingStatus` null means not verified. The store writes it. |
| Outbox tables | Fan Economy publish path | Enqueue, lease, and manual recovery use `SorobanPublicationIntent`. |
| Studio route | Session test and journey tests | Those tests import the route. |
| Kernel percent | Catalog copy | The UI shows the kernel percent and says the sale is simulated. |

## Non-edges

Economics does not import sovereignty. The outbox does not import rights or C-BIND. Rights commands do not post revenue and do not settle. A wallet remains a capability. An AuthSubject is not an Actor. Confirmed outbox evidence is not a payment.

There is no compile cycle. The only ordering constraint that is not a compile edge is the migration filename order.

## Must stay together

| Set | Reason |
|-----|--------|
| `fundingStatus` column, its SQL, and the economics store | The store writes a column the migration adds. |
| Outbox intent SQL, `recoveryCount` SQL, and the processor | The second migration alters the table the first creates. |
| Participation consent columns, `consent.ts`, and `invite.ts` | Accept writes the hash the migration adds. |
| Rights models, rights SQL, and `rightsPersistence.ts` | The repository writes those tables. |
| `export.ts`, `verify.ts`, `keys.ts`, and `trust.ts` | The verifier refuses a package whose only key is the one inside it. |
| `studio.ts` and the Studio route | The route is a thin call into the studio service. |
| Spanish and English pairs in `lib/i18n.ts` | Neither locale may land alone. |

## Incompatibilities avoided

Do not commit `prisma/dev.db`. Do not commit `.env.local`, `.env.hackathon-rc.local`, or `.env.preproduction.local`. Do not edit the certified FanEconomyTrust sources; they are not in this diff. Do not treat catalog purchase as the kernel 90/10 settlement. Do not activate R2, a reauthentication threshold, or global session revocation inside any of these commits.
