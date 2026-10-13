# MOC-PAY-002A — Decisiones para el CTO

| Field | Value |
|-------|-------|
| **Purpose** | Separar lo ya vigente, lo que este diseño recomienda y lo que sigue sin aprobación antes de implementar el verificador. |
| **Dependencies** | [PAY-001B CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) · [Correlation](./MOC-PAY-002A-PAYMENT-CORRELATION.md) · [Finality](./MOC-PAY-002A-FINALITY-AND-REORG.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Verifier](./MOC-PAY-002A-VERIFIER-ARCHITECTURE.md) · [Domain](./MOC-PAY-002A-DOMAIN-AND-PERSISTENCE.md) · [Threat model](./MOC-PAY-002A-THREAT-MODEL.md) · [PAY-002A.1 decisions](./MOC-PAY-002A1-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-002A-CTO-DECISIONS.md -->

Una recomendación de esta página no es una aprobación. No reabre C-BIND/1, CDR-008, MASP/1 ni el contrato Soroban certificado.

Clases: `ALREADY_APPROVED`, `RECOMMENDED`, `REQUIRES_CTO_DECISION`, `BLOCKED`, `DEFERRED`.

| # | Tema | Clase | Qué queda fijado o propuesto |
| --- | --- | --- | --- |
| 1 | Comisión, histórico y redención | `ALREADY_APPROVED` | 1000 bps vigentes, 500 bps solo en filas ya guardadas, redención a 0 bps. `allocateByBps`. Sin segundo motor. |
| 2 | Quién escribe `verified` | `ALREADY_APPROVED` como regla de la ruta actual; `RECOMMENDED` como servicio nuevo | El cliente y `POST /api/economics/revenue` no pueden. El servicio de esta spec sí, solo tras la finalidad cerrada y en la misma transacción que el revenue. |
| 3 | Red del cobro | `REQUIRES_CTO_DECISION` | Hecho del adaptador: `8453` lanza `MAINNET_FORBIDDEN`. Recomendación que se mantiene: observar solo `84532`. |
| 4 | Contrato USDC de Base Sepolia | `REQUIRES_CTO_DECISION` | Candidato leído el 2026-10-13 en [USDC contract addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses): `0x036CbD53842c5426634e7929541eC2318f3dCF7e`. El de Base mainnet en la misma página es `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` y no sirve en Sepolia. No está en código. No se copia del frontend ni de un `.env`. Antes de implementar hay que volver a leer Circle y comprobar red, bytecode y `decimals()` en Base Sepolia. Si `decimals()` no es 6, se rechaza el candidato. |
| 5 | Correlación | `REQUIRES_CTO_DECISION` | Recomendación: alternativa D. A, la EOA de B y un C que retiene saldo no atribuyen sin custodia o sin ambigüedad. D depende de un contrato que esta fase no aprueba. |
| 6 | Custodia y cuenta 1200 | `REQUIRES_CTO_DECISION` | Recomendación que se mantiene: el cobro verificado no acredita disponible. 1200 sigue en cero. |
| 7 | Etapa de finalidad | `REQUIRES_CTO_DECISION` | Recomendación: la etapa «finalidad del batch en L1» publicada por Base, no un `N` de bloques L2 y no la ventana de retiro a Ethereum. Sin esa elección el verificador no escribe `verified`. |
| 8 | Contrato receptor | `REQUIRES_CTO_DECISION` | No hay ABI ni despliegue en esta fase. PAY-002B puede probar logs sintéticos. No puede verificar un pago vivo. |
| 9 | USDC enviado sin la función de pago | `BLOCKED` | Esos tokens no son una orden. No hay barrido ni reembolso. |
| 10 | Reembolso y compensación por reorg posterior a `verified` | `BLOCKED` | Sigue la fila 10 de PAY-001B. |
| 11 | Settlement a beneficiarios | `DEFERRED` en PAY-003 | Un cobro `verified` no llama a `MOCSettlement` ni marca entitlements cobrados. |
| 12 | RPC de producción | `REQUIRES_CTO_DECISION` | El proveedor, la segunda lectura y el secreto quedan fuera de este documento. |

PAY-002B no empieza mientras 3, 4, 5, 7 y 8 sigan abiertas. El diseño del verificador sí puede leerse y revisarse.
