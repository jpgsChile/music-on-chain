# MOC-PAY-002A — Estrategia de pruebas para PAY-002B

| Field | Value |
|-------|-------|
| **Purpose** | Definir las pruebas del verificador antes de que exista una transacción en Base Sepolia. |
| **Dependencies** | [Verifier](./MOC-PAY-002A-VERIFIER-ARCHITECTURE.md) · [Domain](./MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md) · [PAY-001C test matrix](./MOC-PAY-001C-TEST-MATRIX.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Threat model](./MOC-PAY-002A-THREAT-MODEL.md) · [CTO decisions](./MOC-PAY-002A-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A-TEST-STRATEGY.md -->

PAY-002A no ejecuta estas pruebas ni envía transacciones. PAY-002B las implementa solo después de las decisiones que esta fase deja abiertas.

## Deterministas

Receipts y logs sintéticos. Proveedor RPC simulado. PostgreSQL efímero, el mismo criterio que PAY-001C: base `moc_p` más dígitos, sin `prisma/dev.db` y sin credenciales compartidas.

| Caso | Resultado exigido |
| --- | --- |
| Log de orden y `Transfer` exactos, etapa de finalidad alcanzada | Una fila `verified`, un `EconomicRevenue`, suma de entitlements igual al bruto, 1000 bps. |
| Mismo candidato repetido | La misma fila. Sin segundo revenue. |
| Dos verificadores a la vez | Una sola fila. El otro choca con la unicidad. |
| Fallo antes del commit | Ni binding ni revenue. |
| Token distinto del de la lista | `EVIDENCE_REJECTED`. |
| `chainId` distinto de `84532`, incluido `8453` | Rechazo. |
| Mismo log en otra orden o el mismo hash visto en otra red | Rechazo por la clave compuesta. |
| Varios `Transfer` en el receipt | Solo el `logIndex` señalado por el evento de orden. |
| Importe menor o mayor | Rechazo. Sin obligaciones. |
| Receipt revertido o ausente | Rechazo, o error recuperable si todavía no hay receipt. |
| Etapa por debajo de la elegida | `EVIDENCE_FINALITY_PENDING`. Sin `verified`. |
| `blockHash` que cambia en una segunda lectura | `EVIDENCE_INVALIDATED`. |
| Proveedor que no responde o contradice el `blockHash` | Error recuperable. Sin revenue. |
| Cuerpo con precio, `funding` o `verified` | Rechazo. La ruta actual de revenue sigue en `declared`. |
| Aceptación del simulador | No entra al verificador y no escribe `EconomicRevenue`. |
| Política | El kernel usado es v2. Una fila histórica de 500 bps no se modifica. La redención de 0 bps no se invoca. |

La carrera y la unicidad se prueban en PostgreSQL efímero, con dos conexiones, como en la vertical simulada.

## Fuera de lo determinista

Una prueba contra Base Sepolia real queda en una fase posterior, con el contrato y el token ya cerrados por el CTO, y con una suite separada. No forma parte del conjunto que debe pasar en CI sin red. No se ejecuta en PAY-002A.

## Lo que no cuenta como prueba de este diseño

`test:e2e`, `test:fork`, `test:sepolia` y `forge test` siguen siendo suites de settlement o de contrato ya existentes. Un resultado suyo no demuestra el verificador de cobro, que todavía no existe.
