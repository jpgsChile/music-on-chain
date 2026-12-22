# Stellar Fan Flow integration

| Field | Value |
|-------|-------|
| **Purpose** | Record what of the Instawards Stellar fan flow is now in Music On Chain, what the automated tests cover, and what still needs a live Privy session or a Testnet send. |
| **Dependencies** | [C-BIND/1](../C-BIND.md) · [Stellar trust-native certification](../MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) · [Sprint index](./README.md) |
| **Status** | Active |
| **Owner** | Engineering |
| **Last Updated** | 2026-12-21 |
| **Related Documents** | [Hub](../README.md) · [Persistent ledger](../MOC-PERSISTENT-ECONOMIC-LEDGER-VERIFIED-ACTOR-SESSION.md) · [Privy session](../MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) |

<!-- doc-id: sprints/stellar-fan-flow.md -->

## Matrix

| Slice | In MOC | Proven by automated tests | Still open |
|-------|--------|---------------------------|------------|
| User-owned Stellar account | Session actor, SEP-53 proof, no demo database | Valid and rejected signatures, expiry, wrong chain, cross-actor, restart | A human Privy `createWallet` / `signRawHash` session |
| Provider association | Separate from cryptographic ownership. The server can query the authenticated Privy subject when `MOC_STELLAR_PRIVY_DIRECTORY=true` | Directory filters verified session subject and Privy embedded Stellar accounts. Metadata does not mark ownership verified | Live Privy session against the isolated development app |
| Account and trustline | Separate read facets. Horizon must identify the Stellar Testnet, and a configured issuer identifies the USDC trustline | Missing configuration, wrong network and issuer-specific trustline | Check the reading with the live fan wallet |
| Campaign, participation, evidence, reward | Existing fan-economy services. Week 2 adds a digital-promotion template: canonical public URL, one URL per campaign, retry of the same delivery, artist review with a rejection reason visible to the owning fan. Apoyar música muestra la misión antes de la cuenta Stellar. Campañas abre con la cola pendiente y registra revisor y momento. Una campaña piloto puede cerrarse a una cohorte invitada y a un cupo; la plaza se cuenta una vez por fan. | Week 1 campaign path, fan-economy slice, `evidenceReview`, `week2Ux`, and `pilotInvite` regressions | Recorrido de dos actores a 360 px con sesión Privy real |
| Payout reservation | Atomic `reservedUnits` on the same reward row as Apoyar música. The product rejects new reservations while submission is closed | Idempotency, concurrency with local support, cross-actor, restart. Direct Soroban writes are blocked when the reward has a pending reservation | Coordinate reservations with the Soroban write lifecycle before enabling public requests |
| Stellar submission and reconciliation | Persistent intent stays `NOT_SUBMITTED`. Historical Testnet evidence is a different lane | Submission command rejected. Reconciliation does not read chain evidence | An authorization to submit, then a Testnet execution |

## Week 2 · URL de promoción digital

La plantilla `digital-promotion` valida el enlace en el servidor y no descarga la publicación. El revisor humano comprueba que el post sea público y cumpla la misión.

Regla de equivalencia (`canonicalizeEvidenceUrl`):

- recorta espacios y exige `http` o `https` con host
- pasa esquema y host a minúsculas y quita el puerto por defecto
- elimina el fragmento
- elimina parámetros de seguimiento `utm_*`, `fbclid`, `gclid`, `dclid`, `msclkid`, `mc_cid`, `mc_eid`, `igshid` y `si`
- conserva path y el resto de query; ordena las claves restantes
- quita la barra final salvo en la raíz

Dos entregas son la misma URL canónica dentro de una campaña. Un reintento de la misma entrega recupera el registro existente, también después de aprobar o rechazar, sin cambiar la decisión. Las misiones anteriores siguen aceptando el statement legado. El rechazo exige motivo junto al campo de esa entrega y no autoriza recompensa. El fan pega el enlace público y ve «Evidencia enviada · En revisión». El artista aprueba la evidencia o rechaza con motivo. Si la evidencia se aprueba y aún no hay recompensa, el copy es «Aprobada · Recompensa pendiente»; la autorización sigue siendo un paso aparte y entonces dice «Recompensa autorizada». La decisión persistida muestra revisor y momento. En Campañas, el alta muestra el presupuesto total con USDC y explica que es el límite para autorizar recompensas dentro de MOC; la misión y el resumen usan el activo registrado de esa campaña, por ejemplo 20 USDC o 5 USDC. Prisma 7.4.0 declara el mismo índice único parcial con `partialIndexes`. La migración `20261221120000_week2_evidence_review` es aditiva. Esta pasada de experiencia no añade esquema.

Artist Studio, Base settlement, navigation, and the ES/EN selector stay as they are. This experience pass does not apply a new migration.

## Week 2 · Invitación y cupo del piloto

Una campaña abierta conserva el alta `fan-accept` anterior. Una campaña piloto se crea con `accessMode` `invite` y `seatLimit`. El artista de esa campaña invita actores; la lista no viaja al escritorio del fan.

El servidor aplica la misma regla al listar misiones y al aceptar por ID. Un fan invitado ocupa una plaza por campaña. El reintento de la misma misión devuelve la participación existente. Un segundo intento desde otra misión de esa campaña no consume otra plaza. Dos fans invitados que piden la última plaza se serializan con `SELECT … FOR UPDATE` sobre la campaña; solo uno entra y el otro recibe cupo agotado. El fan invitado ve «Quedan X de Y cupos» o «Cupo agotado» con el conteo del servidor. La estimación del artista usa el presupuesto y la recompensa máxima más baja, en el mismo activo, y no suma plazas entre misiones.

La migración `20261221230000_week2_pilot_invite` es aditiva: las campañas existentes quedan `open`. La evidencia y la revisión de #15 siguen iguales después de aceptar la misión piloto.
