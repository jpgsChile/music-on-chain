# MOC-PAY-001B — Modelo monetario

| Field | Value |
|-------|-------|
| **Purpose** | Fijar la representación exacta del dinero de una compra y separarla del ETH nativo, del gas y de las comisiones no aprobadas. |
| **Dependencies** | [Domain](./MOC-PAY-001B-DOMAIN.md) · [PAY-001A AS-IS](./MOC-PAY-001A-AS-IS.md) · `lib/domain/economics/money.ts` · `lib/domain/economics/policy.ts` · `lib/domain/economics/rounding.ts` |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Snapshot](./MOC-PAY-001B-ECONOMIC-SNAPSHOT.md) · [Ledger](./MOC-PAY-001B-LEDGER.md) · [CTO decisions](./MOC-PAY-001B-CTO-DECISIONS.md) |

<!-- doc-id: payments/MOC-PAY-001B-MONEY-MODEL.md -->

## Hecho observado

`Money` en `lib/domain/economics/money.ts` es `{ units: bigint, scale, asset }`. `assertSameAsset` impide sumar activos o escalas distintos. `priceToMinorUnits` rechaza un precio que no es exacto en la escala. `assessFees` calcula la comisión con división entera sobre el bruto. `allocateByBps` reparte el pool con mayor resto y cierra la suma al total.

El checkout no usa ese tipo. `parseEther` interpreta el precio como ether de 18 decimales y la interfaz lo llama USDC. `MusicRelease.priceUsdc` y `Participation.revenueSharePercent` son `Float`. La cotización de `lib/purchase.ts` asigna el residuo al último colaborador. El kernel no: usa `allocateByBps`.

`convenienceFeeBps` es 0 en v1, v2 y en la redención. No hay tipo de cambio en el kernel.

## Propuesta: identificador de activo

Un importe sin esta identidad no entra en una orden.

| Campo | Regla |
|-------|--------|
| `chainId` | Entero de la red que debe observar el verificador. Base Sepolia es `84532` en `sepoliaGuard.ts`. Base mainnet está prohibida en el adaptador de settlement actual (`MAINNET_FORBIDDEN`) |
| `network` | `base` para el pago de catálogo. `stellar` no es un valor válido de este pago (`STELLAR_PAYMENTS_NOT_ENABLED`) |
| `assetCode` | Símbolo de presentación. No basta para identificar el token |
| `tokenContract` | Dirección del contrato ERC-20. Vacío solo si el activo fuera nativo, y el activo nativo no es USDC |
| `decimals` | Los del contrato, no 18 por defecto. El adaptador Base exige `tokenDecimals === 6` para su configuración actual |
| `atomicUnits` | Entero no negativo en la unidad mínima del token. Es el único campo que se suma |

ETH nativo y USDC son activos distintos. Una orden en USDC no se cumple con un `value` en wei. No hay conversión en esta propuesta. Si en el futuro hubiera un tipo de cambio, hace falta una decisión explícita y un activo de origen y otro de destino. No se infiere aquí.

## Importes de una venta

Todos son `atomicUnits` del mismo activo. La base de la comisión vigente es el bruto, como en `assessFees` (`borneBy: "creator-pool"`).

| Concepto | Cálculo aprobado por la política actual |
|----------|-----------------------------------------|
| Bruto | Precio de la orden. Lo fija el servidor, no el cliente |
| Comisión MOC | `bruto * protocolFeeBps / 10000`, división entera. v2 usa 1000. Una fila histórica conserva 500 |
| Pool creativo | `bruto - comisión`. El resto de la división entera se queda en el pool, no se pierde |
| Comisión de proveedor | `convenienceFeeBps`, hoy 0, a cargo del comprador si alguna versión futura lo pone en la política. No se añade otra línea |
| Comisión de red | Gas. Fuera del bruto, fuera del pool y fuera de la comisión MOC. No se convierte en bps |
| Neto de obligaciones creativas | El pool después del reparto. No es el importe que el fan transfiere |
| Residuo | Lo reparte `allocateByBps` dentro del pool. La suma de partes más la comisión es el bruto cuando la conveniencia es 0 (`GROSS_NOT_CONSERVED` en caso contrario) |

El fan, en la estrategia que el CTO elija, paga el bruto en el token de la orden. La comisión no se suma encima: sale del bruto. La conveniencia en 0 no aumenta `buyerPays`. Eso ya es el comportamiento de `assessFees`.

## Quién paga el gas

**Hecho:** en el checkout el fan paga el gas del `eth_sendTransaction`. En el settlement Base el ejecutor paga el gas (`gas: 500_000n` en `viemPort.ts`). **Propuesta:** mantener esa separación. El gas no reduce los entitlements. Quién debe asumirlo en producción es decisión CTO; la recomendación técnica es no cargarlo al pool creativo y no llamarlo comisión MOC.

## Redondeo

La propuesta adopta el kernel, no el reparto de `lib/purchase.ts`.

1. Comisión: floor sobre el bruto.
2. Pool: bruto menos esa comisión.
3. Participaciones: `allocateByBps` sobre el pool. Cada parte hace floor. El sobrante de unidades se asigna de una en una al mayor resto. Empate: `actorRef` ascendente y, si persiste, el índice original.
4. Prohibido redondear cada porcentaje a centavos por separado y luego ajustar a mano.

`percentToBps` sigue siendo el puente mientras `revenueSharePercent` sea float. Si el porcentaje no es exacto en centésimas de punto, la orden no se abre (`SHARE_PRECISION_LOSS`). No se trunca en silencio.

## Ejemplo exacto

Activo ilustrativo USDC, escala 6. No es una orden real.

Bruto `10000000` (10 USDC). Política v2. Comisión `1000000`. Pool `9000000`. Participaciones 7000 y 3000 bps.

| Beneficiario | Unidades |
|--------------|----------|
| Tesorería, fuente `protocol` | `1000000` |
| Artista 7000 bps del pool | `6300000` |
| Colaborador 3000 bps del pool | `2700000` |
| Suma | `10000000` |

Polvo: bruto `10000001`. Comisión floor `1000000`. Pool `9000001`. Dos participantes a 5000 bps: floor `4500000` cada uno, sobra 1 unidad. El `actorRef` que ordena primero la recibe. La suma sigue en `10000001`.

Un pago observado de `9999999` contra un intent de `10000000` no es esa venta. No se prorratea el revenue. Un pago de `10000001` tampoco verifica esa orden. El excedente no compra otra unidad.

## Lo que no entra en la suma

- Gas en ETH.
- Un ingreso `declared` o `simulated`.
- Unidades de recompensa Fan Economy, aunque el campo `asset` diga USDC en una prueba. La política de redención dice que no son caja. No se suman con una venta de catálogo.
- Saldos por pagar y saldos custodiados. Son cuentas distintas en el [ledger](./MOC-PAY-001B-LEDGER.md).
