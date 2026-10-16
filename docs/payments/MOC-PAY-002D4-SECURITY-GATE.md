# MOC-PAY-002D.4 — Security gate

| Field | Value |
|-------|-------|
| **Purpose** | Criterios fail-closed del hardening de evidencias financieras antes de cualquier integración RPC operativa. |
| **Dependencies** | [State machine](./MOC-PAY-002D4-EVIDENCE-STATE-MACHINE.md) · [Finality ancestry](./MOC-PAY-002D4-FINALITY-ANCESTRY.md) · [Accounting](./MOC-PAY-002D4-ACCOUNTING-SEMANTICS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Remaining risks](./MOC-PAY-002D-REMAINING-RISKS.md) |

<!-- doc-id: payments/MOC-PAY-002D4-SECURITY-GATE.md -->

## Controles verificados en este corte

| Control | Resultado |
| --- | --- |
| Sin `funding=verified` | OK |
| Sin settlement ejecutable en preview | OK |
| Sin RPC real / sockets | OK |
| Sin claves operativas | OK |
| Sin escritura EconomicRevenue | OK |
| Sin modificar MOCAtomicPurchase / Soroban / checkout | OK |
| Finalidad no solo por altura | OK (ascendencia parentHash) |
| Unicidad transaccional PostgreSQL | Probada en efímero real cuando Docker disponible |
| Operadores RPC independientes | OK (`SAME_OPERATOR` → CONFLICT) |

## Bloqueos de GO

- HIGH/CRITICAL abiertos.
- PostgreSQL real obligatorio no ejecutado.
- Finalidad confirmable solo por altura.
- Preview capaz de generar segundo settlement.

## Hallazgos residuales

MEDIUM: fingerprint de bytecode aún placeholder; token/firmante sin decisión CTO; migrate compartido no autorizado; ascendencia depende de la honestidad de dos operadores mock/reales.
