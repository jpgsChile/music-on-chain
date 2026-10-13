# MOC-PAY-001B — Modelo de amenazas

| Field | Value |
|-------|-------|
| **Purpose** | Enumerar amenazas del diseño de pago propuesto, con la mitigación que la spec exige y el riesgo que queda. |
| **Dependencies** | [PAY-001A gap analysis](./MOC-PAY-001A-GAP-ANALYSIS.md) · [State machines](./MOC-PAY-001B-STATE-MACHINES.md) · [Settlement options](./MOC-PAY-001B-SETTLEMENT-OPTIONS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Roadmap](./MOC-PAY-001B-IMPLEMENTATION-ROADMAP.md) · [Base threat model](../MOC-BASE-ONCHAIN-SETTLEMENT-THREAT-MODEL.md) · [CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-001B-THREAT-MODEL.md -->

Severidad y probabilidad describen el diseño si se implementara sin las mitigaciones, y el residual supone que la mitigación de esta tabla está en el código de una fase futura. Nada de esto está implementado ahora. El threat model de `MOCSettlement` V1 sigue siendo el documento de Base. Aquí no se repite como si el checkout ya usara ese contrato.

| Amenaza | Sev. | Impacto | Prob. | Mitigación de esta spec | Prueba necesaria | Residual |
|---------|------|---------|-------|-------------------------|------------------|----------|
| Activo distinto del anunciado | Alta | El fan entrega ETH y el libro espera USDC, o al revés | Alta en el código actual | El intent fija `tokenContract`, `decimals` y `chainId`. Un `value` nativo no verifica un intent ERC-20 | Caso de transferencia nativa rechazado. Caso USDC de otro contrato rechazado | Un token con el mismo símbolo y otro contrato, si el intent guardara solo el símbolo |
| Pago fingido | Alta | `localStorage` o un hash arbitrario conceden el archivo | Alta en el código actual | El hash del fan queda en `candidate`. Solo el verificador escribe `verified` | Petición con `funding: verified` rechazada. Grant ausente sin evidencia | Un verificador mal desplegado que confíe en el cuerpo HTTP |
| Replay de transacción | Alta | Un mismo pago cierra dos órdenes | Media | Unicidad `(chainId, txHash, logIndex)` | Segundo intent con el mismo log no crea revenue | Un log distinto que mueva el mismo valor a propósito sigue siendo otro pago, y debe caer en suspenso o fuera de banda |
| Doble settlement | Alta | Un entitlement se paga dos veces | Baja en el contrato actual por `executed[intentRef]` | Se conserva esa clave y `ENTITLEMENT_ALREADY_SETTLED`. El mock no liquida | Reintento de `settle` y reintento de la ruta | Dos entitlements distintos por un bug de snapshot duplicado |
| Precio manipulado | Alta | El cliente cobra de menos | Alta si se acepta el precio del body | El servidor calcula unidades. El body de precio se ignora | Dos peticiones con precios distintos y la misma release producen el mismo bruto | El precio de catálogo sigue en un float hasta que la orden use enteros en origen |
| Beneficiario manipulado | Alta | El reparto o la tesorería cambian a mitad de camino | Media | Snapshot inmutable. Tesorería no es un colaborador. Wallet no es `ActorRef` | Cambiar participaciones después de abrir la orden no altera el hash | La wallet de payout puede rotar antes del envío. Eso es intencional y queda en el intento una vez `submitted` |
| Sustitución de wallet | Alta | El payout va a otra dirección | Media | Destino leído de `ActorWallet` del actor del entitlement, no del body. Intent enviado no se reescribe | Body con `destinationCapability` ignorado, como ya hace `prepareSessionSettlement` | Compromiso de la sesión que ata una wallet nueva al actor antes del payout |
| Reorg | Alta | Una orden `paid` pierde el recibo | Media en ventanas cortas | `verified` exige profundidad. Después, `invalidated` abre `exception` y revoca el grant | Recibo que desaparece bajo la profundidad mínima | Un reorg más profundo que la política elegida. La profundidad es decisión CTO |
| RPC incoherente | Media | Dos nodos discrepan y uno verifica | Media | Verificación con la política de finalidad. Contradicción no resuelta deja `observed` | Forzar dos respuestas distintas y comprobar que no hay revenue | Un único RPC mentiroso durante toda la ventana |
| Caída del proveedor RPC | Media | Pagos `unknown` o entregas trabadas | Media | Timeout de settlement ya mapea a `UNKNOWN`. El cobro permanece `candidate_submitted` y se reintenta | Job de reintento sin duplicar revenue | Ventana larga en la que el fan pagó y aún no hay grant |
| Compromiso de claves | Alta | El ejecutor de la opción B mueve USDC | Baja si no hay custodia. Alta si B opera con saldo | El MVP recomendado no carga saldo de usuarios. La clave de ejecutor no se usa en PAY-001C ni PAY-002 | Ausencia de payout en esas fases | Cualquier activación de B sin control de clave |
| Reentrancy | Media | Un contrato de la opción A podría reentrar al recibir USDC | Nula mientras no exista ese contrato | No se especifica ni se despliega ese contrato aquí. Si el CTO lo autoriza, el diseño de llamada debe actualizar saldos antes de transferir y prohibir callbacks de negocio | Pruebas del contrato en una fase posterior, no en esta | Sin contrato nuevo, el residual de esta fila no aplica al checkout actual. El contrato V1 ya usa `nonReentrant` |
| Persistencia parcial | Alta | La cadena tiene el pago y la base no tiene la orden | Media | Evidencia `observed` si el commit falla. Reintento idempotente por log | Matar el proceso después del recibo y antes del commit, y comprobar un solo revenue | Una evidencia `observed` abandonada sin job |
| Entrega sin pago | Alta | El máster se sirve en claro | Alta hoy | Grant solo tras `verified`. Máster fuera de `public/` | Fetch anónimo del máster falla. Preview público no es el máster | Copia ya descargada o filtrada por otro canal |
| Acceso no autorizado | Alta | Otro Actor usa la URL | Media | URL corta atada a `buyerActorRef` y sesión vigente | Otro Actor recibe denegación | Sesión robada del comprador |
| Insolvencia o déficit | Alta | Obligaciones 2100 mayores que cualquier caja, o un payout sin saldo | Alta si se muestran como disponibles | Libro A y libro B separados. Disponible 0 sin custodia. Settlement Base ya falla con `INSUFFICIENT_BALANCE` | UI y API no llaman disponible al por pagar | En la opción A el déficit de payout no debería existir. Si el contrato se aparta del snapshot, la conciliación queda en `exception` |
| Reembolso duplicado | Alta | Dos devoluciones del mismo bruto | Baja mientras el reembolso está bloqueado | `RefundInstruction` no tiene transición de ejecución. Un futuro pago de reembolso usaría `refundId` único | Intento de ejecutar reembolso rechazado en PAY-001C a PAY-004 | Cuando se desbloquee, una carrera entre dos operadores |
| Carrera | Media | Dos verificadores, o dos aperturas de orden | Media | Unicidad del log y de la clave de idempotencia de la orden. Participaciones ya clasifican la carrera perdida en otro flujo | Dos commits concurrentes del mismo log | Órdenes distintas y legítimas del mismo fan |
| Mock en producción | Alta | Un `CONFIRMED` simulado parece dinero | Media si `MOC_ECONOMIC_DEMO=1` se cuela | Estado `simulated` distinto de `confirmed_base`. El mock no escribe asientos ni grants. `MOCK_SETTLEMENT_FORBIDDEN` fuera de test y de la bandera | Arranque con mock y una orden que no pasa a `paid` | Un operador que encienda la bandera en un entorno con usuarios |

C-BIND y el contrato Soroban certificado no son superficie de este cobro. Una amenaza que exija cambiarlos queda fuera de alcance y bloquea esa solución, no se resuelve aquí.
