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
| Campaign, participation, evidence, reward | Existing fan-economy services. Week 2 adds a digital-promotion template: canonical public URL, one URL per campaign, retry of the same delivery, artist review with a rejection reason visible to the owning fan. Apoyar música muestra la misión antes de la cuenta Stellar. Campañas abre con la cola pendiente y registra revisor y momento. Una campaña piloto puede cerrarse a una cohorte invitada y a un cupo; la plaza se cuenta una vez por fan. `CampaignInvite` y `CampaignSeat` tienen RLS y no heredan acceso de PUBLIC, `anon` ni `authenticated`. La grabación del 21 dic 2026 recorrió las dos piloto en localhost. La confirmación de revisión queda en la misma tarjeta. Enviar evidencia y Autorizar recompensa muestran Enviando… o Autorizando… desde la primera pulsación. En QA local hay dos entregas nuevas pendientes: `Piloto · Aprobar 2` y `Piloto · Rechazar 2`. | Week 1 campaign path, fan-economy slice, `evidenceReview`, `week2Ux`, `missionAccept`, `pilotInvite`, `reviewAction`, `reviewQueue`, `authorizeRewardAction` and `missionOrder`. QA local: invitación, reintento y última plaza después de RLS | Verificar con Privy a 360 px: cola con dos entregas, doble pulsación, Enviar evidencia, Autorizar recompensa, orden de Mis misiones y foco tras recargar |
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

Esta matriz separa lo visto en pantalla, lo cubierto por pruebas y lo que falta para el video. La demo Week 1 (`MOC_INSTAWARDS_WEEK1_DEMO`) es otro carril. El envío Stellar permanece cerrado. No hay hash Testnet nuevo de #9.

Grabación de Pablo, 21 dic 2026, `localhost:3000`, archivo `2026-12-21 23-09-03.mp4`:

- El fan de QA vio «Quedan 1 de 1 cupos», aceptó las dos piloto y envió un enlace distinto por campaña. «Comparte el lanzamiento piloto» recibió `https://instragram.com/`. «Comparte la historia piloto» recibió `https://otrolinkvalido.com/`. Ambas quedaron «Evidencia enviada · En revisión».
- Mis misiones listó primero las misiones antiguas de `Ensayo Week 2`. Las entregas piloto quedaron más abajo.
- En Campañas, la cola pendiente mostró varias entregas. Tras decidir, la tarjeta restante perdió el encabezado o la página saltó al detalle de campaña. El campo de motivo también recortó el título de la tarjeta.
- El artista aprobó el piloto de lanzamiento y rechazó el de historia con el motivo «no fue posible abrir la evidencia». El fan vio «Aprobada · Recompensa pendiente» y ese motivo completo.
- En la misma sesión el artista también revisó entregas de `Ensayo Week 2` y autorizó recompensas ya aprobadas. El envío Stellar siguió cerrado.
- Después de esa grabación, en QA local las dos piloto quedaron decididas: una `verified` y otra `rejected`. `Ensayo Week 2` sigue `open`.

Correcciones en esta pasada, a partir de esa grabación:

- La primera pulsación de Aprobar o Rechazar toma el bloqueo al instante, desactiva el resto de decisiones y muestra «Guardando decisión» / «Saving decision».
- La confirmación queda en la misma tarjeta en cuanto se guarda, antes de recargar. Esa tarjeta deja de ser una acción, así otra entrega no queda bajo el puntero justo después de guardar.
- Enviar evidencia muestra «Enviando…» desde la primera pulsación y bloquea la repetición. El resultado queda junto a la acción. Si se guardó y falló la recarga, se conserva «Evidencia guardada» y **Actualizar estado**.
- Autorizar recompensa muestra «Autorizando…» desde la primera pulsación y bloquea la repetición. El resultado queda junto a la acción. Si se guardó y falló la recarga, se conserva «Recompensa autorizada» y **Actualizar estado**.
- Mis misiones ordena: misión recién aceptada, activas, en revisión, verificadas y rechazadas; dentro de cada grupo, la más nueva primero.

Pruebas de esta pasada:

- `reviewAction` y `reviewQueue`: dos entregas consecutivas con respuesta rápida y con respuesta lenta. En ambos casos, dos pulsaciones en la misma posición generan un solo POST y dejan intacta la segunda entrega.
- `evidenceSubmit`: si la evidencia se guarda y falla la recarga, se conserva la confirmación.
- `authorizeRewardAction`: una sola autorización ante doble pulsación; si se guarda y falla la recarga, se conserva la confirmación.
- Esta pasada del agente no recorrió Campañas ni Apoyar música con sesión Privy.

