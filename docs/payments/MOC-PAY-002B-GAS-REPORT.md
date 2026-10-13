# MOC-PAY-002B — Gas local

| Field | Value |
|-------|-------|
| **Purpose** | Comparar el gas local de `purchase` con el presupuesto provisional de 2 000 000, sin presentarlo como costo de Base Sepolia. |
| **Dependencies** | [Implementation](./MOC-PAY-002B-CONTRACT-IMPLEMENTATION.md) · [Recipients](./MOC-PAY-002A2-RECIPIENTS-AND-GAS.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Tests](./MOC-PAY-002B-TEST-EVIDENCE.md) · [Security](./MOC-PAY-002B-SECURITY-FINDINGS.md) |

<!-- doc-id: payments/MOC-PAY-002B-GAS-REPORT.md -->

Medición en EVM local de Foundry, token `MockUSDC`, optimizador 200, EVM `paris`. No es una medición de Base Sepolia ni del USDC candidato.

Presupuesto provisional: 2 000 000 de gas. El tope de 16 líneas no se modificó.

## Ejecución de `purchase`

Cifra del trazador de Foundry para la llamada, y cifra de `gasleft` alrededor de la misma llamada. La segunda incluye el coste de medir.

| Destinatarios | Gas de la llamada | `gasleft` de la prueba | Frente a 2 000 000 |
| --- | ---: | ---: | --- |
| 1 | 135 023 | 140 724 | Dentro |
| 4 | 212 522 | 218 631 | Dentro |
| 8 | 287 377 | 294 036 | Dentro |
| 16 | 471 150 | 478 856 | Dentro |

Con 16 destinatarios quedan más de 1,5 millones de gas respecto del presupuesto, en este mock. Eso no autoriza a tratar el número como costo real.

## Componentes medidos aparte

Estas sondas no se suman a la llamada. Cada una es una transacción de prueba distinta y paga su propio overhead. Por eso el gas aislado de transferencias puede superar el gas de `purchase`, donde el token ya está caliente.

| Componente | Cómo se midió | Gas local |
| --- | --- | ---: |
| Verificación de firma | `ECDSA.recover` aislado | 3 667 |
| Almacenamiento | Primera escritura de un mapping equivalente | 44 348 |
| `transferFrom` de `MockUSDC` | Una llamada aislada | Incluido en la fila siguiente |
| Transferencias ERC-20 | Un `transferFrom` más N `transfer`, aislados | 1: 109 999 · 4: 266 188 · 8: 474 440 · 16: 890 944 |

El gas que se compara con el presupuesto es el de la llamada `purchase`, no la suma de las sondas.

## Límite

Dieciséis líneas quedan por debajo de 2 000 000 en este EVM local y con este mock. El tope se mantiene. Una medición contra el token candidato, cuando exista una dirección aprobada, puede dar otra cifra. Hasta entonces el presupuesto de Sepolia sigue sin observar.
