# MOC-PAY-001D — Informe de endurecimiento

| Field | Value |
|-------|-------|
| **Purpose** | Record the audit of the PAY-001C simulated vertical and the local corrections applied before any consolidation. |
| **Dependencies** | [PAY-001C implementation](./MOC-PAY-001C-IMPLEMENTATION.md) · [PAY-001C security](./MOC-PAY-001C-SECURITY-BOUNDARIES.md) · [Economic kernel](../backend-architecture/README.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Test evidence](./MOC-PAY-001D-TEST-EVIDENCE.md) · [Integration readiness](./MOC-PAY-001D-INTEGRATION-READINESS.md) · [Gaps to PAY-002](./MOC-PAY-001C-GAPS-TO-PAY-002.md) |

<!-- doc-id: payments/MOC-PAY-001D-HARDENING-REPORT.md -->

## Alcance

Auditoría y correcciones locales del vertical simulado en `feature/moc-pay-001c`, HEAD `ba53bf7d02b5f04f2cca3c58fe00bd4ca7b7f738`. `main` local permanece en el mismo commit. No hubo commit, push, merge, tag ni deploy. No se inició PAY-002. No se envió ninguna transacción.

Los documentos PAY-001A y PAY-001B no se reescribieron. El checkpoint `MOC-CHECKPOINT-01` sigue en su sitio. `prisma/dev.db` sigue ignorada y no se usó. No se añadieron migraciones en `prisma/migrations`.

## Persistencia de `sim_*`

El script que crea las tablas es `ensureSimulatedPaymentSchema` en `lib/domain/payments/simulation/service.ts`. El SQL está en `lib/domain/payments/simulation/schema.ts`. La conexión de prueba es el cliente Prisma instalado sobre el contenedor efímero de `acquireEphemeralPostgres` (`postgres:16-alpine`, base `moc_p4`, usuario `moc`, puerto local, autenticación `trust`). El ciclo de vida es el del contenedor: `releaseEphemeralPostgres` lo detiene. Las pruebas de carrera comparten ese contenedor y usan claves distintas.

Antes de cualquier DDL o lectura del vertical, la conexión viva debe cumplir todo esto a la vez:

- `MOC_PAY_SIMULATION=1` y `MOC_PAY_SIMULATION_EPHEMERAL=1`.
- `NODE_ENV` y `VERCEL_ENV` distintos de `production`.
- `MOC_SETTLEMENT_ADAPTER` vacío o `mock`. Cualquier otro valor, incluido `base`, se rechaza.
- `MOC_PAY_SIMULATION_DB_NAME` igual a `current_database()`, con forma `moc_p` más dígitos (`moc_p4`). Nombres como `moc_payments` o `moc_production` quedan fuera.
- `MOC_PAY_SIMULATION_DATABASE_URL` en loopback (`127.0.0.1`, `localhost` o `::1`) y con esa misma base.
- Si `DATABASE_URL` está definida, también debe ser loopback y apuntar a esa misma base. Una URL remota en el mismo proceso es configuración ambigua y se rechaza.
- `application_name` de la sesión igual a `moc_pay_simulation`.
- Ninguna otra base conectable que no sea `postgres` ni plantilla.

Las tablas tienen claves foráneas hacia la orden, unicidad de `(buyer_actor_ref, idempotency_key)`, unicidad global de `evidence_key`, unicidad del asiento `(order_id, account, direction, actor_ref)` e índices por `order_id`. La creación de la orden y la aceptación simulada van en una transacción. La expiración se confirma fuera de esa transacción para que un rollback no la deshaga. `FOR UPDATE` sigue serializando dos aceptaciones.

El rol del contenedor sigue siendo superusuario. Ese helper es compartido con otras pruebas y no se modificó. Un proceso local que hable con el puerto publicado puede saltarse el guard de la aplicación. Eso no alcanza una base remota ni de producción mientras los controles de arriba fallen cerrados.

## Hallazgos

| Id | Severidad | Estado | Hallazgo |
| --- | --- | --- | --- |
| PAY1D-01 | HIGH | FIXED | El nombre `moc_p*` también aceptaba `moc_payments` y `moc_production`. El DDL ya no depende solo de ese prefijo. |
| PAY1D-02 | HIGH | FIXED | La respuesta HTTP devolvía el mensaje crudo del driver. Ahora solo salen códigos conocidos; el resto es `SIMULATION_FAILED`. |
| PAY1D-03 | MEDIUM | FIXED | Los POST con cookie no comprobaban `Origin`. Ahora rechazan un origen distinto, igual que las escrituras de studio. |
| PAY1D-04 | MEDIUM | FIXED | No había límite de escritura. Hay un límite local de 30 peticiones por minuto y actor. No es distribuido. |
| PAY1D-05 | MEDIUM | FIXED | Asientos, evidencia, conciliación y acceso no referenciaban la orden. Esas claves foráneas ya están en el DDL efímero. |
| PAY1D-06 | LOW | FIXED | Un adaptador distinto de `mock` y de vacío entraba en la simulación. Ahora se rechaza. |
| PAY1D-07 | LOW | FIXED | `download` no comprobaba al actor. Ahora exige la orden de esa sesión y sigue sin devolver archivo. |
| PAY1D-08 | LOW | FIXED | La clave de idempotencia y la de evidencia no tenían longitud máxima. El tope es 200 caracteres. |
| PAY1D-09 | MEDIUM | DEFERRED | El contenedor efímero usa `trust` y un rol superusuario. Cambiarlo exige tocar el helper compartido. Fuera de este alcance. |
| PAY1D-10 | LOW | DEFERRED | El límite de tasa no se comparte entre procesos. La decisión de un límite distribuido sigue abierta, como en studio. |
| PAY1D-11 | INFORMATIONAL | OPEN | El checkout público y los másters en `public/assets` no cambian. Siguen fuera de este vertical. |
| PAY1D-12 | INFORMATIONAL | OPEN | `priceUsdc` sigue siendo `Float` en el catálogo. La simulación convierte una vez y el resto del cálculo usa enteros del kernel. |

## Integridad económica

El snapshot sigue saliendo de `recordRevenue` en memoria, con la política vigente de 1000 bps, comisión de conveniencia 0 y `allocateByBps`. El histórico de 500 bps no se reescribe. La redención de 0 bps no se invoca. No hay escritura en `EconomicRevenue`, ni liquidación real, ni saldo retirable. `availableUnits` y `custodiedUnits` quedan en `0`. `funding` en la respuesta es `null`.

## Marcador

`MOC_PAY_001D_CONDITIONAL`
