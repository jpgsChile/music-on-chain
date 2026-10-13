# MOC-PAY-001B — Roadmap de implementación

| Field | Value |
|-------|-------|
| **Purpose** | Ordenar fases futuras de pago verificable. Ninguna fase de esta lista queda autorizada por escribirla. |
| **Dependencies** | [Domain](./MOC-PAY-001B-DOMAIN.md) · [Settlement options](./MOC-PAY-001B-SETTLEMENT-OPTIONS.md) · [CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) · [Threat model](./MOC-PAY-001B-THREAT-MODEL.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Ledger](./MOC-PAY-001B-LEDGER.md) · [Content delivery](./MOC-PAY-001B-CONTENT-DELIVERY.md) · [PAY-001A dependency map](./MOC-PAY-001A-DEPENDENCY-MAP.md) |

<!-- doc-id: payments/MOC-PAY-001B-IMPLEMENTATION-ROADMAP.md -->

Las fases son propuestas. No autorizan código, migraciones, contratos, claves, testnet ni producción. Cada una empieza solo con una autorización distinta de este documento.

No se diseña un custodio por defecto. La cuenta 1200 permanece en cero salvo decisión explícita.

## Dependencias comunes

- Baseline de dominio en `ba53bf7`: kernel, C-BIND/1, `MOCSettlement` V1, redención a 0 bps.
- PAY-001A aceptado como descripción del fallo actual.
- Sesión de Actor vigente para abrir una orden. El wallet sigue siendo capacidad.
- Fan Economy y Soroban no cambian de contrato ni se vuelven el cobro del catálogo.

## PAY-001C — Vertical local sin fondos reales

| | |
|--|--|
| Qué es | Órdenes, snapshot, intent, evidencia simulada etiquetada, asientos de obligaciones y grant en un entorno local. Ningún RPC de valor y ningún `eth_sendTransaction` de producto |
| Depende de | Esta spec. No depende de las decisiones de custodia ni de un contrato nuevo |
| Aceptación | El laboratorio recorre `draft` → `open` → `candidate_submitted` y demuestra que una evidencia simulada no entra en `paid`, no escribe `funding = verified` y no concede el máster. La transición `paid` se prueba solo como tabla, con un objeto de evidencia que no se persiste como verificación de producción. El mock de settlement no crea `EconomicSettlement`. Comisión 1000, histórico 500 intacto, redención 0 intacta |
| Bloqueo | Tratar el laboratorio como Base Sepolia. Reutilizar `parseEther` como si fuera USDC. Servir el archivo de `public/` como máster comprado |

El matiz del funding de laboratorio importa: si PAY-001C escribe `verified`, el adaptador Base podría liquidar esa fila el día que alguien encienda el adaptador. Por eso el vertical local no escribe `verified`. Puede usar `simulated` en el revenue de prueba, que el código actual ya distingue y que el settlement real rechaza.

## PAY-002 — Verificación real en testnet

| | |
|--|--|
| Qué es | El verificador lee un recibo y un log ERC-20 en Base Sepolia y solo entonces escribe `funding = verified` y los asientos del libro A |
| Depende de | PAY-001C aceptado en revisión. Decisiones CTO de activo, red, finalidad y autoridad de verificación. `payee` de prueba nombrado sin convertir a MOC en custodio de usuarios |
| Aceptación | Transferencia nativa no verifica. Importe distinto no verifica. El mismo log no cierra dos órdenes. El cliente no puede postear `verified`. Reorg por debajo de la profundidad invalida y no deja el grant concedido. 1200 sigue en cero |
| Bloqueo | Ausencia de esas decisiones. Mainnet. Claves nuevas en el repositorio. Usar el checkout `payWithNative` como prueba de pago |

## PAY-003 — Settlement real en testnet

| | |
|--|--|
| Qué es | Payout de entitlements `accrued` con `funding = verified`, mediante el adaptador Base ya existente, solo en Sepolia |
| Depende de | PAY-002. Decisión CTO de estrategia. Si la decisión es A, esta fase no sirve: A necesita un contrato que este roadmap no autoriza a crear. Si la decisión es B de testnet, hace falta una autorización aparte que reconozca el control del ejecutor sobre USDC de prueba |
| Aceptación | Un entitlement se liquida una vez. `UNKNOWN` no pasa a `settled`. Mock no liquida. El disponible no se muestra igual que el por pagar. El grant del fan no espera al payout |
| Bloqueo | Estrategia sin decidir. Cualquier lectura de esta fase como permiso para fondear al ejecutor con valor de usuarios. Mainnet (`MAINNET_FORBIDDEN` se mantiene) |

## PAY-004 — Operación y conciliación

| | |
|--|--|
| Qué es | Job de `ReconciliationRecord`, reintentos de evidencia `observed` y de settlement `unknown`, alertas de mock en un entorno que no es test |
| Depende de | PAY-002 como mínimo. PAY-003 solo si el settlement de testnet fue autorizado |
| Aceptación | Descuadre de una unidad abre `exception` y no reescribe asientos. Caída de RPC no marca `failed` un cobro que sigue sin recibo. Dos workers no duplican revenue |
| Bloqueo | Conciliar contra `localStorage`. Dar por cerrado un `UNKNOWN` sin recibo |

## PAY-005 — Evaluación de producción

| | |
|--|--|
| Qué es | Revisión de seguridad, cumplimiento y operación antes de cualquier valor de usuarios en mainnet. No es el despliegue |
| Depende de | Fases anteriores que el CTO haya autorizado, más decisiones aún abiertas de reembolso, custodia y finalidad de mainnet |
| Aceptación | Informe que liste residuales del [threat model](./MOC-PAY-001B-THREAT-MODEL.md). El máster no está en ruta pública. C-BIND/1 y el contrato Soroban certificado siguen sin cambios de esta línea de pago |
| Bloqueo | Usar PAY-005 como autorización de mainnet. Activar custodia para tapar un reparto incompleto |

## Orden

`PAY-001C → PAY-002 → (PAY-003 solo con estrategia B autorizada) → PAY-004 → PAY-005`.

La opción A no entra en PAY-003. Entra, si el CTO la elige, como una fase de contrato posterior con su propia autorización, su propio threat model y sin reutilizar esta página como permiso de despliegue.

## Fuera de todas las fases

- Migrar el catálogo a Stellar.
- Cambiar 1000 / 500 / 0 bps por código de pago.
- Desbloquear R2 o dar efecto de settlement a una disputa.
- Tratar `RightsClaim` como título o como participación.
- Ejecutar `RefundInstruction`.
