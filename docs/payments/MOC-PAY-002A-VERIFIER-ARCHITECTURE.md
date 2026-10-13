# MOC-PAY-002A — Arquitectura del verificador

| Field | Value |
|-------|-------|
| **Purpose** | Especificar el servicio de servidor que convierte una referencia candidata en evidencia de cobro, sin ejecutar pagos ni aceptar `verified` desde el cliente. |
| **Dependencies** | [Correlation](./MOC-PAY-002A-PAYMENT-CORRELATION.md) · [Finality](./MOC-PAY-002A-FINALITY-AND-REORG.md) · [Kernel funding](../backend-architecture/README.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Domain](./MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md) · [Threat model](./MOC-PAY-002A-THREAT-MODEL.md) · [CTO decisions](./MOC-PAY-002A-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A-VERIFIER-ARCHITECTURE.md -->

El verificador no vive en el navegador. No firma, no envía transacciones y no llama a `MOCSettlement`. El simulador no puede entrar en este servicio: si `MOC_PAY_SIMULATION` está activo, el verificador se niega.

## Entrada

El cliente autenticado, con binding `VIGENTE` y `actorRef` igual al comprador, envía solo la referencia candidata: id de orden y hash de transacción. Importe, token, cadena, destinatario, `logIndex`, `funding` y `verified` en el cuerpo se rechazan. El servidor lee la orden, el snapshot y su hash.

## Validación

1. La orden está abierta y no vencida. El snapshot no se recalcula.
2. La cadena configurada es `84532`. Cualquier otra, incluida `8453`, se rechaza.
3. El token es el de la lista blanca. Hoy esa lista no está aprobada. Ver [decisiones](./MOC-PAY-002A-CTO-DECISIONS.md). El símbolo `USDC` no entra.
4. Los decimales salen de la configuración confiable del token, leída de `decimals()` en una validación previa, no del frontend. Si no coinciden con el snapshot, se rechaza.
5. El RPC es el del servidor. El cliente no elige el proveedor.

## Lectura

El servicio pide el receipt por el hash. Exige estado de ejecución exitoso. Un receipt ausente es recuperable. Un receipt con estado revertido es rechazo. De los logs se toma el evento de orden emitido por el contrato autorizado y el `Transfer` que ese evento señala. Se comparan origen, destino, importe exacto en unidades mínimas e id de orden. El destino válido es el contrato de la alternativa D, no la wallet del artista.

## Finalidad

La observación del receipt no escribe `verified`. La política de etapas está en [finalidad](./MOC-PAY-002A-FINALITY-AND-REORG.md). El servicio vuelve a leer el bloque antes de la transición económica.

## Persistencia

Cada lectura queda en un intento de verificación. La evidencia guarda cadena, hash, `logIndex`, `blockHash`, emisor, token, pagador, importe, id de orden y etapa. La unicidad de `(chainId, transactionHash, logIndex)` impide el segundo uso. El detalle de tablas candidatas está en [dominio](./MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md).

## Duplicados, reintentos y errores

| Caso | Tratamiento |
| --- | --- |
| Misma referencia, misma orden, misma evidencia ya verificada | Idempotente. No crea otro revenue. |
| Mismo log, otra orden | Rechazo por replay. |
| Receipt aún no disponible | Error recuperable. Otro intento. |
| RPC en desacuerdo con una segunda lectura del mismo `blockHash` | No se verifica. Error recuperable. |
| Importe, token, cadena o emisor distintos | Rechazo definitivo de esa evidencia. |
| Fallo de PostgreSQL antes del commit | No queda revenue ni evidencia verificada. |

## Auditoría

Cada intento guarda el código de resultado, el instante y el hash del snapshot contra el que se comparó. No guarda la URL del RPC ni cabeceras con credenciales.

## funding VERIFIED

Solo este servicio, dentro de la transacción de PostgreSQL descrita en el dominio, y solo desde el estado de finalidad suficiente, puede persistir `EconomicRevenue.fundingStatus = verified`. El navegador no tiene esa transición. `POST /api/economics/revenue` sigue escribiendo `declared`.
