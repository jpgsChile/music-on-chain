# Contract deployment plan

| Field | Value |
|-------|-------|
| **Purpose** | Describe how `MOCAtomicPurchase` would be deployed later, and the refusal that is implemented now. |
| **Dependencies** | [Readiness](./MOC-PILOT-002A-READINESS-REPORT.md) · [USDC observation](./MOC-PILOT-002A-BASE-SEPOLIA-VERIFICATION.md) · [Contract source](../../contracts/src/purchase/MOCAtomicPurchase.sol) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-29 |
| **Related Documents** | [Hub](../README.md) · [Signer](./MOC-PILOT-002A-SIGNER-AND-TREASURY.md) · [Runbook](./MOC-PILOT-002A-PREPRODUCTION-RUNBOOK.md) |

<!-- doc-id: pilot/MOC-PILOT-002A-CONTRACT-DEPLOYMENT-PLAN.md -->

The contract was not modified. It has no proxy, pause, or sweep. `token` and `signer` are immutable. The EIP-712 domain binds name, version `"1"`, chain id, and `address(this)`. `purchase` consumes `orderId`, checks expiry, `msg.sender`, token, recipient order, the recipients hash, and the signer. It pulls the gross amount and pays every line, or the transaction reverts. A second call with the same `orderId` reverts `AlreadyConsumed`.

`planAtomicPurchaseDeployment` compiles the certified sources with the existing optimizer settings and returns a keccak of the creation bytecode plus ABI-encoded constructor arguments. `broadcast` is false. `gasEstimate` is null because this cycle does not ask a public network for gas. Any network other than `local-dry-run` returns `DEPLOY_REFUSED`.

`scripts/pilot/plan-atomic-purchase.mjs` exits 2 unless `--network local-dry-run`, and even then it does not deploy.

## After a future authorization

1. Compare the local bytecode keccak with the deployed creation code.
2. Confirm the constructor token is the USDC proxy, not the implementation.
3. Confirm the constructor signer is the order signer, not the deployer, the treasury, or a fan.
4. Record chain id 84532, the contract address, and the block.
5. If the deploy transaction fails, do not reuse a partial address. Deploy again only with a new transaction and the same reviewed arguments.
6. Rollback of a successful deploy is operational: stop referring to that address. The contract cannot be paused. A compromised signer requires a new deployment.

No key is created by this plan. No Base Sepolia transaction was sent.
