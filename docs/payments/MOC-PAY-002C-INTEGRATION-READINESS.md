# MOC-PAY-002C — Preparación para integrar

| Field | Value |
|-------|-------|
| **Purpose** | Decidir qué puede asumir una consolidación local y qué queda fuera de PAY-002D. |
| **Dependencies** | [Audit](./MOC-PAY-002C-CONTRACT-SECURITY-AUDIT.md) · [ABI](./MOC-PAY-002C-ABI-INTERFACE.md) · [Decision matrix](./MOC-PAY-002A2-CTO-DECISION-MATRIX.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Gas 002B](./MOC-PAY-002B-GAS-REPORT.md) · [Static analysis](./MOC-PAY-002C-STATIC-ANALYSIS.md) |

<!-- doc-id: payments/MOC-PAY-002C-INTEGRATION-READINESS.md -->

## Gas local después de las correcciones

Medición `gasleft` alrededor de `purchase` con `MockUSDC`, EVM `paris`, optimizador 200. No es un costo de Base Sepolia.

| Destinatarios | Gas |
| ---: | ---: |
| 1 | 147 334 |
| 4 | 234 802 |
| 8 | 322 999 |
| 16 | 533 480 |

Dieciséis líneas siguen dentro de 2 000 000. El tope no se cambió. El aumento frente a PAY-002B viene de las lecturas extra de saldo.

## Consolidación local

Se puede consolidar el módulo, las pruebas y estos documentos en commits locales cuando se pida. No hace falta otro cambio de contrato para esa consolidación. Siguen sin entrar `.agents/`, `skills-lock.json`, el documento final de arquitectura que está fuera de alcance, secretos y `prisma/dev.db`.

## PAY-002D

Puede usar la interfaz tipada para construir la autorización, el calldata y el contraste de logs. No puede desplegar, difundir transacciones, elegir la dirección de USDC, custodiar la clave ni escribir `EconomicRevenue`. El evento sigue sin ser prueba suficiente. Los fondos enviados directo al contrato siguen sin recuperación.

## Esta fase no hizo

No desplegó. No envió transacciones públicas. No activó el checkout. No modificó el kernel, `EconomicRevenue`, las migraciones ni los contratos Soroban. No leyó secretos ni `prisma/dev.db`. No creó commits.
