# Base Sepolia USDC observation

| Field | Value |
|-------|-------|
| **Purpose** | Record the read-only observation of chain 84532 and the Circle USDC candidate. |
| **Dependencies** | [Readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [Circle USDC addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses) · [Base docs](https://docs.base.org/) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Deployment plan](./MOC-PILOT-002A-CONTRACT-DEPLOYMENT-PLAN.md) · [001 configuration](./MOC-PILOT-001-BASE-SEPOLIA-CONFIGURATION.md) |

<!-- doc-id: pilot/MOC-PILOT-002A-BASE-SEPOLIA-VERIFICATION.md -->

Status: `OBSERVED_READ_ONLY`. Not activated. No financial value. No transaction was sent.

| Item | Observation |
| --- | --- |
| Provider | `https://sepolia.base.org` |
| Observed at | 2026-10-29T19:05:21.558Z |
| Method | `eth_chainId`, `eth_getCode`, `eth_call`, `eth_getStorageAt` |
| Chain id | 84532 (`0x14a34`) |
| Block | 51894254 |
| Block hash | `0xb07cd1f36805d81888bd9ba7f987756bcf3dedb23a0ebd44172caeaaef6b907f` |
| Parent hash | `0xf2c433a802127bb0d1fc80a8e6bdc134041708fba3f599154dc04cfe66adc28a` |
| Proxy | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` |
| Proxy bytecode | 1798 bytes, SHA-256 `e878b99fc0c17354c86c7edeb999c70c18cfd925abb0958496f027cbad996d28` |
| EIP-1967 implementation slot | empty |
| Implementation slot | `keccak256("org.zeppelinos.proxy.implementation")` |
| Implementation | `0xd74cc5d436923b8ba2c179b4bca2841d8a52c5b5` |
| Implementation bytecode | 23464 bytes, SHA-256 `9e410c49b2c8f98e4924d5cab8f07e734625c650c940a7ed600b376f010eba77` |
| Proxy admin | `0xd48f3032f64e3127883fda62bc2c47c698d6baf7` |
| name / symbol / decimals | USDC / USDC / 6 |
| `allowance` of an unrelated pair | 0 |
| `transferFrom` eth_call | reverted with `ERC20: transfer amount exceeds allowance`. State was not changed. |

The proxy hash is not the implementation identity. `MOCAtomicPurchase` must be constructed with the proxy address, because holders and allowances live there. The implementation can be replaced by the proxy admin. That upgradeability is a property of this token. It is not an approval to treat the token as active.

Explorer reference: `https://sepolia.basescan.org/address/0x036CbD53842c5426634e7929541eC2318f3dCF7e`. Source text was not fetched. Compatibility with the purchase contract is inferred from decimals 6, a reverting `transferFrom` when allowance is missing, and the contract's balance checks. It is not a completed purchase.
