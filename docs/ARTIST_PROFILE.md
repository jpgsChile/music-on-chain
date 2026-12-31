# Artist Profile System

| Field | Value |
|-------|-------|
| **Purpose** | Artist profile / channel domain notes for PoC and evolution toward Identity BC. |
| **Dependencies** | [Documentation Hub](./README.md) · [Standards](./_system/STANDARDS.md) |
| **Status** | Active |
| **Owner** | Product / Data |
| **Last Updated** | 2026-12-31 |
| **Related Documents** | [Hub](./README.md) · [C-BIND/1](./C-BIND.md) · [Verified Privy session](./MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) · [Web3 Trust-Native domain](./MOC-WEB3-TRUST-NATIVE-DOMAIN-CONVERGENCE.md) · [Data Model Identity](./data-model/01-aggregates.md) · [Architecture Identity](./backend-architecture/02-bounded-contexts.md) |

<!-- doc-id: ARTIST_PROFILE.md -->


Off-chain artist **channel** belongs to a MOC **Actor**. Wallet is an optional capability and public lookup, not identity.

```text
Privy → AuthSubject → C-BIND/1 → Actor
  ├── ArtistProfile (public channel)
  ├── ActorWallet (optional capability)
  └── MusicRelease → MusicTrack + Participation
```

Identity binding is [C-BIND/1](./C-BIND.md). **FUTURE WORK:** legal Work entity, accounting, withdrawals, multi-wallet, collaborator Actor linking after invite.

## Roles: Artist vs Fan

| Role   | Where                | Profile actions                    |
|--------|----------------------|------------------------------------|
| Artist | `/dashboard`         | Edit own profile (PUT), view own  |
| Fan    | `/fan-dashboard`, `/artist/[slug]` | Read-only view of artist profiles |

- **Artist**: Signs in with Privy. The server verifies the access token, C-BIND binds AuthSubject → Actor, and Studio uses `moc_actor_session`. Wallet header remains a capability, not identity.
- **Fan**: No profile edit. Public catalog reads use one published projection: name, slug, bio, image, and authorized public links.

## Public catalog

Marketplace (`/#marketplace`), `/artists`, and `/artist/[slug]` share `listPublicCatalog` / `getPublicArtistBySlug`.

- Identity stays `ArtistProfile.actorRef`. The public URL uses a unique stable `publicSlug`.
- **Guardado** is not **Publicado**. Autosave, wallet, `verified`, and row existence do not publish.
- The owner publishes or withdraws with `POST /api/artist/profile/publication`.
- Historical `/artist/cleaver` and `/artist/sou` stay available. A persisted profile overlays those URLs only after explicit publish and verified ownership. Duplicate cards are omitted.
- A band without releases can publish a public page.
- Publication changes are read on request (`force-dynamic`) and do not need a redeploy.

Sequence for any band: save the channel → publish the page in Mi canal → copy the URL → confirm in a private window. A draft stays private. A published page without releases can appear. The catalog does not depend on a pilot roster.

## Database schema (Prisma)

`ArtistProfile.actorRef` is the owner Actor. `wallet` is nullable unique lookup, not the identity key.

`ActorWallet` stores payment/mint capability. `MusicRelease` / `MusicTrack` / `Participation` are the music-domain core. Participation is a **revenue share**, not ownership and not a payment.

## API

- `GET/PUT /api/artist/profile` — Owner channel via `moc_actor_session`. `x-artist-wallet` is capability / lookup only.
- `POST /api/artist/profile/publication` — Owner publish or withdraw.
- `GET /api/artist/profile/[wallet]` — Public published projection by wallet lookup.
- `GET/POST /api/releases` — Releases owned by the session Actor.
- `GET /api/participations` — Revenue shares for the session Actor.

## Setup

1. `DATABASE_URL="file:./dev.db"` in `.env` (SQLite). For production use PostgreSQL.
2. `npx prisma generate && npx prisma db push`
3. Install: `npm install @prisma/client prisma` if not already in package.json.
