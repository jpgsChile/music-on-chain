# MOC-PAY-002A.1 — Especificación del contrato de compra

| Field | Value |
|-------|-------|
| **Purpose** | Especificar un contrato EVM de cobro y reparto atómico en Base Sepolia, sin implementarlo ni aprobar claves. |
| **Dependencies** | [PAY-002A correlation](./MOC-PAY-002A-PAYMENT-CORRELATION.md) · [PAY-001B settlement options](./MOC-PAY-001B-SETTLEMENT-OPTIONS.md) · `contracts/src/MOCSettlement.sol` |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Authorization](./MOC-PAY-002A1-SNAPSHOT-AUTHORIZATION.md) · [Security](./MOC-PAY-002A1-SECURITY-REVIEW.md) · [Accounting](./MOC-PAY-002A1-ACCOUNTING-AND-RECONCILIATION.md) · [CTO decisions](./MOC-PAY-002A1-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A1-CONTRACT-SPEC.md -->

Esto no es Solidity y no autoriza un despliegue. `MOCSettlement` no se reutiliza: ese contrato cobra desde el ejecutor, una pata por llamada, y no reparte el bruto del fan.

## Recomendación

Un contrato inmutable, desplegado en Base Sepolia (`84532`), con el USDC autorizado fijado en el constructor. Una función de compra hace, o revierte entera:

1. Comprueba la firma del compromiso, el vencimiento y que `orderId` no se usó.
2. Marca `orderId` como usado antes de mover tokens.
3. Tira del pagador el bruto exacto del USDC autorizado.
4. Empuja cada línea firmada a su dirección, por el importe exacto.
5. Comprueba que el saldo USDC del contrato volvió al valor previo.
6. Emite el evento de compra.

Si una transferencia falla, la transacción revierte. No queda saldo nuevo en el contrato por esa compra. No hay función de barrido, rescate, pausa ni cambio de lógica en esta recomendación.

## Llamada

El comprador envía la transacción. El contrato no acepta beneficiarios ni porcentajes fuera del compromiso firmado.

Datos que entran en la firma y en la llamada: `orderId`, `snapshotHash`, `payer`, `gross`, `expiresAt`, direcciones y unidades ya calculadas. El contrato recomputa el hash de esa lista y lo compara con el compromiso. Cambiar una dirección o una unidad invalida la firma.

`orderId` se usa una vez. El bruto tiene que ser mayor que cero y la suma de las unidades tiene que ser igual al bruto. El token de la llamada no es un parámetro libre: solo el USDC del constructor. `expiresAt` se compara con el timestamp del bloque. `payer` tiene que ser `msg.sender`.

## Evento

Nombre de diseño: `AtomicPurchaseExecuted`.

Lo emite solo después de las transferencias y de la comprobación de saldo. Campos mínimos: `orderId`, `snapshotHash`, `payer`, `gross`, hash de la distribución ejecutada, dirección del USDC.

Ese evento no basta para dar la compra por buena. El servidor exige además los `Transfer` de USDC de la misma transacción, como se describe en [seguridad](./MOC-PAY-002A1-SECURITY-REVIEW.md).

## Invariantes on-chain

- Un `orderId`, una ejecución.
- Suma de créditos igual al bruto tirado del pagador.
- El saldo USDC del contrato no aumenta por una compra exitosa.
- Ninguna línea paga a la dirección cero ni al propio contrato.
- El evento no existe si la transacción revirtió.
- Un `transfer` directo de USDC al contrato no ejecuta una compra y no se redistribuye.

## Lo que el contrato no hace

No conoce `ActorRef`. No calcula bps. No lee el kernel. No entrega archivos. No reembolsa. No llama a `MOCSettlement`.
