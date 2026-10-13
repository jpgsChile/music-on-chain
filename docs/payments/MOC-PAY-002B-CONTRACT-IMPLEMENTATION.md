# MOC-PAY-002B — Contrato local de compra atómica

| Field | Value |
|-------|-------|
| **Purpose** | Describir el contrato local `MOCAtomicPurchase`, su esquema EIP-712 y las diferencias frente a la especificación de PAY-002A.2. |
| **Dependencies** | [EIP-712](./MOC-PAY-002A2-EIP712-SPEC.md) · [Recipients](./MOC-PAY-002A2-RECIPIENTS-AND-GAS.md) · [ERC-20](./MOC-PAY-002A2-ERC20-SECURITY.md) · [Decision matrix](./MOC-PAY-002A2-CTO-DECISION-MATRIX.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Tests](./MOC-PAY-002B-TEST-EVIDENCE.md) · [Gas](./MOC-PAY-002B-GAS-REPORT.md) · [Security](./MOC-PAY-002B-SECURITY-FINDINGS.md) · [Backend](./MOC-PAY-002B-BACKEND-INTEGRATION-CONTRACT.md) · [PAY-002C audit](./MOC-PAY-002C-CONTRACT-SECURITY-AUDIT.md) |

<!-- doc-id: payments/MOC-PAY-002B-CONTRACT-IMPLEMENTATION.md -->

Implementación local. No hay despliegue, ni transacción en red pública, ni dirección de USDC fijada en el código.

## Rutas

| Pieza | Ruta |
| --- | --- |
| Contrato | `contracts/src/purchase/MOCAtomicPurchase.sol` |
| Recuperación de firma | `contracts/src/purchase/vendor/ECDSA.sol` |
| Pruebas | `contracts/test/MOCAtomicPurchase.t.sol` |
| Cheatcodes de prueba | `contracts/test/helpers/Hevm.sol` |
| Token de prueba ya existente | `contracts/src/mocks/MockUSDC.sol` |

`MOCSettlement`, el kernel, el simulador PAY-001C, Prisma y el checkout público no se modificaron.

## Herramientas

| Herramienta | Versión | Efecto |
| --- | --- | --- |
| Foundry `forge` | 1.8.5 (`51a52c59cf`, 2026-10-05) | Instalado en `~/.foundry`. No entra en Git. |
| `solc` | 0.8.24, el que fija `foundry.toml` | Lo descarga Foundry en su caché local. |
| EVM | `paris` | La de `foundry.toml`. |
| Optimizador | activado, 200 runs | El perfil ya existente. |
| OpenZeppelin en npm | no añadido | La regla de `s` se vendorizó en un archivo. |
| Segunda toolchain EVM | no | Se reutiliza Foundry. |

## Forma del contrato

Inmutable. Sin proxy, sin pausa, sin administrador, sin barrido y sin retiro. El constructor recibe el token y el firmante, y rechaza `address(0)`. La dirección de USDC no está en el código: las pruebas inyectan `MockUSDC`.

`orderId` distinto de cero se marca consumido antes de mover el token. El reparto es atómico: cualquier fallo revierte también la marca. El saldo del contrato al terminar una compra válida es el saldo de apertura. Un envío directo previo permanece y no financia las líneas.

## EIP-712

Dominio: `Music On Chain Atomic Purchase`, versión `1`, `chainId` leído con `block.chainid` en el constructor, `verifyingContract = address(this)`. El separador queda inmutable.

```text
PurchaseAuthorization(bytes32 orderId,bytes32 snapshotHash,address payer,address token,uint256 grossAmount,uint256 expiresAt,bytes32 recipientsHash,uint32 policyVersion,bytes32 policyIdHash)
Recipient(address account,uint256 amount)
```

`recipientsHash` es `keccak256` de la concatenación de `keccak256(abi.encode(RECIPIENT_TYPEHASH, account, amount))`. La lista tiene de 1 a 16 líneas, direcciones distintas de cero y del propio contrato, orden creciente estricto, importes mayores que cero y suma exacta al bruto. El contrato no calcula porcentajes ni llama a `allocateByBps`.

La firma usa OpenZeppelin Contracts v5.0.2. PAY-002C reemplazó el recorte inicial por el archivo upstream byte a byte. La procedencia está en [PAY-002C ECDSA](./MOC-PAY-002C-ECDSA-PROVENANCE.md).

## Orden real de `purchase`

1. Rechazar `orderId` cero, vencimiento, pagador distinto de `msg.sender`, token distinto del constructor y orden ya consumida.
2. Validar beneficiarios, suma y `recipientsHash`.
3. Recuperar el firmante y exigir el del constructor.
4. Marcar `orderId`.
5. `transferFrom` del bruto y exigir que el saldo suba exactamente esa cantidad.
6. Transferir cada línea y exigir que el saldo baje exactamente ese importe.
7. Exigir que el saldo final sea el de apertura.
8. Emitir `AtomicPurchaseExecuted`.

El candado de reentrada se toma antes de cualquier llamada externa.

## Evento

```text
event AtomicPurchaseExecuted(
    bytes32 indexed orderId,
    bytes32 snapshotHash,
    address indexed payer,
    address indexed token,
    uint256 grossAmount,
    bytes32 recipientsHash,
    uint32 policyVersion,
    bytes32 policyIdHash
)
```

Se emite una vez, después del reparto. No prueba por sí solo los movimientos de USDC. Esa comprobación queda para una fase posterior, sobre los logs `Transfer` del mismo recibo.

## Diferencias frente a PAY-002A.2

| Punto | Spec | Implementación |
| --- | --- | --- |
| `chainId` | `block.chainid` | Se lee en el constructor y el separador queda fijo. Una firma de otra cadena no verifica. |
| Orden de la firma | Autorización y después beneficiarios | La lista se valida antes de ECDSA. La marca de consumo sigue estando antes del token. |
| Hash del struct | `abi.encode` | Ensamblado equivalente, comprobado porque las firmas de prueba se construyen con `abi.encode` y las compras válidas pasan. |
| SafeERC20 | Primitiva auditada si está disponible | No está en el repositorio. La llamada burbujea el revert, rechaza `false` y acepta retorno vacío, y además exige el delta de saldo. |
| Token | Dirección inyectada | `MockUSDC` solo en el despliegue de prueba. |
| Tope de 16 | Provisional, sin medir | Medido en EVM local con el mock. No se cambió el tope. |

## Fuera de este módulo

No se escribió `PaymentEvidence`, `EconomicRevenue`, `EconomicEntitlement`, `MOCSettlement` ni `ContentAccessGrant`.
