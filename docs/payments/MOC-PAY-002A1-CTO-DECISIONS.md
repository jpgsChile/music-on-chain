# MOC-PAY-002A.1 — Decisiones del contrato de compra

| Field | Value |
|-------|-------|
| **Purpose** | Clasificar qué tiene que cerrar el CTO antes de escribir o desplegar el contrato de compra atómica. |
| **Dependencies** | [PAY-002A CTO decisions](./MOC-PAY-002A-CTO-DECISIONS.md) · [Contract spec](./MOC-PAY-002A1-CONTRACT-SPEC.md) · [Finality](./MOC-PAY-002A1-FINALITY-VERIFICATION.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Authorization](./MOC-PAY-002A1-SNAPSHOT-AUTHORIZATION.md) · [Beneficiaries](./MOC-PAY-002A1-BENEFICIARY-POLICY.md) · [Security](./MOC-PAY-002A1-SECURITY-REVIEW.md) · [Accounting](./MOC-PAY-002A1-ACCOUNTING-AND-RECONCILIATION.md) · [PAY-002A.2 matrix](./MOC-PAY-002A2-CTO-DECISION-MATRIX.md) |

<!-- doc-id: payments/MOC-PAY-002A1-CTO-DECISIONS.md -->

Una fila `RECOMMENDED` no está aprobada. No se designan claves en esta página. No se reabre C-BIND/1, el contrato Soroban certificado ni MASP/1.

| # | Tema | Clase | Posición de este diseño |
| --- | --- | --- | --- |
| 1 | Comisión y redondeo | `APPROVED` | 1000 bps vigentes, 500 bps históricos intactos, redención 0 bps, `allocateByBps`. El contrato no recalcula. |
| 2 | Autorización de la orden | `RECOMMENDED` | EIP-712 sobre el snapshot y la lista de importes. El comprador no declara beneficiarios. |
| 3 | Modelo de firma | `REQUIRES_CTO_DECISION` | Un firmante fijo en el constructor. Sin rotación on-chain. La custodia de esa clave no se aprueba aquí. |
| 4 | Administración de firmantes | `REQUIRES_CTO_DECISION` | No hay admin de rotación. Dejar de firmar es el corte. Otro firmante implica otro contrato. |
| 5 | Inmutabilidad | `RECOMMENDED` | Contrato sin proxy, sin pausa y sin rescate. Un proxy sería custodia de la lógica. |
| 6 | Beneficiario sin wallet | `RECOMMENDED` | La orden no se firma. La wallet no es identidad. Hace falta destino también para la tesorería. |
| 7 | Orden vencida | `RECOMMENDED` | El timestamp del bloque manda on-chain. Verificar después del vencimiento sigue siendo válido si el bloque llegó a tiempo. |
| 8 | Fondos atrapados | `BLOCKED` | No hay barrido. El USDC enviado por fuera no es una compra. |
| 9 | Finalidad | `REQUIRES_CTO_DECISION` | Criterio propuesto: bloque dentro de la cabeza `finalized` de dos RPC, con el mismo hash. No es un número de confirmaciones ni una prueba L1. |
| 10 | Tope de colaboradores | `REQUIRES_CTO_DECISION` | Hace falta un máximo fijo, tesorería incluida. Este documento no elige el entero. |
| 11 | Evidencia de settlement | `RECOMMENDED` | Los `Transfer` USDC liquidan las líneas en el mismo commit que el revenue. No se vuelve a pagar con `MOCSettlement`. |
| 12 | Condiciones de testnet | `REQUIRES_CTO_DECISION` | Siguen abiertas la red `84532`, el USDC candidato de Circle, el bytecode, el firmante y el criterio de finalidad. Sin eso no hay despliegue ni pago vivo. |
| 13 | Reembolso y reorg posterior | `BLOCKED` | No hay devolución automática ni reescritura del libro. |
| 14 | Receptor que no reparte | `BLOCKED` | Se descarta. Introduce custodia o un segundo pago. |

La implementación del contrato, del verificador vivo y de cualquier transacción permanece bloqueada por las filas 3, 4, 9, 10 y 12.
