# MOC-PAY-002A.2 — USDC y reparto

| Field | Value |
|-------|-------|
| **Purpose** | Especificar el flujo atómico de ERC-20 y el trato de los tokens que no pasan por la compra. |
| **Dependencies** | [PAY-002A.1 contract](./MOC-PAY-002A1-CONTRACT-SPEC.md) · [Recipients](./MOC-PAY-002A2-RECIPIENTS-AND-GAS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Verification](./MOC-PAY-002A2-VERIFICATION-AND-FINALITY.md) · [Decision matrix](./MOC-PAY-002A2-CTO-DECISION-MATRIX.md) |

<!-- doc-id: payments/MOC-PAY-002A2-ERC20-SECURITY.md -->

El contrato acepta un solo token, el del constructor. No hay parámetro para elegir otro. Un símbolo `USDC` en un contrato distinto no se acepta.

## Orden dentro de la transacción

1. Validar dominio, firma, `payer == msg.sender`, vencimiento, token, lista y suma.
2. Marcar `orderId` consumido. Si ya lo estaba, revertir.
3. Anotar el saldo USDC del contrato.
4. `transferFrom` del pagador al contrato por `grossAmount`. El aumento de saldo tiene que ser exactamente ese bruto. Si el token retiene comisión, revierte.
5. `transfer` de cada línea, en el orden canónico, por su importe. Cada baja de saldo tiene que ser exacta.
6. El saldo final tiene que ser el anotado en el paso 3. La compra no deja USDC nuevo en el contrato. El USDC que ya estuviera, por un envío directo anterior, se queda donde estaba y no se usa para pagar líneas.
7. Emitir `AtomicPurchaseExecuted`.

Cualquier fallo revierte la transacción completa, incluida la marca de orden. No hay reparto parcial.

## Controles

Usar el patrón de transferencia que revierte si el token devuelve `false`, y que exige el delta de saldo. No basta con el booleano: un token no estándar puede devolver `true` y mover otra cantidad.

Reentrancy: la marca de orden y el candado van antes de las llamadas externas. El USDC autorizado no debe llamar al destinatario. Si un token futuro lo hiciera, el candado y la marca consumida lo paran, y además ese token no sería el del constructor.

No se aceptan tokens arbitrarios ni un `approve` hacia un activo elegido por el comprador.

## Envío directo

Un `transfer` de USDC al contrato, fuera de la compra, aumenta el saldo y no emite `AtomicPurchaseExecuted`. Esos tokens no son una orden. No hay función de barrido en este diseño. Pueden quedar atrapados. La recuperación no se implementa sin una decisión del CTO, y hoy esa recuperación está bloqueada. El paso 6 impide que la compra siguiente se apropie de ese saldo o que el saldo extra haga fallar la igualdad: la compra solo mira el delta de su propio cobro y exige volver al saldo previo, sea cual sea.
