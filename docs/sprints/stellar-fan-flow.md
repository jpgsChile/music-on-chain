# Stellar Fan Flow integration

| Field | Value |
|-------|-------|
| **Purpose** | Record what of the Instawards Stellar fan flow is now in Music On Chain, what the automated tests cover, and what still needs a live Privy session or a Testnet send. |
| **Dependencies** | [C-BIND/1](../C-BIND.md) · [Stellar trust-native certification](../MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) · [Sprint index](./README.md) |
| **Status** | Active |
| **Owner** | Engineering |
| **Last Updated** | 2026-12-31 |
| **Related Documents** | [Hub](../README.md) · [Persistent ledger](../MOC-PERSISTENT-ECONOMIC-LEDGER-VERIFIED-ACTOR-SESSION.md) · [Privy session](../MOC-VERIFIED-PRIVY-SERVER-SESSION-HARDENING.md) |

<!-- doc-id: sprints/stellar-fan-flow.md -->

## Matrix

| Slice | In MOC | Proven by automated tests | Still open |
|-------|--------|---------------------------|------------|
| User-owned Stellar account | Session actor, SEP-53 proof, no demo database | Valid and rejected signatures, expiry, wrong chain, cross-actor, restart | A human Privy `createWallet` / `signRawHash` session |
| Provider association | Separate from cryptographic ownership. The server can query the authenticated Privy subject when `MOC_STELLAR_PRIVY_DIRECTORY=true` | Directory filters verified session subject and Privy embedded Stellar accounts. Metadata does not mark ownership verified | Live Privy session against the isolated development app |
| Account and trustline | Separate read facets. Horizon must identify the Stellar Testnet, and a configured issuer identifies the USDC trustline | Missing configuration, wrong network and issuer-specific trustline | Check the reading with the live fan wallet |
| Campaign, participation, evidence, reward | Existing fan-economy services. Week 2 adds a digital-promotion template: canonical public URL, one URL per campaign, retry of the same delivery, artist review with a rejection reason visible to the owning fan. Apoyar música muestra la misión antes de la cuenta Stellar. Campañas abre con la cola pendiente y registra revisor y momento. Una campaña piloto puede cerrarse a una cohorte invitada y a un cupo; la plaza se cuenta una vez por fan. `CampaignInvite` y `CampaignSeat` tienen RLS y no heredan acceso de PUBLIC, `anon` ni `authenticated`. Las grabaciones del 21 y 22 dic 2026 recorrieron las piloto en localhost a 360 px. La confirmación de revisión queda en la misma tarjeta. Tras decidir, la tarjeta conserva su altura y el foco pasa a la confirmación. Si la cola queda vacía, Campañas sigue abriendo en Pendientes de revisión. Enviar evidencia y Autorizar recompensa muestran Enviando… o Autorizando… desde la primera pulsación. | Week 1 campaign path, fan-economy slice, `evidenceReview`, `week2Ux`, `missionAccept`, `pilotInvite`, `reviewAction`, `reviewQueue`, `authorizeRewardAction` and `missionOrder`. QA local: invitación, reintento y última plaza después de RLS | Verificar con Privy a 360 px, después de esta pasada: Enviar evidencia, doble pulsación en la misma posición, foco del artista y del fan tras recargar |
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

Grabación, 21 dic 2026, `localhost:3000`, archivo `2026-12-21 23-09-03.mp4`:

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

Pruebas de esa pasada:

- `reviewAction` y `reviewQueue`: dos entregas consecutivas con respuesta rápida y con respuesta lenta. En ambos casos, dos pulsaciones en la misma posición generan un solo POST y dejan intacta la segunda entrega.
- `evidenceSubmit`: si la evidencia se guarda y falla la recarga, se conserva la confirmación.
- `authorizeRewardAction`: una sola autorización ante doble pulsación; si se guarda y falla la recarga, se conserva la confirmación.

Grabación, 22 dic 2026, `localhost:3000`, 360 px, archivo `2026-12-22 00-09-51.mp4`:

