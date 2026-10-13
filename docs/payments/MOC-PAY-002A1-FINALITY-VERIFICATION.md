# MOC-PAY-002A.1 — Verificación de finalidad

| Field | Value |
|-------|-------|
| **Purpose** | Bajar la etapa de finalidad de Base a una comprobación que el servidor pueda hacer con RPC, sin inventar confirmaciones. |
| **Dependencies** | [PAY-002A finality](./MOC-PAY-002A-FINALITY-AND-REORG.md) · [Security](./MOC-PAY-002A1-SECURITY-REVIEW.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Accounting](./MOC-PAY-002A1-ACCOUNTING-AND-RECONCILIATION.md) · [CTO decisions](./MOC-PAY-002A1-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A1-FINALITY-VERIFICATION.md -->

## Qué no es una prueba

El receipt demuestra inclusión en un bloque que ese RPC afirma. No demuestra por sí solo que el batch esté publicado en Ethereum ni que ese batch tenga finalidad de L1. Un reloj de unos 20 minutos, o un número fijo de bloques L2, no es una observación. La ventana de retiro a L1 tampoco: no reorganiza Base y no corresponde a este USDC.

## Qué sí puede mostrar un nodo de Base

Un nodo de rollup expone cabezas distintas. La etiqueta `finalized` es la cabeza L2 que el nodo considera anclada a L1 finalizado. La etiqueta `safe` es una cabeza publicada, anterior a esa finalidad. `latest` es la punta del secuenciador.

Comprobación implementable, todavía no aprobada:

1. Leer el receipt y guardar `blockNumber` y `blockHash`.
2. Volver a leer ese número de bloque y exigir el mismo hash.
3. Leer la cabeza `finalized` del mismo nodo. El bloque de la compra tiene que ser menor o igual que esa cabeza, y el hash del paso 2 tiene que seguir siendo el de ese número.
4. Repetir 2 y 3 en un segundo RPC. Si las cabezas o los hashes no coinciden, no hay `verified`.
5. Si el nodo no entiende la etiqueta `finalized`, el verificador se niega. No cae a `latest` ni cuenta confirmaciones.

Eso demuestra acuerdo entre dos nodos sobre su cabeza finalizada. No es una prueba criptográfica del batch en Ethereum. Leer L1 y reconstruir la inclusión del batch queda fuera de este diseño y sería otra decisión.

## Etapas

| Etapa | Evidencia por RPC | ¿Puede escribir `verified`? |
| --- | --- | --- |
| Inclusión L2 | Receipt y bloque en `latest`. | No. |
| Publicación hacia L1 | Cabeza `safe`, si el nodo la expone. Sigue siendo una etiqueta del nodo. | No, en esta recomendación. |
| Finalidad observada | Bloque de la compra dentro de `finalized` en dos RPC, con el mismo hash. | Solo si el CTO cierra este criterio. |
| Retiro a Ethereum | No observable como condición de este `Transfer`. | No aplica. |

## Límite operacional

Un RPC puede mentir en las dos lecturas si ambos proveedores están comprometidos o son el mismo por detrás. El diseño no lo presenta como finalidad trustless. Antes de testnet con valor, aunque sea USDC de prueba, el CTO tiene que aceptar este criterio o pedir la prueba contra L1. Sin esa aceptación, el verificador no escribe `verified`.
