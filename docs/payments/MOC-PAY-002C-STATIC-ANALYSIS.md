# MOC-PAY-002C — Análisis estático

| Field | Value |
|-------|-------|
| **Purpose** | Registrar Slither y las advertencias del compilador, sin tratar el resultado automático como auditoría de mainnet. |
| **Dependencies** | [Audit](./MOC-PAY-002C-CONTRACT-SECURITY-AUDIT.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [ECDSA](./MOC-PAY-002C-ECDSA-PROVENANCE.md) · [Readiness](./MOC-PAY-002C-INTEGRATION-READINESS.md) |

<!-- doc-id: payments/MOC-PAY-002C-STATIC-ANALYSIS.md -->

Slither 0.11.6 se instaló en `/tmp/pypackages`. No se añadió al proyecto. Comando: `python3 -m slither contracts/src/purchase/MOCAtomicPurchase.sol`. Compiló con Foundry y solc 0.8.24. No hubo hallazgos HIGH ni CRITICAL.

| Detector | Clasificación | Justificación |
| --- | --- | --- |
| `uninitialized-local` en `sum` y `previous` | INFORMATIONAL, falso positivo | En Solidity esas variables nacen en cero. El bucle no usa `previous` en la primera línea. |
| `timestamp` | INFORMATIONAL, aceptado | El vencimiento es `block.timestamp > expiresAt`, como fija la spec. |
| `assembly` | INFORMATIONAL | El ensamblado del digest y del struct hash coincidió con viem. El ensamblado de la llamada reenvía el revert del token. El de ECDSA es el upstream. |
| `pragma` y `solc-version` | INFORMATIONAL, falso positivo sobre el binario usado | ECDSA declara `^0.8.20` porque así viene el archivo. `foundry.toml` compila con 0.8.24. |
| `low-level-calls` | INFORMATIONAL, por diseño | `balanceOf`, `transfer` y `transferFrom` se llaman por selector para no acoplar una interfaz y para poder exigir el delta de saldo. |

solc 0.8.24 compiló el contrato sin advertencias en la corrida final. Una advertencia de mutabilidad en un test de firma se corrigió marcando la función como `view`.

Foundry no aporta otro analizador estático. Slither no sustituye una auditoría independiente.
