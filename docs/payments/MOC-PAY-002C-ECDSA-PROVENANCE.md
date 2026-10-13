# MOC-PAY-002C — Procedencia de ECDSA

| Field | Value |
|-------|-------|
| **Purpose** | Demostrar de qué archivo sale la recuperación de firma y qué se modificó. |
| **Dependencies** | [Audit](./MOC-PAY-002C-CONTRACT-SECURITY-AUDIT.md) · [EIP-712 spec](./MOC-PAY-002A2-EIP712-SPEC.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Static analysis](./MOC-PAY-002C-STATIC-ANALYSIS.md) · [Cross-language](./MOC-PAY-002C-EIP712-CROSS-LANGUAGE.md) |

<!-- doc-id: payments/MOC-PAY-002C-ECDSA-PROVENANCE.md -->

## Archivo

| Campo | Valor |
| --- | --- |
| Ruta local | `contracts/src/purchase/vendor/ECDSA.sol` |
| Origen | `https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v5.0.2/contracts/utils/cryptography/ECDSA.sol` |
| Etiqueta | `v5.0.2` |
| Licencia | MIT |
| SHA-256 | `37828cb50b47bcc51c7b770bde15d5885d871ef1e67028057a0b788c3568726e` |

El SHA-256 del archivo local y el del raw de esa etiqueta coinciden. `cmp` no encontró diferencias. El comentario de cabecera del upstream dice «last updated v5.0.0»: es el texto del tag `v5.0.2`, no un archivo distinto.

PAY-002B había vendorizado un recorte. Esa copia tenía otro hash, `19bd68e2968a1ce6a2a0fecd69b898071ae0daed8ace0f68dc05df96dc605ad5`. Ya no está.

## Comportamiento verificado

La función `tryRecover(hash, v, r, s)` rechaza `s` por encima de la mitad del orden. Si `ecrecover` devuelve `address(0)`, el error es `ECDSAInvalidSignature`.

| Caso | Resultado en la librería |
| --- | --- |
| Firma de 65 bytes con `v` 27 o 28 y `s` bajo | Recupera el firmante de prueba. |
| 64 o 66 bytes en `recover(bytes)` | `ECDSAInvalidSignatureLength`. |
| Forma compacta `r, vs` con `s` bajo | Recupera el mismo firmante. `purchase` no recibe esa forma. |
| `v` igual a 0, 1 o 29 | `ECDSAInvalidSignature` en este EVM. |
| `s` alto | `ECDSAInvalidSignatureS`. |

`purchase` añade, antes de llamar a la librería, el rechazo de `v` distinto de 27 o 28. Eso no modifica el archivo upstream.
