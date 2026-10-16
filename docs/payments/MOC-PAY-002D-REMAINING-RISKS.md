# MOC-PAY-002D — Riesgos residuales

| Field | Value |
|-------|-------|
| **Purpose** | Catalogar riesgos abiertos tras la fundación de evidencia y conciliación, sin declarar readiness de mainnet. |
| **Dependencies** | [Persistence](./MOC-PAY-002D2-PERSISTENCE-ARCHITECTURE.md) · [Finality](./MOC-PAY-002D3-FINALITY-POLICY.md) · [PAY-002C readiness](./MOC-PAY-002C-INTEGRATION-READINESS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Test evidence](./MOC-PAY-002D-INTEGRATION-TEST-EVIDENCE.md) |

<!-- doc-id: payments/MOC-PAY-002D-REMAINING-RISKS.md -->

## Abiertos (no HIGH/CRITICAL de este corte)

| ID | Severidad | Riesgo |
| --- | --- | --- |
| D-01 | MEDIUM | Ascendencia `parentHash` implementada en mock; operadores reales aún no cableados. |
| D-02 | MEDIUM | Token USDC y firmante operativo siguen sin decisión CTO. |
| D-03 | MEDIUM | Migración local no autorizada aún para entornos compartidos. |
| D-04 | MEDIUM | Fondos enviados directo al contrato siguen retenidos (sin sweep). |
| D-05 | LOW | Fingerprint de bytecode es placeholder; no sustituye auditoría de despliegue. |
| D-06 | LOW | Conciliación asume alineación opcional `ActorRef` ↔ dirección; sin ella marca incompleto. |

## Decisiones CTO pendientes

1. Autorizar `migrate` de evidencias en un entorno no compartido de staging.
2. Cerrar dirección de token Base Sepolia y custodia del firmante.
3. Criterio de finalidad aceptable antes de cualquier `funding=verified`.
4. Semántica contable de transferencias ya ejecutadas on-chain (reconocimiento vs. nuevo payout).

## Implementado / simulado / pendiente

| Pieza | Estado |
| --- | --- |
| Verificador offline | Implementado |
| Persistencia + unicidad | Implementado (PGlite) |
| RPC | Mock determinista |
| Finalidad | Política + mock |
| Conciliación | Preview tipado |
| RPC real / funding verified / settlement | Pendiente y prohibido aquí |
