# MOC-PAY-002A.2 — Política del firmante

| Field | Value |
|-------|-------|
| **Purpose** | Definir un firmante exclusivo de testnet para la POC, sin crear claves ni funciones de rotación. |
| **Dependencies** | [EIP-712 spec](./MOC-PAY-002A2-EIP712-SPEC.md) · [PAY-002A.1 security](./MOC-PAY-002A1-SECURITY-REVIEW.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Decision matrix](./MOC-PAY-002A2-CTO-DECISION-MATRIX.md) · [ERC-20](./MOC-PAY-002A2-ERC20-SECURITY.md) |

<!-- doc-id: payments/MOC-PAY-002A2-SIGNER-SECURITY.md -->

Esta fase no genera, importa ni lee una clave privada.

## Reglas

El firmante de la POC es una dirección nueva, solo de testnet, pasada al constructor. No se reutiliza una clave de producción, ni una wallet de artista, ni la wallet de tesorería. La clave no se escribe en Git, ni en documentos, ni en logs. Los logs pueden guardar la dirección pública y el `orderId`. No guardan el material de firma ni la URL de un custodio.

El contrato inmutable no rota esa dirección. No se añade un admin para poder hacerlo.

## Compromiso

Una clave robada puede firmar distribuciones que el kernel no calculó, hasta que el servidor deje de tratar ese bytecode como autorizado y las firmas viejas caduquen. El contrato no distingue una firma legítima de una firma del mismo poseedor.

Respuesta, sin función nueva: dejar de firmar, acortar el vencimiento de las autorizaciones que aún no se emiten, y no verificar compras de ese despliegue después del corte que fije el CTO. Las autorizaciones ya firmadas siguen siendo ejecutables hasta `expiresAt`. Por eso el vencimiento de la POC tiene que ser corto. El número de minutos no se fija aquí.

## Pérdida

Si la clave se pierde, no hay compras nuevas. Las ya firmadas siguen hasta caducar. No hay recuperación on-chain. El reemplazo es otro contrato, con otro `verifyingContract`. Las firmas antiguas no valen allí porque el dominio cambió. El contrato viejo sigue en la red, inmutable, hasta que dejen de existir firmas vivas y el servidor lo retire de su lista.

## ¿Alcanza un firmante fijo para la POC?

Sí, como arquitectura de testnet, con esas condiciones. No alcanza para mainnet: ahí haría falta una ceremonia de clave y una auditoría que esta página no sustituye. Rotar dentro del mismo contrato exigiría un admin. Ese admin podría cambiar más que el firmante si el contrato fuera actualizable. No se añade.

Quién guarda la clave de testnet, y en qué soporte fuera de Git, sigue sin estar elegido. Hasta esa elección no se produce ninguna firma real.
