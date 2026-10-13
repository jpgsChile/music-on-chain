# MOC-PAY-002A.2 — Destinatarios y gas

| Field | Value |
|-------|-------|
| **Purpose** | Justificar un tope de 16 líneas por compra y las reglas de la lista, sin cambiar el reparto del kernel. |
| **Dependencies** | [PAY-002A.1 beneficiaries](./MOC-PAY-002A1-BENEFICIARY-POLICY.md) · [EIP-712 spec](./MOC-PAY-002A2-EIP712-SPEC.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [ERC-20](./MOC-PAY-002A2-ERC20-SECURITY.md) · [Decision matrix](./MOC-PAY-002A2-CTO-DECISION-MATRIX.md) |

<!-- doc-id: payments/MOC-PAY-002A2-RECIPIENTS-AND-GAS.md -->

El kernel sigue siendo la única fuente de unidades. `allocateByBps` no se reimplementa. El tope no redistribuye: si no cabe, la orden no se firma.

## Tope de 16

Las 16 líneas incluyen la de MOC. Quedan como máximo 15 colaboradores más la tesorería.

Justificación técnica, no una medición en Sepolia:

- Cada línea es una llamada externa a `transfer` del USDC, más un `transferFrom` del bruto. El coste crece de forma lineal con la lista.
- Un ERC-20 con blacklist y dos escrituras de saldo se mueve en decenas de miles de gas por llamada, no en cientos de miles. Dieciséis transferencias más el cobro, la firma y el evento quedan en una banda por debajo de dos millones de gas si cada llamada se acota de forma conservadora en 80 000 gas. Esa cota es un techo de diseño para rechazar listas patológicas. No es un dato medido en Base.
- El tope no existe porque el bloque de Base sea pequeño. Existe para que el peor caso del comprador y la superficie a auditar sean fijos.
- Por encima de 16 el servidor no firma y el contrato revierte. No se parte la compra en varias transacciones.

Antes de mainnet hace falta una medición de gas en un entorno local con el USDC candidato o un doble de la misma interfaz. Hasta esa medición, 16 es el tope de la POC, no un límite de producción aprobado.

## Reglas de la lista

| Regla | Efecto |
| --- | --- |
| Orden | Direcciones estrictamente crecientes. Sin reordenación silenciosa. |
| Repetidas | Revierten. También se rechazan al firmar si dos `ActorRef` comparten dirección. |
| Importe cero | Revierte. Una línea en cero no reserva hueco. |
| `uint256` | Cada importe es mayor que cero y menor o igual que el bruto. La suma usa aritmética que revierte si desborda. La suma tiene que ser exactamente el bruto. |
| Dirección nula o el propio contrato | Revierte. |
| Longitud | De 1 a 16, tesorería incluida. |
| Wallet ausente o binding no `VIGENTE` al abrir | El servidor no firma. |
| Snapshot vencido | `expiresAt` superado: el contrato revierte. |
| Wallet cambiada después de la firma | No altera la lista firmada. Otra orden puede usar la wallet nueva. |

El gas de una lista corta no se optimiza fundiendo líneas. Fundirlas ocultaría dos `ActorRef` detrás de una dirección y rompería la conciliación por línea.
