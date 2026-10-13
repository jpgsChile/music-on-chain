# MOC-PAY-001B — Decisiones para el CTO

| Field | Value |
|-------|-------|
| **Purpose** | Clasificar qué reglas económicas ya están vigentes y qué elecciones de pago siguen abiertas. Una recomendación de esta página no es una aprobación. |
| **Dependencies** | [Money model](./MOC-PAY-001B-MONEY-MODEL.md) · [Snapshot](./MOC-PAY-001B-ECONOMIC-SNAPSHOT.md) · [Settlement options](./MOC-PAY-001B-SETTLEMENT-OPTIONS.md) · [Roadmap](./MOC-PAY-001B-IMPLEMENTATION-ROADMAP.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Domain](./MOC-PAY-001B-DOMAIN.md) · [Ledger](./MOC-PAY-001B-LEDGER.md) · [Content delivery](./MOC-PAY-001B-CONTENT-DELIVERY.md) · [Governance](../governance/MOC-GOV-MASP-001-CTO-DECISION.md) · [PAY-002A decisions](./MOC-PAY-002A-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-001B-CTO-DECISIONS.md -->

Clases: `ALREADY_APPROVED` (está en el baseline o en una decisión de gobierno ya registrada), `RECOMMENDED` (criterio técnico de esta spec), `REQUIRES_CTO_DECISION` (la implementación de fondos no puede elegirla sola), `BLOCKED` (no hay camino de ejecución), `DEFERRED` (no hace falta para el siguiente diseño).

Esta página no es MOC-GOV-MASP-001 y no lo amplía.

| # | Tema | Clase | Qué queda fijado o propuesto |
|---|------|-------|------------------------------|
| 1 | Activo inicial del cobro | `REQUIRES_CTO_DECISION` | Recomendación: USDC ERC-20 con `decimals` leídos del contrato, en la práctica 6, identificado por dirección. El ETH nativo no cumple un intent USDC. El checkout actual hace lo contrario y no es la regla. Falta nombrar el contrato de testnet. No se copia esa dirección desde un `.env` en esta spec |
| 2 | Red inicial | `REQUIRES_CTO_DECISION` | Recomendación: Base Sepolia (`84532`) para cualquier observación futura. Hecho aparte, ya aprobado en código del adaptador de settlement: mainnet lanza `MAINNET_FORBIDDEN`. Extender el cobro del fan a mainnet queda para PAY-005 y otra decisión |
| 3 | Base del 90/10 | `ALREADY_APPROVED` | 1000 bps del bruto, pool 9000 bps, tesorería fuera de la suma de colaboradores. v1 a 500 bps solo en filas ya guardadas. Redención Fan Economy a 0 bps. `assessFees` y `allocateByBps` son el cálculo. No se abre otra deducción |
| 4 | Comisión de red | `RECOMMENDED` | La paga quien firma la transacción: el fan en el cobro, el ejecutor en un payout Base. No entra en el bruto ni en los bps. Cambiar el pagador sería otra decisión |
| 5 | Comisión de proveedor | `ALREADY_APPROVED` | `convenienceFeeBps` es 0 en v1, v2 y redención. No hay proveedor de cobro en el camino del catálogo. Un fee de proveedor futuro queda `DEFERRED` y tendría que ser una versión nueva de política, no un parche de la v2 |
| 6 | Estrategia de settlement | `REQUIRES_CTO_DECISION` | Recomendación de producto: reparto atómico sin custodia (opción A), que exige un contrato que esta spec no crea. Puente posible: opción B solo en testnet y solo con autorización que reconozca el control del ejecutor. Opción C no se recomienda. Hasta la decisión, no hay `payee` de producción |
| 7 | Custodia | `REQUIRES_CTO_DECISION` | Recomendación: MOC no custodia el bruto. La cuenta 1200 permanece en cero. El libro A muestra obligaciones, no disponible. Activar 1200 es una decisión distinta, incompatible con presentar el MVP como no custodial |
| 8 | Momento de fijar participaciones | `RECOMMENDED` | Al abrir la orden, junto con el intent. Cambios posteriores de wallet, roster, derechos, consentimiento, política o tesorería no reescriben el snapshot. La wallet de payout se resuelve al instruir, y queda fija en ese intento una vez enviado |
| 9 | Finalidad | `REQUIRES_CTO_DECISION` | Recomendación: el recibo de un bloque no basta para `verified`. La profundidad la elige el CTO antes de PAY-002. Un número de prueba en Sepolia no se copia a mainnet. Sin esa cifra, el verificador no tiene permiso de diseño para inventarla en código |
| 10 | Reembolso | `BLOCKED` | No hay política ni ejecución. `RefundInstruction` no tiene transición hacia pagado. Definir la política sería `REQUIRES_CTO_DECISION` en otro momento. Hasta entonces un fallo de entrega se reintenta, no se devuelve solo |
| 11 | Autoridad de verificación | `RECOMMENDED` | Solo un servicio de servidor, con lectura de recibo y log, puede llevar `funding` a `verified`, en la misma transacción que `recordRevenue`. Hecho ya vigente: `POST /api/economics/revenue` no acepta ese estado y escribe `declared`. El fan y el artista no verifican su propio pago |
| 12 | Acceso al contenido | `RECOMMENDED` | Grant al `buyerActorRef` cuando la evidencia está `verified`. No depende del payout a colaboradores. La muestra pública no es el máster. Una descarga ya hecha no se puede deshacer. Revocación corta URLs nuevas |

## Decisiones que bloquean fondos y las que no

PAY-001C, local y sin `verified` de dinero real, no necesita las filas 1, 2, 6, 7 ni 9 para escribirse como prueba de dominio. PAY-002 no empieza sin 1, 2, 9 y 11 operando como decisiones cerradas. PAY-003 no empieza sin 6 y 7. El reembolso permanece en la fila 10 aunque las demás se cierren.

## Lo que esta lista no reabre

C-BIND/1, el contrato Soroban certificado, `settlementEffect = NONE`, el bloqueo de R2, y la separación entre participación económica y titularidad legal.