- Entró con sesión Privy de artista y de fan. El primer intento de artista mostró un fallo de autenticación y el reintento abrió Campañas. El recorrido usó el ancho 360 px y copy en español.
- La cola mostró `Piloto · Aprobar 2` / «Comparte el lanzamiento piloto 2» y `Piloto · Rechazar 2` / «Comparte la historia piloto 2».
- Al aprobar la primera tarjeta, Aprobar y Rechazar mostraron «Guardando decisión». La confirmación quedó en la misma tarjeta: «Aprobada · Recompensa pendiente». La segunda entrega siguió pendiente, con Aprobar y Rechazar. El puntero permaneció en la tarjeta decidida.
- El rechazo de la segunda tarjeta se escribió con teclado: «rechazo QA». Tras «Guardando decisión», la misma tarjeta mostró «Evidencia rechazada» y «Motivo del rechazo: rechazo QA».
- Al cerrarse el formulario de rechazo, la tarjeta se acortó y el alta de campaña subió junto al puntero.
- Mis misiones listó primero «Comparte el lanzamiento piloto 2» y «Comparte el lanzamiento piloto» como «Aprobada · Recompensa pendiente», después las misiones ya autorizadas de Ensayo, y luego «Comparte la historia piloto 2» con el motivo completo «rechazo QA».
- El fan recorrió recompensas y la cuenta Stellar. El envío siguió cerrado: «La cuenta es tuya. Music On Chain no custodia las llaves ni envía pagos en esta etapa.»
- El artista recargó Campañas. Tras «Cargando…», la cola pendiente ya no estaba y la página abrió en el alta de campaña y el detalle de Ensayo Week 2.
- Autorizó `Piloto · Aprobar`: el botón mostró «Autorizando…» y la misma tarjeta quedó «Recompensa autorizada». Recompensas autorizadas pasó de 0 a 1. Después autorizó `Piloto · Aprobar 2` y la confirmación también quedó en esa tarjeta.
- Enviar evidencia no se volvió a pulsar: las dos entregas nuevas ya estaban en revisión. La doble pulsación en la misma posición no se vio con claridad. La recarga del fan no quedó registrada.

QA local después de esa grabación, sin tocar el ensayo anterior:

- `Piloto · Aprobar`: `verified`, recompensa autorizada. `Piloto · Rechazar`: `rejected`, motivo «no fue posible abrir la evidencia».
- `Piloto · Aprobar 2`: `verified`, recompensa autorizada. `Piloto · Rechazar 2`: `rejected`, motivo «rechazo QA».
- `Ensayo Week 2` sigue `open`.

Correcciones de esta pasada, a partir de la grabación del 22 dic:

- La tarjeta decidida conserva la altura que tenía pendiente, para que Crear campaña no suba bajo el puntero.
- Tras guardar, el foco pasa a la confirmación de esa tarjeta.
- Campañas muestra Pendientes de revisión aunque la cola esté vacía, con «No hay evidencias pendientes», y al quedar lista desplaza esa sección a la vista.

Estado de partida del último recorrido Privy en QA local, con las piloto anteriores conservadas:

- `Piloto · Aprobar 3`: invitación, cupo 1, misión «Comparte el lanzamiento piloto 3», entrega `https://example.com/week2-piloto-aprobar-3`, estado `evidence-submitted`.
- `Piloto · Rechazar 3`: invitación, cupo 1, misión «Comparte la historia piloto 3», entrega `https://example.com/week2-piloto-rechazar-3`, estado `evidence-submitted`.
- `Piloto · Enviar 3`: invitación, cupo 1, misión «Comparte el ensayo de envío 3», participación aceptada, sin evidencia todavía.

Validación final de Pablo, 22 dic 2026, QA local con Privy a 360 px sobre `ef5ad06`. Pablo confirmó **PASS** para los tres pasos:

| Caso | Resultado |
|------|-----------|
| Artista · Piloto · Aprobar 3 | **PASS**. La doble pulsación dejó una sola decisión. La confirmación recibió el foco en la misma tarjeta y Piloto · Rechazar 3 siguió pendiente. |
| Artista · Piloto · Rechazar 3 | **PASS**. Rechazo con motivo por teclado, sin salto del alta de campaña. Tras recargar, Pendientes de revisión mostró «No hay evidencias pendientes». |
| Fan · Piloto · Enviar 3 | **PASS**. Mostró «Enviando…» y luego «Evidencia enviada · En revisión». Tras recargar, conservó el estado sin volver a mover el foco a la misión. |

