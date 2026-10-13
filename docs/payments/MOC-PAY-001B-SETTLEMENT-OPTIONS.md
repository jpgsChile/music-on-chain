# MOC-PAY-001B — Opciones de settlement

| Field | Value |
|-------|-------|
| **Purpose** | Comparar tres formas de repartir un pago de catálogo y recomendar una para el MVP sin autorizar custodia ni contratos nuevos. |
| **Dependencies** | [Ledger](./MOC-PAY-001B-LEDGER.md) · [PAY-001A AS-IS](./MOC-PAY-001A-AS-IS.md) · `contracts/src/MOCSettlement.sol` · `lib/domain/economics/execution/base/adapter.ts` |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Roadmap](./MOC-PAY-001B-IMPLEMENTATION-ROADMAP.md) · [CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) · [Threat model](./MOC-PAY-001B-THREAT-MODEL.md) · [Base settlement contract](../MOC-BASE-ONCHAIN-SETTLEMENT-CONTRACT.md) |

<!-- doc-id: payments/MOC-PAY-001B-SETTLEMENT-OPTIONS.md -->

La recomendación es técnica. No autoriza desplegar un contrato, custodiar USDC ni ejecutar un pago.

## Hecho observado

`MOCSettlement.settle` transfiere el token configurado desde el ejecutor hacia un beneficiario, una vez por `intentRef`. No lo llama el fan. No reparte a varios colaboradores. No retiene el 10 % en el checkout. El checkout actual es una transferencia nativa al artista, ajena a este contrato.

## Las tres alternativas

### A. Reparto atómico en cadena

Un contrato, que hoy no existe, recibe el bruto en USDC y en la misma transacción acredita comisión y participaciones a las direcciones del snapshot.

### B. Cobro y settlement diferido

Una dirección o un contrato recibe el bruto. Más tarde, el adaptador actual liquida cada entitlement.

### C. Pagos directos coordinados

El fan firma una transferencia por cada beneficiario, con importes calculados por la aplicación.

## Comparación

| Criterio | A. Atómico | B. Diferido | C. Directos |
|----------|------------|-------------|-------------|
| Atomicidad del reparto | Una transacción reparte o revierte | El cobro y cada payout son transacciones distintas | Cada beneficiario es independiente |
| Custodia | Ninguna si el contrato empuja en el mismo bloque y nadie puede desviar el saldo | Quien recibe el bruto controla los fondos hasta el payout | Ninguna por parte de MOC |
| Gas | Un gas del fan, más caro por los créditos internos | Gas del fan en el cobro y gas del ejecutor en cada payout | Un gas por beneficiario, a cargo del fan |
| UX | Una firma de USDC | Una firma de USDC y una espera hasta que cada acreedor cobre | Varias firmas y importes distintos |
| Complejidad | Contrato nuevo, además del kernel | Reutiliza `MOCSettlement` y el libro de entitlements | La aplicación debe vigilar N recibos |
| Seguridad | Lógica de reparto auditada en el contrato. El snapshot tiene que caber en la llamada | Clave del ejecutor y saldo previo. Ya es el modelo de `viemPort` | El fan puede pagar a un beneficiario y omitir otro, incluida la tesorería |
| Idempotencia | Un id de orden en el contrato, del estilo `executed[intentRef]` | Ya existe por entitlement y por `intentRef` | Un hash por pata. Fácil dejar la orden a medias |
| Fallo parcial | No reparte a medias | El fan puede estar pagado y un colaborador seguir `accrued` | Estado habitual |
| Reembolsos | Exige una función de devolución previa al reparto, o acuerdos fuera de banda después | Quien custodia puede devolver, con riesgo de doble reembolso | Cada pata se devuelve por separado. MOC no tiene el dinero |
| Conciliación | Un log de reparto contra el snapshot | Un log de cobro más un recibo por entitlement | N logs que deben sumar el bruto |
| Escalabilidad | Más destinatarios, más gas en la compra | Los payouts se pueden espaciar | La UX empeora con cada colaborador |
| Riesgo regulatorio | Menor si MOC nunca puede disponer del saldo. Sigue sin ser un dictamen legal | Mayor: hay un periodo en que un operador puede mover el bruto | Menor en custodia. Mayor en pagos fallidos y reclamaciones |
| Base y USDC | Compatible con un ERC-20 de 6 decimales en `84532` o, si se autoriza, en mainnet | Compatible con el adaptador actual en Base Sepolia. Mainnet está prohibida en ese adaptador | Compatible, y también es la forma del bug actual si el activo se confunde con ETH |
| Colaboradores | Todas las wallets tienen que existir en el momento del pago | La obligación queda en el `ActorRef`. La wallet se resuelve al instruir el payout | Sin wallet no hay pago, y el fan no puede completar la orden |
| Coste operativo | Auditoría de contrato antes de cualquier despliegue | Operar clave, RPC, allowance y reconciliación de `UNKNOWN` | Soporte por cada pata caída |
| Tiempo hasta que el fan compra | Una finalidad del cobro | Una finalidad del cobro | La más lenta de las patas |
| Tiempo hasta que el colaborador cobra | El mismo bloque del cobro | Un proceso posterior | Cuando el fan firme esa pata |

## Recomendación para el MVP

**Recomendación, no decisión aprobada: A como forma de producto, y ningún settlement con fondos en el MVP de especificación.**

Motivos:

- A no convierte a MOC en custodio del bruto ni del pool.
- A evita el fallo parcial de C, que repetiría el problema de pagar al artista y olvidar la comisión.
- B encaja con el código de settlement que ya hay, y por eso es el puente de PAY-003 si el CTO autoriza un entorno de testnet donde el ejecutor ya controla USDC de prueba. Ese control es custodia operativa, aunque sea de testnet, y no queda autorizada por este documento.
- C se descarta para el MVP. Es la que más se parece al `payWithNative` actual y no retiene el 10 % de forma verificable.

Hasta que exista una decisión sobre A o sobre un B de testnet, las fases PAY-001C y PAY-002 pueden modelar la orden, la evidencia y el libro de obligaciones sin desplegar contratos y sin recibir fondos de usuarios. El `payee` del intent queda como campo obligatorio vacío de semántica de producción.

`MOCSettlement` no se reinterpreta como el contrato de la opción A. Sirve para la opción B, un entitlement por llamada, desde el ejecutor.

## Encaje con el libro

| Estrategia | Plantilla del ledger |
|------------|----------------------|
| A | Obligaciones al verificar. 1200 permanece en 0. 1300 se acredita cuando cada pata del reparto tiene log, o en un solo asiento si un único evento trae el desglose |
| B | 1200 solo si la custodia fue autorizada. Si no, B no se opera |
| C | No se adopta. Si se observara por error, cada pata incompleta es `exception`, no una venta `paid` |
