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
| Campaign, participation, evidence, reward | Existing fan-economy services. Week 2 adds a digital-promotion template: canonical public URL, one URL per campaign, retry of the same delivery, artist review with a rejection reason visible to the owning fan. Apoyar música muestra la misión antes de la cuenta Stellar. Campañas abre con la cola pendiente y registra revisor y momento. Una campaña piloto puede cerrarse a una cohorte invitada y a un cupo; la plaza se cuenta una vez por fan. `CampaignInvite` y `CampaignSeat` tienen RLS y no heredan acceso de PUBLIC, `anon` ni `authenticated`. | Week 1 campaign path, fan-economy slice, `evidenceReview`, `week2Ux`, `missionAccept`, and `pilotInvite` regressions. QA local: invitación, reintento y última plaza después de RLS | Recorrido grabado de dos actores con sesión Privy: fan invitado → acepta → envía enlace → artista aprueba o rechaza con motivo → fan ve el resultado. 360 px y teclado |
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

Si esa migración ya corrió en un entorno, la corrección va en `20261221233000_week2_pilot_invite_rls`: activa RLS en `CampaignInvite` y `CampaignSeat`, retira privilegios de PUBLIC y, si existen, de `anon` y `authenticated`. No usa `FORCE ROW LEVEL SECURITY`, así el rol dueño del backend sigue invitando y asignando plaza. En PostgreSQL local esos roles de Supabase pueden no existir; el `REVOKE` queda condicionado. En QA local, después de aplicar la corrección, el dueño `mocqa` conservó SELECT/INSERT, PUBLIC no tuvo SELECT, y el backend invitó, reintentó la misma participación y serializó la última plaza.

## Week 2 · Matriz de grabación (#11)

Recorrido a grabar en QA local (`http://localhost:3000`): fan invitado → acepta → envía enlace → artista aprueba o rechaza con motivo → fan ve el resultado.

Esta matriz separa lo visto en pantalla en esta pasada, lo cubierto por pruebas y lo que falta para el video. La demo Week 1 (`MOC_INSTAWARDS_WEEK1_DEMO`) es otro carril. El envío Stellar permanece cerrado. No hay hash Testnet nuevo de #9.

En QA local, `Ensayo Week 2` sigue `open`. Conserva participaciones verificadas y rechazadas del fan de ensayo, pero no es una campaña de invitación. Después de las pruebas de RLS no quedó ninguna campaña `invite` viva.

| Paso del recorrido | Observado en pantalla | Cubierto por pruebas | Pendiente |
|--------------------|-----------------------|----------------------|-----------|
| Entrada pública | Home en `localhost:3000` muestra el producto, **Conectar** y la demo verificada. `/dashboard/support` pide sesión: «Inicia sesión para participar y apoyar lanzamientos.» `/dashboard/campaigns` pide sesión: «Entrar a Artist Studio». | Destino de autenticación y copy ES/EN en `week2Ux` | Fan y artista de QA inician sesión Privy y conservan el destino |
| Campaña de invitación | Esta pasada no vio el alta ni la invitación: el navegador del agente no tenía sesión Privy. En base, no hay campaña `invite` lista para grabar | `pilotInvite`: alta `invite` + `seatLimit`, solo el artista invita, la cohorte no viaja al escritorio del fan | Crear campaña piloto en Campañas, invitar al fan de QA y confirmar «Quedan X de Y cupos» |
| Fan invitado acepta | Pablo ya validó el flujo de aceptación. Esta pasada no reabrió esa pantalla autenticada | `pilotInvite` y QA: el invitado ocupa una plaza; el reintento devuelve la misma participación. `missionAccept`: «Misión aceptada», foco una vez, error junto a la misión | Grabar la aceptación en Apoyar música con el fan invitado |
| Fan envía enlace | No observado en esta pasada. En base, el ensayo abierto ya tiene entregas `https://example.com/week2-approve` y `https://example.com/week2-reject` | `evidenceReview` y `pilotInvite`: URL canónica, reintento de la misma entrega, duplicado de campaña | Grabar «Evidencia enviada · En revisión» en la campaña de invitación |
| Artista aprueba o rechaza con motivo | No observado en esta pasada. En base, el ensayo abierto tiene aprobación y rechazo con motivo | `evidenceReview`: solo el artista decide; el rechazo exige motivo; un tercero no puede decidir | Grabar **Aprobar evidencia** o **Rechazar con motivo** en Campañas |
| Fan ve el resultado | No observado en esta pasada. En base, el fan de ensayo tiene misiones `verified` y `rejected` | `evidenceReview` y `pilotInvite`: el fan dueño ve «Aprobada · Recompensa pendiente» o el motivo del rechazo | Grabar el resultado en Mis misiones |
| Límites dichos en voz alta | Home sigue mostrando la demo certificada y Testnet histórico | Payout: reserva y envío público bloqueados en `payout` | Decir en el video que Privy de esta grabación, reserva y envío siguen según lo validado; el envío permanece cerrado |
| 360 px, teclado, ES/EN | No recorrido autenticado en esta pasada | Copy ES/EN y ausencia de `autoFocus` en `missionAccept` / `week2Ux` | Ensayo móvil y teclado con las dos sesiones |

Controles que el video puede mencionar si aparecen: fan no invitado fuera de la lista, reintento de la misma misión, URL duplicada, cupo agotado. Esos casos están en `pilotInvite` y `evidenceReview`; no se recorrieron en pantalla en esta pasada.
