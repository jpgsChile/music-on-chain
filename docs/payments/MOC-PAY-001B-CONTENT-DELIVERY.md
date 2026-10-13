# MOC-PAY-001B — Entrega de contenido

| Field | Value |
|-------|-------|
| **Purpose** | Definir cuándo un fan puede recibir el archivo comprado y separarlo de la muestra pública y del settlement a colaboradores. |
| **Dependencies** | [State machines](./MOC-PAY-001B-STATE-MACHINES.md) · [Domain](./MOC-PAY-001B-DOMAIN.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Threat model](./MOC-PAY-001B-THREAT-MODEL.md) · [CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) · [PAY-001A AS-IS](./MOC-PAY-001A-AS-IS.md) |

<!-- doc-id: payments/MOC-PAY-001B-CONTENT-DELIVERY.md -->

## Hecho observado

`TrackPlayer` pone `track.audioUrl` en `GatedAudioPlayer`. Esos archivos están bajo rutas públicas, por ejemplo `/assets/cleaver/mirrors.wav`. El límite de muestra es un temporizador en el cliente. `isOwned` sale de `localStorage`. `TrackCard` descarga un blob de texto que dice que es un mock. No hay concesión en servidor.

## Propuesta

La muestra y el archivo comprado son objetos distintos.

| | Muestra | Archivo comprado |
|--|---------|------------------|
| Cuándo | Sin orden | Orden `paid` y grant `granted` |
| Dónde vive | Puede seguir siendo un asset corto y público | Fuera del árbol público. El servidor emite una URL de vida corta o un stream autorizado |
| Quién la autoriza | Nadie, si el archivo de muestra no es el máster | `ContentAccessGrant` del `buyerActorRef` |
| Qué prueba hace falta | Ninguna de pago | Evidencia `verified` de esa orden |

El derecho que se concede es acceso al archivo de esa release para ese Actor, no la titularidad de la obra y no un `RightsClaim`. Las participaciones económicas no se leen al entregar.

El settlement hacia artistas y colaboradores no bloquea la entrega. El fan ya pagó el bruto verificado. Si un payout sigue `accrued`, el grant permanece.

## Secuencia

1. La orden pasa a `paid` en la transacción que verifica el pago. El grant nace `withheld` si el objeto aún no tiene localizador privado, o `granted` si ya se puede firmar.
2. El fan, con la misma sesión de Actor, pide la entrega.
3. El servidor comprueba grant `granted`, orden no `exception`, evidencia aún `verified`.
4. Emite una URL que vence y que nombra `grantId` y `buyerActorRef`.
5. Cada emisión se audita: `grantId`, instante, resultado. No se guarda el archivo en el log.
6. Un reintento con el mismo `orderId` emite otra URL si el grant sigue `granted`. No crea otro grant ni otro cargo.

## Revocación

| Causa | Efecto |
|-------|--------|
| Evidencia `invalidated` | Grant `revoked`. Dejan de emitirse URLs |
| Orden `exception` por descuadre | Dejan de emitirse URLs hasta cerrar la excepción a favor del pago |
| Reembolso ejecutado | Grant `revoked`. Esta causa no puede ocurrir mientras `RefundInstruction` esté bloqueada |
| Cambio de wallet del fan | Ninguno, si la sesión sigue siendo el mismo `ActorRef` |
| Settlement parcial | Ninguno |

Una copia que el fan ya descargó queda fuera del alcance de la revocación. Esta spec no afirma que el archivo no pueda copiarse después de una entrega legítima.

## Reintentos y fallos

Si el pago se verificó y la firma de la URL falla, la orden permanece `paid`, el grant `withheld` y no se cobra de nuevo. El fan reintenta la entrega. Si la verificación de cadena tuvo éxito y la transacción de base de datos falló, no hay grant: el reintento del verificador es el que crea orden `paid` y grant juntos.

El preview actual no se presenta como el máster. Mientras el máster siga en una ruta pública, el grant no protege nada. Sacar el máster del árbol público es condición de la fase que encienda la entrega, no de este documento.
