# MOC-PAY-002A.2 — Matriz de decisiones

| Field | Value |
|-------|-------|
| **Purpose** | Cerrar qué queda condicionalmente fijado para una POC local y qué sigue sin aprobación para firmar, desplegar o ir a mainnet. |
| **Dependencies** | [PAY-002A.1 decisions](./MOC-PAY-002A1-CTO-DECISIONS.md) · [EIP-712 spec](./MOC-PAY-002A2-EIP712-SPEC.md) · [Signer](./MOC-PAY-002A2-SIGNER-SECURITY.md) · [Verification](./MOC-PAY-002A2-VERIFICATION-AND-FINALITY.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Recipients](./MOC-PAY-002A2-RECIPIENTS-AND-GAS.md) · [ERC-20](./MOC-PAY-002A2-ERC20-SECURITY.md) · [Accounting](./MOC-PAY-002A2-ACCOUNTING-INVARIANTS.md) · [PAY-002B implementation](./MOC-PAY-002B-CONTRACT-IMPLEMENTATION.md) |

<!-- doc-id: payments/MOC-PAY-002A2-CTO-DECISION-MATRIX.md -->

`CONDITIONALLY_APPROVED` significa: suficiente para escribir el contrato en local y probarlo con un token de prueba y sin despliegue. No es una aprobación de mainnet, de clave real ni de fondos.

| # | Decisión | Clase | Condición |
| --- | --- | --- | --- |
| 1 | Contrato inmutable, sin proxy, pausa ni barrido | `CONDITIONALLY_APPROVED` | Solo como forma de la POC. Un admin de rotación no se añade. |
| 2 | Firmante fijo de testnet en el constructor | `CONDITIONALLY_APPROVED` | Dirección nueva. No reutiliza producción, artista ni tesorería. La clave no se crea en esta fase ni entra en Git. |
| 3 | Dónde vive esa clave | `REQUIRES_CTO_DECISION` | Hace falta un soporte fuera del repositorio antes de firmar algo real, aunque sea en Sepolia. |
| 4 | Tope de 16 líneas, tesorería incluida | `CONDITIONALLY_APPROVED` | Justificado como techo de gas y de auditoría. Falta medirlo. No es límite de mainnet. |
| 5 | Token autorizado | `REQUIRES_CTO_DECISION` | El constructor recibe una dirección. El candidato de Circle en Sepolia sigue sin fijarse en código. |
| 6 | Esquema EIP-712 de esta especificación | `CONDITIONALLY_APPROVED` | Dominio, struct y `recipientsHash` de [EIP-712](./MOC-PAY-002A2-EIP712-SPEC.md). |
| 7 | Finalidad por cabeza `finalized` en dos RPC | `CONDITIONALLY_APPROVED` | Algoritmo cerrado. Los proveedores concretos y su independencia siguen sin elegirse. Sin `finalized`, no hay `verified`. |
| 8 | Wallet ausente o binding no vigente | `CONDITIONALLY_APPROVED` | No se firma la orden. Un cambio posterior no reescribe la lista. |
| 9 | Fondos atrapados por `transfer` directo | `BLOCKED` | No hay barrido ni reembolso. |
| 10 | Evidencia de settlement | `CONDITIONALLY_APPROVED` | Los `Transfer` de la misma compra liquidan las líneas. `MOCSettlement` no vuelve a pagar. |
| 11 | Incidentes | `CONDITIONALLY_APPROVED` | Se anexan. No se reescriben asientos. |
| 12 | Auditoría antes de mainnet | `BLOCKED` | Ningún despliegue con valor, ni el paso a `8453`, sin auditoría independiente del bytecode. |
| 13 | Comisión vigente | `APPROVED` | 1000 bps, histórico 500, redención 0, `allocateByBps`. Ya estaba en el kernel. |

Implementar el contrato en local, contra esta especificación y sin desplegarlo, puede empezar. Firmar, desplegar en Sepolia o tocar mainnet no puede.
