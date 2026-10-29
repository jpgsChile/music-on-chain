import { createRequire } from "node:module";
import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  getAddress,
  type Address,
  type Hash,
  type Hex,
  type TransactionReceipt,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { mockUsdcAbi } from "@/lib/domain/economics/execution/base/abi";
import {
  LOCAL_ATTACKER_KEY,
  LOCAL_EXECUTOR_KEY,
} from "@/lib/domain/economics/execution/base/localChain";
import { assertNotMainnetChainId } from "@/lib/domain/economics/execution/base/sepoliaGuard";
import { mocAtomicPurchaseAbi } from "@/lib/domain/payments/atomicPurchase/interface";
import type { PurchaseAuthorization, RecipientLine } from "@/lib/domain/payments/atomicPurchase/eip712";
import { compileAtomicPurchaseArtifacts } from "./compile";
import { LOCAL_EVM_CHAIN_ID } from "./order";

const require = createRequire(import.meta.url);
const LOCAL_NATIVE_BALANCE = "0x3635c9adc5dea00000";

export type LocalAtomicChain = {
  chainId: number;
  payer: Address;
  attacker: Address;
  signer: Address;
  signerKey: Hex;
  usdc: Address;
  purchase: Address;
  mint(to: Address, amount: bigint): Promise<void>;
  approve(ownerKey: Hex, spender: Address, amount: bigint): Promise<void>;
  transfer(ownerKey: Hex, to: Address, amount: bigint): Promise<Hash>;
  purchaseWith(input: {
    ownerKey: Hex;
    authorization: PurchaseAuthorization;
    recipients: readonly RecipientLine[];
    v: number;
    r: Hex;
    s: Hex;
  }): Promise<TransactionReceipt>;
  balanceOf(account: Address): Promise<bigint>;
  close(): Promise<void>;
};

/** In-process EVM. The EIP-712 signer key exists only in this process. */
export async function startLocalAtomicChain(): Promise<LocalAtomicChain> {
  const ganache = require("ganache") as {
    provider: (opts: Record<string, unknown>) => {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
      disconnect?: () => Promise<void>;
    };
  };
  assertNotMainnetChainId(LOCAL_EVM_CHAIN_ID);
  const payer = privateKeyToAccount(LOCAL_EXECUTOR_KEY);
  const attacker = privateKeyToAccount(LOCAL_ATTACKER_KEY);
  const signerKey = generatePrivateKey();
  const signer = privateKeyToAccount(signerKey);
  const provider = ganache.provider({
    miner: { blockTime: 0 },
    logging: { quiet: true },
    chain: { chainId: LOCAL_EVM_CHAIN_ID, hardfork: "berlin" },
    wallet: {
      accounts: [
        { secretKey: LOCAL_EXECUTOR_KEY, balance: LOCAL_NATIVE_BALANCE },
        { secretKey: LOCAL_ATTACKER_KEY, balance: LOCAL_NATIVE_BALANCE },
      ],
    },
  });
  const chainId = Number.parseInt((await provider.request({ method: "eth_chainId" })) as string, 16);
  if (chainId !== LOCAL_EVM_CHAIN_ID) throw new Error("WRONG_CHAIN");
  const chain = defineChain({
    id: chainId,
    name: "moc-local-evm",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
  });
  const transport = custom({
    async request({ method, params }) {
      return provider.request({ method, params: (params as unknown[]) ?? [] });
    },
  });
  const publicClient = createPublicClient({ chain, transport, pollingInterval: 50 });
  const artifacts = compileAtomicPurchaseArtifacts();
  const deployer = createWalletClient({ chain, transport, account: payer, pollingInterval: 50 });
  const usdcHash = await deployer.deployContract({
    abi: artifacts.mockUsdc.abi,
    bytecode: artifacts.mockUsdc.bytecode,
    account: payer,
    chain,
    gas: 4_000_000n,
  });
  const usdcReceipt = await publicClient.waitForTransactionReceipt({ hash: usdcHash });
  const usdc = usdcReceipt.contractAddress;
  if (!usdc) throw new Error("USDC_DEPLOY_FAILED");
  const purchaseHash = await deployer.deployContract({
    abi: artifacts.purchase.abi,
    bytecode: artifacts.purchase.bytecode,
    args: [usdc, signer.address],
    account: payer,
    chain,
    gas: 6_000_000n,
  });
  const purchaseReceipt = await publicClient.waitForTransactionReceipt({ hash: purchaseHash });
  const purchase = purchaseReceipt.contractAddress;
  if (!purchase) throw new Error("PURCHASE_DEPLOY_FAILED");

  async function write(ownerKey: Hex, address: Address, abi: unknown, functionName: string, args: unknown[]) {
    const account = privateKeyToAccount(ownerKey);
    const wallet = createWalletClient({ chain, transport, account, pollingInterval: 50 });
    const hash = await wallet.writeContract({
      address,
      abi: abi as never,
      functionName,
      args: args as never,
      account,
      chain,
      gas: 4_000_000n,
    });
    return publicClient.waitForTransactionReceipt({ hash });
  }

  return {
    chainId,
    payer: payer.address,
    attacker: attacker.address,
    signer: signer.address,
    signerKey,
    usdc: getAddress(usdc),
    purchase: getAddress(purchase),
    async mint(to, amount) {
      await write(LOCAL_EXECUTOR_KEY, getAddress(usdc), mockUsdcAbi, "mint", [to, amount]);
    },
    async approve(ownerKey, spender, amount) {
      await write(ownerKey, getAddress(usdc), mockUsdcAbi, "approve", [spender, amount]);
    },
    async transfer(ownerKey, to, amount) {
      const receipt = await write(ownerKey, getAddress(usdc), mockUsdcAbi, "transfer", [to, amount]);
      return receipt.transactionHash;
    },
    async purchaseWith(input) {
      return write(input.ownerKey, getAddress(purchase), mocAtomicPurchaseAbi, "purchase", [
        {
          orderId: input.authorization.orderId,
          snapshotHash: input.authorization.snapshotHash,
          payer: input.authorization.payer,
          token: input.authorization.token,
          grossAmount: input.authorization.grossAmount,
          expiresAt: input.authorization.expiresAt,
          recipientsHash: input.authorization.recipientsHash,
          policyVersion: input.authorization.policyVersion,
          policyIdHash: input.authorization.policyIdHash,
        },
        input.recipients.map((row) => ({ account: row.account, amount: row.amount })),
        input.v,
        input.r,
        input.s,
      ]);
    },
    async balanceOf(account) {
      return publicClient.readContract({
        address: getAddress(usdc),
        abi: mockUsdcAbi,
        functionName: "balanceOf",
        args: [account],
      }) as Promise<bigint>;
    },
    async close() {
      await provider.disconnect?.();
    },
  };
}
