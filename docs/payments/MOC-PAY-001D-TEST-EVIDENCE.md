# MOC-PAY-001D — Evidencia de pruebas

| Field | Value |
|-------|-------|
| **Purpose** | Record which checks ran against the hardened simulation vertical and which suites were left unrun. |
| **Dependencies** | [Hardening report](./MOC-PAY-001D-HARDENING-REPORT.md) · [PAY-001C test matrix](./MOC-PAY-001C-TEST-MATRIX.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Integration readiness](./MOC-PAY-001D-INTEGRATION-READINESS.md) |

<!-- doc-id: payments/MOC-PAY-001D-TEST-EVIDENCE.md -->

## Ejecutadas

Entorno: PostgreSQL efímero local (`moc_p4` en `127.0.0.1`), sin `prisma/dev.db` y sin credenciales compartidas. Prisma Client v7.4.0 generado desde el schema existente. `tsc --noEmit` terminó sin errores.

| Suite | Resultado |
| --- | --- |
| `lib/domain/payments/simulation/guard.test.ts` | 4 pruebas pasadas. Prefijo insuficiente, URL remota, producción, adaptador desconocido, error opaco y límite local. |
| `lib/domain/payments/simulation/simulation.postgres.test.ts` | 18 pruebas pasadas. Incluye carrera de creación, carrera de aceptación, base hermana, conexión sin `application_name`, origen cruzado y descarga de otro actor. |
| `lib/domain/economics/economics.test.ts` | 24 pruebas pasadas. |
| `lib/domain/economics/integrity.test.ts` | 13 pruebas pasadas. La carrera que choca con la unicidad de `EconomicRevenue` es el caso esperado. |
| `lib/domain/economics/persist.test.ts` | 4 pruebas pasadas. Adaptador mock, sin cadena. |
| `lib/c-bind/engine.test.ts` | 21 pruebas pasadas. |
| `lib/auth/sessionAuthority.postgres.test.ts` | 3 pruebas pasadas. PostgreSQL efímero. |
| `lib/domain/sovereignty/integrity.test.ts` | 7 pruebas pasadas. |
| `lib/domain/sovereignty/postgresConcurrency.test.ts` | 7 pruebas pasadas. PostgreSQL efímero. |
| `lib/pilot/pilot.e2e.test.ts` | 1 prueba pasada. Sin transacción de cadena. |

Total de estas suites: 102 pruebas pasadas. `node scripts/docs-validate.mjs` aceptó 112 documentos, sin avisos.

## No ejecutadas

Estas suites envían transacciones o salen de la red local de prueba. Quedan `NOT_EXECUTED`. Esta evidencia no es cobertura completa.

| Suite | Motivo |
| --- | --- |
| `npm run test:e2e` | Contrato local, integración y matriz EVM. Envían transacciones. |
| `npm run test:fork` | Fork de Sepolia. |
| `npm run test:sepolia` | Red viva. |
| `npm run test:contracts` | `forge test`. |
| `npm test` | No se lanzó el script completo. Incluye el build del harness y el resto de Vitest. Las suites de arriba se ejecutaron por archivo. |

## Reproducir

Hacen falta Node, npm, Docker y el cliente Prisma generado. No hace falta `prisma/dev.db` ni una `DATABASE_URL` compartida.

```text
MOC_PAY_SIMULATION=1
MOC_PAY_SIMULATION_EPHEMERAL=1
MOC_SETTLEMENT_ADAPTER=mock
MOC_PAY_SIMULATION_DB_NAME=moc_p4
MOC_PAY_SIMULATION_DATABASE_URL=postgresql://moc@127.0.0.1:<puerto>/moc_p4?application_name=moc_pay_simulation
```

El puerto lo asigna `acquireEphemeralPostgres`. La URL marcada la arma `simulationDatabaseUrl`. Al terminar, `releaseEphemeralPostgres` detiene el contenedor. La prueba que crea `moc_shared` la elimina en el mismo caso.
