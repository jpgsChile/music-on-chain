/**
 * Read-only observation of the Circle Base Sepolia USDC candidate.
 * The proxy bytecode hash is not the implementation identity.
 * Observation does not activate checkout or assign financial value.
 */
export const BASE_SEPOLIA_USDC_OBSERVATION = {
  status: "OBSERVED_READ_ONLY",
  activation: "CLOSED",
  financialValue: false,
  provider: "https://sepolia.base.org",
  observedAt: "2026-10-29T19:05:21.558Z",
  blockNumber: 51_894_254,
  blockHash: "0xb07cd1f36805d81888bd9ba7f987756bcf3dedb23a0ebd44172caeaaef6b907f",
  parentHash: "0xf2c433a802127bb0d1fc80a8e6bdc134041708fba3f599154dc04cfe66adc28a",
  chainId: 84532,
  proxy: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  proxyBytecodeSha256: "e878b99fc0c17354c86c7edeb999c70c18cfd925abb0958496f027cbad996d28",
  proxyBytecodeBytes: 1798,
  implementationSlot: "keccak256(org.zeppelinos.proxy.implementation)",
  implementation: "0xd74cc5d436923b8ba2c179b4bca2841d8a52c5b5",
  implementationBytecodeSha256: "9e410c49b2c8f98e4924d5cab8f07e734625c650c940a7ed600b376f010eba77",
  implementationBytecodeBytes: 23464,
  proxyAdmin: "0xd48f3032f64e3127883fda62bc2c47c698d6baf7",
  eip1967ImplementationSlotEmpty: true,
  name: "USDC",
  symbol: "USDC",
  decimals: 6,
  allowanceOfUnrelatedPair: "0",
  transferFromEthCall: "reverted: ERC20: transfer amount exceeds allowance",
  transferFromStateChanged: false,
  constructorArgument: "proxy",
} as const;
