# MOC-PAY-002A — Finalidad y reorganizaciones

| Field | Value |
|-------|-------|
| **Purpose** | Distinguir las etapas de una transacción en Base y proponer cuál puede habilitar `verified`, sin inventar una profundidad de bloques. |
| **Dependencies** | [Verifier](./MOC-PAY-002A-VERIFIER-ARCHITECTURE.md) · [PAY-001B CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Threat model](./MOC-PAY-002A-THREAT-MODEL.md) · [CTO decisions](./MOC-PAY-002A-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A-FINALITY-AND-REORG.md -->

## Hecho de Base

Fuente: [Transaction Finality](https://docs.base.org/specifications/transactions/transaction-finality), consultada el 2026-10-13. Base separa la finalidad de un movimiento dentro de L2 de la de un retiro hacia Ethereum L1.

Para un USDC que permanece en Base, la documentación publica cuatro etapas, no un número de bloques L2 elegido por MOC:

| Etapa publicada | Qué afirma Base | Reloj publicado por Base |
| --- | --- | --- |
| Inclusión en flashblock | Preconfirmación del secuenciador. Reorg observado en menos del 0,001 % de los casos. | Unos 200 ms |
| Inclusión en bloque L2 | El secuenciador construyó el bloque. Un solo bloque L2 reorganizado en su historia publicada. | Unos 2 s |
| Inclusión del batch en L1 | El batch que contiene la transacción se publicó en Ethereum. Base dice que no ha habido reorg de bloques L2 ya batcheados, y que un reorg típico de L1 no reescribe esos bloques: el batch se puede reenviar. | Unos 2 min |
| Finalidad del batch en L1 | El batch es más antiguo que 2 épocas de Ethereum, 64 bloques L1. Base lo equipara a la irreversibilidad práctica de un bloque finalizado en Ethereum. | Unos 20 min |

Esos relojes son de la documentación de Base. No son una profundidad que este diseño autorice a copiar como `sleep` ni como `N` confirmaciones L2.

Los retiros L2 hacia L1 esperan la ventana del dispute game: 5 días con una prueba, o 1 día si hay prueba TEE y prueba ZK. Un desafío inválida el retiro, no reorganiza Base. Esa ventana no aplica a un `Transfer` de USDC que no sale de Base.

## Etapas de MOC

Nombres nuevos. No se aliasan a `SIMULATED_PAYMENT_*`.

| Etapa MOC | Significado |
| --- | --- |
| Enviada | El cliente afirma un hash. No es una observación. |
| Observada | El RPC del servidor devolvió un receipt que aún no está en la etapa elegida. |
| Incluida | Hay receipt exitoso en un bloque L2. Sigue sin ser `verified`. |
| Finalidad suficiente | El bloque está en la etapa de Base que el CTO haya cerrado. |
| Invalidada | La evidencia desapareció o su `blockHash`, `logIndex` o contenido cambió antes de `verified`. |

## Recomendación

**Recomendación, no decisión:** la transición a `verified` espera la etapa «finalidad del batch en L1». Flashblock e inclusión L2 no bastan. La inclusión del batch en L1 es más débil que la finalidad del batch. La ventana de retiro a Ethereum es el reloj equivocado para este cobro.

El verificador comprueba la etapa contra el nodo, no duerme el reloj publicado. Hasta que el CTO cierre la etapa, el servicio no tiene permiso para escribir `verified`.

## Si la evidencia cambia

Antes de `verified`, una desaparición o un cambio de `blockHash`, emisor, importe o `logIndex` pasa la evidencia a invalidada. No se escribe revenue. Un intento posterior es otra evidencia.

`verified` es la transición irreversible del libro: crea `EconomicRevenue` y obligaciones. Si una reorg llegara después, el diseño no revierte solo esa fila. La compensación queda en la política de reembolso, que sigue `BLOCKED`. Por eso `verified` no puede ocurrir en una etapa que Base todavía describe como reorganizable.

El settlement a beneficiarios sigue siendo otra transición. Un cobro `verified` no demuestra que los colaboradores hayan cobrado.
