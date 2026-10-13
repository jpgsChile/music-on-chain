# MOC-PAY-001D — Preparación de integración

| Field | Value |
|-------|-------|
| **Purpose** | Decide whether the hardened simulation vertical can be consolidated locally, and whether it is a base for PAY-002. |
| **Dependencies** | [Hardening report](./MOC-PAY-001D-HARDENING-REPORT.md) · [Test evidence](./MOC-PAY-001D-TEST-EVIDENCE.md) · [CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Gaps to PAY-002](./MOC-PAY-001C-GAPS-TO-PAY-002.md) · [PAY-001C implementation](./MOC-PAY-001C-IMPLEMENTATION.md) |

<!-- doc-id: payments/MOC-PAY-001D-INTEGRATION-READINESS.md -->

## Recomendación

La consolidación local del vertical simulado es aceptable. PAY-002 no lo es.

| Pregunta | Respuesta |
| --- | --- |
| ¿PAY-001C puede consolidarse en local? | Sí, junto con las correcciones de este endurecimiento. Sigue siendo una simulación. No hubo commit en esta fase. |
| ¿Hace falta otra corrección antes de ese commit? | No dentro de este alcance. El rol superusuario del contenedor queda diferido porque vive en el helper compartido. |
| ¿El aislamiento alcanza? | Alcanza para impedir que una base compartida o de producción cree `sim_*` por accidente. No alcanza como frontera de un pago real: el contenedor local sigue en `trust` y el rol es superusuario. |
| ¿El modelo monetario sigue íntegro? | Sí. Comisión vigente 1000 bps, histórico 500 bps intacto, redención 0 bps no usada, reparto del kernel, residuos enteros, sin segunda política. |
| ¿Puede ser la base de PAY-002? | Puede ser la referencia de orden, snapshot, evidencia y asiento simulado. No puede ejecutarse como PAY-002. Activo, red, liquidación, custodia y finalidad siguen abiertos. Los reembolsos siguen bloqueados. |

## Condiciones que permanecen

- No hay liquidación real, ni firma, ni llamada RPC, ni concesión de archivo, ni saldo retirable.
- El checkout público y los másters públicos no forman parte de este vertical.
- Las suites que envían transacciones no se ejecutaron. La evidencia no es cobertura completa.
- Un límite de tasa distribuido no está decidido.

## Marcador

`MOC_PAY_001D_CONDITIONAL`
