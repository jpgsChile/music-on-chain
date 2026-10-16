# MOC-PAY-002D — Evidencia de pruebas de integración

| Field | Value |
|-------|-------|
| **Purpose** | Registrar comandos, suites y resultados de la fundación PAY-002D / 002D.2 / 002D.3. |
| **Dependencies** | [Persistence](./MOC-PAY-002D2-PERSISTENCE-ARCHITECTURE.md) · [Idempotency](./MOC-PAY-002D2-IDEMPOTENCY-CONCURRENCY.md) · [RPC](./MOC-PAY-002D3-RPC-ADAPTER-CONTRACT.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-16 |
| **Related Documents** | [Hub](../README.md) · [Adversarial D1](./MOC-PAY-002D1-ADVERSARIAL-TESTS.md) · [Risks](./MOC-PAY-002D-REMAINING-RISKS.md) |

<!-- doc-id: payments/MOC-PAY-002D-INTEGRATION-TEST-EVIDENCE.md -->

## Suites

| Suite | Ubicación |
| --- | --- |
| Verificador offline | `lib/domain/payments/evidence/*.test.ts` |
| Persistencia PGlite | `persistence/repository.test.ts` |
| Concurrencia PGlite | `persistence/concurrency.test.ts` |
| RPC mock | `rpc/mock.test.ts` |
| Finalidad Base Sepolia mock | `finality/policy.test.ts` |
| Conciliación | `reconcile/preview.test.ts` |
| Fundación adversarial | `foundation.adversarial.test.ts` |
| Regresión ABI / EIP-712 | `lib/domain/payments/atomicPurchase/*` |
| Foundry | `MOCAtomicPurchase*` |

## Entorno de persistencia

`openIsolatedPrisma()` (PGlite + migraciones locales). No SQLite de producto. No Neon/Supabase compartidos.

## Omisiones explícitas

- Fork / RPC públicos: no ejecutados.
- `migrate deploy` contra bases compartidas: no ejecutado.
- Settlement real / `EconomicRevenue` persistido: no ejecutado.