| Paso del recorrido | Observado en pantalla | Cubierto por pruebas | Pendiente |
|--------------------|-----------------------|----------------------|-----------|
| Entrada pública | Las grabaciones entran con sesión Privy de artista y de fan en `localhost:3000`. Esta pasada del agente vio otra vez el muro **Conectar** | Destino de autenticación y copy ES/EN en `week2Ux` | Nada para el muro de sesión |
| Campaña de invitación | Campañas autenticada: las piloto 2 con «Solo invitados», cupo 1 y plaza 1/1 al cierre | `pilotInvite`: alta `invite` + `seatLimit`, solo el artista invita, la cohorte no viaja al escritorio del fan | Cerrado con el recorrido de las piloto 3 |
| Fan invitado acepta | El 21 dic el fan vio «Quedan 1 de 1 cupos», pulsó Participar y la misión quedó «Misión aceptada» con el formulario de evidencia | `pilotInvite` y QA: el invitado ocupa una plaza; el reintento devuelve la misma participación. `missionAccept`: «Misión aceptada», foco una vez, error junto a la misión | Nada de la aceptación ya validada |
| Fan envía enlace | El 21 dic envió un enlace distinto por piloto y vio «Evidencia enviada · En revisión». El 22 dic las entregas 2 ya estaban en revisión | `evidenceReview` y `pilotInvite`: URL canónica, reintento de la misma entrega, duplicado de campaña. `evidenceSubmit`: «Enviando…», bloqueo y recarga fallida | PASS de Pablo en Piloto · Enviar 3 a 360 px |
| Artista aprueba o rechaza con motivo | El 22 dic aprobó el lanzamiento 2 y rechazó la historia 2 con «rechazo QA». «Guardando decisión» y la confirmación quedaron en la misma tarjeta. Tras el último rechazo, Crear campaña subió junto al puntero | `evidenceReview`: solo el artista decide; el rechazo exige motivo. `reviewAction` y `reviewQueue`: respuesta rápida y lenta, dos pulsaciones en la misma posición, un solo POST, segunda entrega intacta, confirmación en la misma tarjeta. `week2Ux`: la tarjeta decidida conserva altura y el foco pasa a la confirmación | PASS de Pablo en Piloto · Aprobar 3 y Piloto · Rechazar 3 a 360 px |
| Fan ve el resultado | El 22 dic Mis misiones mostró primero las aprobaciones recientes y el motivo completo «rechazo QA» | `evidenceReview` y `pilotInvite`: el fan dueño ve aprobación o motivo. `missionOrder`: trabajo actual primero; la misión recién aceptada queda arriba | Orden observado en la grabación y recarga del fan confirmada por Pablo |
| Autorizar recompensa | El 22 dic «Autorizando…» y «Recompensa autorizada» quedaron en la misma tarjeta, también en `Piloto · Aprobar 2` | `authorizeRewardAction`: «Autorizando…», un solo envío y recarga fallida con **Actualizar estado** | Nada de la autorización ya vista en esta grabación |
| Límites dichos en voz alta | Home sigue mostrando la demo certificada y Testnet histórico. Las grabaciones autorizaron recompensas; no enviaron Stellar | Payout: reserva y envío público bloqueados en `payout` | Decir en el video que el envío permanece cerrado |
| 360 px, teclado, ES/EN | El 22 dic el recorrido fue a 360 px, en español. El motivo de rechazo se escribió con teclado. Tras recargar, Campañas abrió en Crear campaña | Copy ES/EN y ausencia de `autoFocus` en `missionAccept` / `week2Ux`. Campañas conserva Pendientes de revisión aunque la cola esté vacía | PASS en español a 360 px confirmado por Pablo. Copy EN cubierto por pruebas |

