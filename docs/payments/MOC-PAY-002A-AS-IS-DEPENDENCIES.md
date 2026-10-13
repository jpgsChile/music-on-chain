# MOC-PAY-002A — Dependencias AS-IS

| Field | Value |
|-------|-------|
| **Purpose** | Registrar qué piezas del baseline puede reutilizar un verificador de pago USDC y cuáles no alcanzan para atribuir una transferencia a una orden. |
| **Dependencies** | [PAY-001A AS-IS](./MOC-PAY-001A-AS-IS.md) · [PAY-001B domain](./MOC-PAY-001B-DOMAIN.md) · [PAY-001C implementation](./MOC-PAY-001C-IMPLEMENTATION.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Correlation](./MOC-PAY-002A-PAYMENT-CORRELATION.md) · [Verifier](./MOC-PAY-002A-VERIFIER-ARCHITECTURE.md) · [CTO decisions](./MOC-PAY-002A-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A-AS-IS-DEPENDENCIES.md -->

Hecho observado en `fa6e310`. Esta página no cambia código. Un pago verificado no es un settlement a beneficiarios.

## Qué ya existe

| Pieza | Hecho | Reutilización para el verificador |
| --- | --- | --- |
| Orden e intent simulados | Tablas `sim_*` y estados `SIMULATED_*`. `funding` de la respuesta es `null`. | El agregado de orden, snapshot e idempotencia se reutiliza como forma. Los estados y las tablas `sim_*` no se aliasan a un pago real. |
| Snapshot | `buildSimulatedSnapshot` llama a `recordRevenue` en memoria, hashea el cuerpo y no escribe `EconomicRevenue`. Comisión vigente 1000 bps. | El hash inmutable y el bruto en unidades mínimas son la cifra que el log deberá igualar. |
| `EconomicRevenue` | `fundingStatus` admite `declared`, `simulated`, `verified` o null. Null no es verificado. `@@unique([originKind, originId])`. | El estado `verified` ya es la marca de liquidable. El verificador es el único escritor nuevo de esa marca. |
| `recordRevenueOnce` | Si el `revenueId` existe, devuelve la fila sin comparar el payload. | No sirve como prueba de que el segundo intento es el mismo pago. El verificador tiene que comparar o rechazar. |
| `POST /api/economics/revenue` | Escribe `funding: "declared"`. | El cliente no puede pedir `verified` por esta ruta. |
| Orquestador de settlement | Rechaza con `DECLARED_REVENUE_NOT_SETTLEABLE` si `funding !== "verified"`. | Se conserva. Verificar un cobro no llama a `executeSettlementIntent`. |
| `settlementEvidenceMismatch` | Exige adaptador `base`, cadena, contrato, emisor, beneficiario e importe. El símbolo no basta. | El patrón de comparar campos se reutiliza. El recibo de settlement es un payout del ejecutor, no el cobro del fan. |
| `assertUsdcIdentity` | Exige red y un emisor con forma de dirección. No fija el contrato de Circle. | No es la lista blanca del token. |
| `MOCSettlement.settle` | El ejecutor hace `transferFrom` de un token ya aprobado, una vez por `intentRef`. | No es el receptor del pago del fan ni el reparto atómico. |
| Checkout público | `PurchaseModal` sigue en `payWithNative` y `eth_sendTransaction` de valor nativo. | No se reutiliza como evidencia. |
| Sesión | `requireActorSession` relee el binding y exige `VIGENTE`. | Quien aporta la referencia candidata tiene que ser el comprador de la orden. |
| C-BIND/1, MASP/1, Soroban certificado | Sin cambios en este baseline. | Permanecen fuera del cobro. |
| Red del adaptador | `84532` es Base Sepolia. `8453` lanza `MAINNET_FORBIDDEN`. | El verificador de esta fase solo puede observar `84532`. |
| `SIMULATED_USDC_REFERENCE` | `0x1111…1111`. El simulador no llama al contrato. | No es USDC. |

## Lo que no está

No hay `PurchaseOrder` real en Prisma. No hay lector de receipt de cobro. No hay allowlist del token de Circle en código. No hay evento de orden. El hash de transacción que guarda el catálogo lo elige el navegador.

## Regla de no duplicación

El cálculo del 90/10 sigue en `assessFees` y `allocateByBps`. El verificador no reparte. Cuando la evidencia alcance `verified`, la misma transacción de PostgreSQL llama al kernel y persiste `EconomicRevenue` con ese funding. Un segundo motor de asignación queda fuera de diseño.
