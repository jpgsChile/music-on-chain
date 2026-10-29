# MOC-PILOT-001 — Configuración Base Sepolia

| Field | Value |
|-------|-------|
| **Purpose** | Fail-closed configuration manifest for chain 84532. No secret, no deployment, no RPC call. |
| **Dependencies** | [PAY-002A.2 decision matrix](../payments/MOC-PAY-002A2-CTO-DECISION-MATRIX.md) · [Sepolia guard](../../lib/domain/economics/execution/base/sepoliaGuard.ts) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [CTO decisions](./MOC-PILOT-001-CTO-DECISIONS.md) · [Purchase flow](./MOC-PILOT-001-PURCHASE-FLOW.md) |

<!-- doc-id: pilot/MOC-PILOT-001-BASE-SEPOLIA-CONFIGURATION.md -->

`resolvePilotChainConfig` always returns `ready: false` and `activation: "CLOSED"`. Environment values cannot open it. Names that look like secrets are listed and their values are not copied into the result.

| Item | Proposed value | Activation |
| --- | --- | --- |
| chainId | 84532 | Documented. Mainnet 8453 is rejected by order construction. |
| USDC | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` | Candidate only. Circle's public address table, read 2026-10-29: https://developers.circle.com/stablecoins/usdc-contract-addresses |
| Decimals | 6 | Circle FiatToken convention. Bytecode was not read, so this is not an on-chain confirmation. |
| Financial value | None | Circle states testnet tokens are not backed. |
| MOCAtomicPurchase | null | Not deployed in this cycle. |
| Primary RPC | null | CTO must name an operator. |
| Secondary RPC | null | Must be a different operator. Same operator is a finality conflict. |
| EIP-712 signer | NOT_CONFIGURED | No key was generated or imported. |
| Treasury wallet | null | CTO must name the testnet receiving account. |
| Gas | Local purchases fit under 4_000_000 gas on Ganache. A Sepolia budget still needs a measured deploy. | Not a mainnet budget. |
| Finality | Two sources, parent-hash ancestry to a finalized head. Finalized on Base is not L1 irreversibility. | Policy exists. Endpoints do not. |

The candidate address is not hardcoded as the active settlement token. `bytecodeVerifiedOnChain` is false. A test token is not production USDC.

Local tests use chain id 31337 and `MockUSDC`, which is not this Circle token.