Controles que el video puede mencionar si aparecen: fan no invitado fuera de la lista, reintento de la misma misión, URL duplicada, cupo agotado. Esos casos están en `pilotInvite` y `evidenceReview`; no se recorrieron en pantalla en estas grabaciones.

## Week 3 · Alta, invitación e identificador (#35)

El artista crea la campaña, ve «Campaña creada» y el foco pasa a esa tarjeta. Si la campaña es cerrada, la siguiente acción es invitar a un fan; si está abierta, crear la primera misión. Una segunda pulsación no crea otra campaña. Si el alta se guarda y falla la recarga, la confirmación permanece y **Actualizar estado** no vuelve a crear.

El campo de invitación tiene etiqueta y ayuda. El fan copia su identificador en Apoyar música. El servidor rechaza correo, cuenta, identificador incompleto e identificador inexistente. La plaza se ocupa al aceptar la misión.

La tarjeta aclara que los cupos son por campaña y que cada fan participa en una misión. Si el cupo está agotado, **Cupo agotado** queda junto a Invitar fan. El servidor distingue invitación nueva, invitación ya registrada y fan que ya ocupa plaza. En ese último caso la tarjeta muestra «Este fan ya participa en esta campaña» y conserva la plaza y las participaciones existentes. Invitar fan envía solo el formulario de invitación.

QA local de escritura, 26 dic 2026: `Piloto · Aprobar` conserva un cupo, la participación verificada de la primera misión y la segunda misión vacía. Reinvitar al fan sentado devuelve `already_participating` y no abre la segunda misión. Una campaña nueva con cupo libre devuelve `invited`, luego `already_invited`, el fan ve la misión y la plaza se ocupa al aceptar. El recorrido autenticado a 360 px sigue pendiente de login Privy en el navegador de esta pasada.

QA local de escritura, 26 dic 2026, Postgres en `127.0.0.1:55471`: alta con campañas previas, rechazo de correo, cuenta, identificador incompleto e inexistente, fan invitado ve y acepta, fan no invitado queda fuera, la plaza se ocupa al aceptar. `localhost:3000` sirve este árbol. El recorrido autenticado a 360 px y escritorio sigue pendiente de login Privy.

### FAN1 (#34)

Fan Economy lista una misión abierta `fan-accept` solo si el fan no es el artista, no tiene ya esa participación y, en campaña `invite`, tiene invitación con el mismo ActorRef y aún no ocupa plaza.

La comprobación autenticada en producción sigue pendiente: este entorno no tiene sesión QA. Lectura sin sesión el 26 dic 2026: Inicio 200, `GET /api/identity/session` 401, `GET /api/fan-economy` 401, SHA productivo `ce32cee`. #34 permanece abierto.

Los fixtures de `fan1Listing` reproducen el listado: un fan con participaciones previas ve FAN1 si está invitado con su ActorRef; un correo guardado como invitación no abre la misión para el ActorRef real. Ese desajuste es un defecto del mismo flujo de invitación y queda cubierto por la validación de #35. Antes de esa validación, el alta de invitación aceptaba cualquier texto no vacío. La correlación con la fila productiva de FAN1 sigue pendiente.

## Week 3 · Orden de Misiones disponibles

Apoyar música ordena **Misiones disponibles** con el `accessMode` y el cupo que ya devuelve el servidor. Primero van las campañas `invite` con cupo restante, después las campañas abiertas, y al final las que tienen cupo agotado. Dentro de cada grupo se conserva el orden por fecha del servidor. Las reglas de elegibilidad y el orden de **Mis misiones** no cambian. El ajuste queda en el listado del fan. `missionOrder` cubre el caso de «Primer QA Week3» delante de misiones abiertas anteriores y las agotadas al final.

QA local, 28 dic 2026: el fan invitado de `QA · Instawards Week 3` ya tiene «Primer QA Week3» en **Mis misiones** (`evidence-submitted`). En **Misiones disponibles** de ese fan quedan misiones abiertas de `Ensayo Week 2` y, al final, las de `Piloto · Aprobar` con cupo agotado. El recorrido autenticado a 360 px sigue pendiente de login Privy en el navegador de esta pasada.
