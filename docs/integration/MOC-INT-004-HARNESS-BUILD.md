# MOC-INT-004 harness build

| Field | Value |
|-------|-------|
| **Purpose** | Record how to compile the native Soroban test harness before the fifteen trust tests, and why the Rust toolchain is not pinned yet. |
| **Dependencies** | [Integration plan](./MOC-INT-001-PLAN.md) · [Stellar trust-native certification](../MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) · [Documentation Hub](../README.md) |
| **Status** | Draft |
| **Owner** | Architecture |
| **Last Updated** | 2026-10-13 |
| **Related Documents** | [Hub](../README.md) · [Integration plan](./MOC-INT-001-PLAN.md) · [Stellar trust-native certification](../MOC-STELLAR-TRUST-NATIVE-CERTIFICATION.md) |

<!-- doc-id: integration/MOC-INT-004-HARNESS-BUILD.md -->

## What the tests need

`lib/fan-economy/trust/trust.test.ts` and `lib/fan-economy/trust/trustFlow.test.ts` start a local process. The path is `process.cwd()` joined with `contracts/soroban/fan-economy-trust/target/debug/fan-economy-trust-harness`. That binary is a debug harness with the `testutils` feature. It is not the certified contract, not a release WASM, and not the Testnet deployment.

`Cargo.lock` pins `soroban-sdk` 28.0.0. This procedure does not update that lock or the contract sources.

## Command

From the repository root:

```text
npm run build:harness
```

That runs `node scripts/soroban/build-harness.mjs`, which executes:

```text
cargo build --locked --manifest-path contracts/soroban/fan-economy-trust/Cargo.toml --features testutils --bin fan-economy-trust-harness
```

`CARGO_TARGET_DIR` is set to `contracts/soroban/fan-economy-trust/target`, so an inherited target directory cannot hide the binary from the tests. The script does not set `RUSTFLAGS`. `npm test` and `npm run test:fan-economy:trust-flow` run this build first.

`contracts/soroban/**/target/` stays gitignored. A passing suite shows that this compiler produced a harness the tests can drive. It does not show byte equality with an older debug binary or with the certified WASM.

## Toolchain proposal, not applied

The locked `soroban-sdk` 28.0.0 crate declares `rust-version = "1.91.0"`. That is the minimum this procedure can accept. The active compiler on the audit machine is `rustc 1.98.1`, which is newer than that minimum. `rustup toolchain list` does not offer a separate 1.91.0 toolchain.

`rust-toolchain.toml` is not added. Pinning 1.98.1 would only record the compiler that happened to be installed. Pinning 1.91.0 waits until a `--locked` harness build is shown to succeed on that exact compiler.
