# MOC-PAY-002B — Contrato de integración para el backend

| Field | Value |
|-------|-------|
| **Purpose** | Fijar la superficie que el backend podrá usar más adelante, sin escribir evidencia, revenue ni settlement en esta fase. |
| **Dependencies** | [Implementation](./MOC-PAY-002B-CONTRACT-IMPLEMENTATION.md) · [Verification](./MOC-PAY-002A2-VERIFICATION-AND-FINALITY.md) · [Accounting](./MOC-PAY-002A2-ACCOUNTING-INVARIANTS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [EIP-712](./MOC-PAY-002A2-EIP712-SPEC.md) · [Security](./MOC-PAY-002B-SECURITY-FINDINGS.md) |

<!-- doc-id: payments/MOC-PAY-002B-BACKEND-INTEGRATION-CONTRACT.md -->

Esto no está implementado en la aplicación. No crea `PaymentEvidence`, `EconomicRevenue`, `EconomicEntitlement`, `MOCSettlement` ni `ContentAccessGrant`. No modifica el simulador.

## Llamada

```text
purchase(
  Authorization {
    bytes32 orderId,
    bytes32 snapshotHash,
    address payer,
    address token,
    uint256 grossAmount,
    uint256 expiresAt,
    bytes32 recipientsHash,
    uint32 policyVersion,
    bytes32 policyIdHash
  },
  Recipient[] { address account, uint256 amount },
  uint8 v,
  bytes32 r,
  bytes32 s
)
```

El pagador envía la transacción. El servidor aporta la firma y la lista. La lista tiene que producir el `recipientsHash` firmado, en orden creciente de dirección, con importes del snapshot. El contrato no recalcula participaciones.

## Pasos que el backend hará después

1. Autorización EIP-712. Dominio `Music On Chain Atomic Purchase`, versión `1`, cadena del despliegue y dirección del contrato. `policyVersion` 2 y `policyIdHash = keccak256` de los bytes UTF-8 de `moc-product-fee-v2` cuando la venta use esa política. La clave de firma no se define en esta fase.
2. Construcción de parámetros. `orderId` y `snapshotHash` salen de la orden guardada. Cada línea es la dirección de cobro y las unidades mínimas ya asignadas por el kernel. El bruto es la suma. Máximo 16 líneas.
3. Simulación de compra. Una llamada local, sin difundir, para ver si `purchase` revertiría. No marca la orden como pagada.
4. Recepción de un `txHash` candidato. Lo envía el cliente. No fija el estado de cobro.
5. Verificación independiente. Recibo exitoso, código del contrato, evento `AtomicPurchaseExecuted` con el `orderId` y el `snapshotHash` guardados, y logs `Transfer` del token autorizado: del pagador al contrato por el bruto y del contrato a cada dirección por las unidades guardadas. El evento solo no alcanza.
6. Conciliación. Comparar las unidades del kernel con esos logs, en la misma transacción de base de datos que reconozca el cobro. No abrir un `SettlementIntent` para volver a pagar por `MOCSettlement`.

## Lo que esta superficie no hace

No elige la dirección de USDC. No custodia la clave. No declara finality. No escribe estados `EVIDENCE_*`. Un `txHash` candidato sigue siendo candidato hasta la verificación de una fase posterior.
