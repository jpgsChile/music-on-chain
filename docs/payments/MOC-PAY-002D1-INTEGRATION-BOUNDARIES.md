# MOC-PAY-002D.1 — Límites de integración

| Field | Value |
|-------|-------|
| **Purpose** | Delimitar el adaptador de solo lectura entre dominio de pagos y el verificador offline, sin segundo motor económico. |
| **Dependencies** | [Verifier architecture](./MOC-PAY-002D1-VERIFIER-ARCHITECTURE.md) · [PAY-002A domain](./MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md) · [PAY-002C readiness](./MOC-PAY-002C-INTEGRATION-READINESS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Evidence schema](./MOC-PAY-002D1-EVIDENCE-SCHEMA.md) · [Finality](./MOC-PAY-002D1-FINALITY-INTERFACE.md) · [Adversarial](./MOC-PAY-002D1-ADVERSARIAL-TESTS.md) |

<!-- doc-id: payments/MOC-PAY-002D1-INTEGRATION-BOUNDARIES.md -->

## Adaptador

`lib/domain/payments/evidence/adapters.ts` define vistas de solo lectura:

| Vista | Uso |
| --- | --- |
| `PurchaseOrderView` | Orden esperada del servidor. |
| `EconomicSnapshotView` | Snapshot inmutable ya persistido. |
| `PaymentEvidenceView` | Observación tipada tras `EVIDENCE_VALID` → estado `EVIDENCE_OBSERVED`. |
| `AtomicPurchaseExecutedView` | Campos del evento normalizado. |
| `Erc20TransferView` | Transferencias atribuidas. |
| `FinalityEvidence` | Entrada separada para finalidad. |

`expectedPurchaseFromDomain` exige coherencia orden/snapshot. `paymentEvidenceFromVerification` no escribe filas y no pone `funding`.

## Fuera de alcance

- Escritura de `EconomicRevenue` o `EconomicEntitlement`.
- Ejecución de `MOCSettlement` o apertura de `SettlementIntent`.
- Recálculo con `allocateByBps`.
- Activación de checkout público u otorgamiento de acceso.
- RPC reales, claves operativas, migraciones.
- Unicidad durable: queda para PostgreSQL en un corte posterior.

## Relación con PAY-002C

Se reutilizan el ABI versionado, `hashRecipientLines` y la noción de identidad `(chainId, txHash, logIndex)` de `settlementMatch`. El verificador añade ventanas multi-compra, ambigüedad → `INDETERMINATE` y la separación de finalidad.
