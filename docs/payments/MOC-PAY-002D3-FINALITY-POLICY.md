# MOC-PAY-002D.3 — Política de finalidad Base Sepolia

| Field | Value |
|-------|-------|
| **Purpose** | Especificar la evaluación de finalidad con dos fuentes RPC independientes sobre evidencias sintéticas o mock. |
| **Dependencies** | [PAY-002D.1 finality](./MOC-PAY-002D1-FINALITY-INTERFACE.md) · [RPC adapter](./MOC-PAY-002D3-RPC-ADAPTER-CONTRACT.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Persistence](./MOC-PAY-002D2-PERSISTENCE-ARCHITECTURE.md) · [Risks](./MOC-PAY-002D-REMAINING-RISKS.md) |

<!-- doc-id: payments/MOC-PAY-002D3-FINALITY-POLICY.md -->

## Función

`evaluateBaseSepoliaFinality` exige:

1. `chainId` 84532 en ambas fuentes.
2. Cabecera del bloque observado con el mismo hash en ambas.
3. Punta `finalized` disponible y coincidente.
4. Bloque de compra ≤ punta finalizada.
5. Discrepancia → `FINALITY_CONFLICT`.
6. Tip o cabecera ausente / proveedor caído → `FINALITY_PENDING`.

No se inventa un número de confirmaciones. `finalized` del nodo no se presenta como irreversibilidad absoluta de L1.

Si la ascendencia completa por `parentHash` no está disponible en el adaptador, la política puede devolver `FINALITY_PENDING` (`ANCESTRY_INSUFFICIENT`) en lugar de afirmar inclusión profunda.