QA local después de esta pasada, sin tocar el ensayo anterior:

- `Piloto · Aprobar` sigue `verified`. `Piloto · Rechazar` sigue `rejected`. `Ensayo Week 2` sigue `open`.
- `Piloto · Aprobar 2`: invitación, cupo 1, misión «Comparte el lanzamiento piloto 2», entrega `https://example.com/week2-piloto-aprobar-2`, estado `evidence-submitted`.
- `Piloto · Rechazar 2`: invitación, cupo 1, misión «Comparte la historia piloto 2», entrega `https://example.com/week2-piloto-rechazar-2`, estado `evidence-submitted`.

| Paso del recorrido | Observado en pantalla | Cubierto por pruebas | Pendiente |
|--------------------|-----------------------|----------------------|-----------|
| Entrada pública | La grabación entra con sesión Privy de artista y de fan en `localhost:3000`. Esta pasada del agente vio otra vez el muro **Conectar** | Destino de autenticación y copy ES/EN en `week2Ux` | Nada para el muro de sesión |
| Campaña de invitación | Campañas autenticada: `Piloto · Aprobar` y `Piloto · Rechazar` con «Solo invitados», cupo 1 y plaza 1/1 al cierre | `pilotInvite`: alta `invite` + `seatLimit`, solo el artista invita, la cohorte no viaja al escritorio del fan | Con Privy, confirmar `Piloto · Aprobar 2` y `Piloto · Rechazar 2` |
| Fan invitado acepta | El fan vio «Quedan 1 de 1 cupos», pulsó Participar y «Comparte el lanzamiento piloto» quedó «Misión aceptada» con el formulario de evidencia | `pilotInvite` y QA: el invitado ocupa una plaza; el reintento devuelve la misma participación. `missionAccept`: «Misión aceptada», foco una vez, error junto a la misión | Nada de la aceptación ya validada |
| Fan envía enlace | Envió un enlace distinto por piloto y vio «Evidencia enviada · En revisión». Las dos entregas nuevas ya están en revisión en QA | `evidenceReview` y `pilotInvite`: URL canónica, reintento de la misma entrega, duplicado de campaña. `evidenceSubmit`: «Enviando…», bloqueo y recarga fallida | Con Privy, pulsar Enviar evidencia y ver «Enviando…» y el resultado junto a la acción |
| Artista aprueba o rechaza con motivo | Aprobó el lanzamiento piloto y rechazó la historia piloto con «no fue posible abrir la evidencia». En la grabación, la primera pulsación no tenía bloqueo visible y la cola se desplazó | `evidenceReview`: solo el artista decide; el rechazo exige motivo. `reviewAction` y `reviewQueue`: respuesta rápida y lenta, dos pulsaciones en la misma posición, un solo POST, segunda entrega intacta, confirmación en la misma tarjeta | Con Privy a 360 px: dos entregas nuevas, doble pulsación y confirmación en la tarjeta |
| Fan ve el resultado | Mis misiones mostró «Aprobada · Recompensa pendiente» y el motivo «no fue posible abrir la evidencia». El orden puso primero el historial de Ensayo | `evidenceReview` y `pilotInvite`: el fan dueño ve aprobación o motivo. `missionOrder`: trabajo actual primero; la misión recién aceptada queda arriba | Con Privy, confirmar el orden de Mis misiones |
| Autorizar recompensa | La grabación autorizó recompensas ya aprobadas | `authorizeRewardAction`: «Autorizando…», un solo envío y recarga fallida con **Actualizar estado** | Con Privy, autorizar y ver el resultado junto a la acción |
| Límites dichos en voz alta | Home sigue mostrando la demo certificada y Testnet histórico. La grabación autorizó recompensas; no envió Stellar | Payout: reserva y envío público bloqueados en `payout` | Decir en el video que el envío permanece cerrado |
| 360 px, teclado, ES/EN | La grabación fue en escritorio. Copy en español | Copy ES/EN y ausencia de `autoFocus` en `missionAccept` / `week2Ux` | Con Privy a 360 px: teclado, foco tras recargar, orden de Mis misiones y cola del artista |

Controles que el video puede mencionar si aparecen: fan no invitado fuera de la lista, reintento de la misma misión, URL duplicada, cupo agotado. Esos casos están en `pilotInvite` y `evidenceReview`; no se recorrieron en pantalla en esta grabación.
