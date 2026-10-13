import { assertStellarPaymentsDisabled, assertUsdcIdentity } from "../assetIdentity";
import type { ExecutionRequest, SettlementIntent, SettlementReceipt } from "./types";

/**
 * A real confirmation must carry network, contract, intent, beneficiary,
 * asset issuer, amount, and a successful execution reference.
 * The asset symbol alone is not evidence.
 */
export function settlementEvidenceMismatch(
  receipt: SettlementReceipt,
  request: ExecutionRequest,
  intent: SettlementIntent
): string | null {
  if (receipt.status !== "CONFIRMED") return "NOT_CONFIRMED";
  if (receipt.intentRef !== intent.intentRef) return "WRONG_INTENT";
  if (receipt.requestRef !== request.requestRef) return "WRONG_REQUEST";
  const meta = receipt.metadata ?? {};
  const network = typeof meta.network === "string" ? meta.network : undefined;
  try {
    assertStellarPaymentsDisabled(network);
  } catch (error) {
    return error instanceof Error ? error.message : "STELLAR_PAYMENTS_NOT_ENABLED";
  }
  if (meta.adapter !== "base" || meta.onChain !== true || meta.simulated === true) {
    return "SETTLEMENT_EVIDENCE_INCOMPLETE";
  }
  const chainId = meta.chainId;
  const contractAddress = typeof meta.contractAddress === "string" ? meta.contractAddress : "";
  const issuer = typeof meta.usdcAddress === "string" ? meta.usdcAddress : "";
  const beneficiary = typeof meta.beneficiary === "string" ? meta.beneficiary : "";
  const asset = typeof meta.asset === "string" ? meta.asset : "";
  const amountRaw = meta.amount;
  if (typeof chainId !== "number" || !Number.isInteger(chainId)) return "WRONG_NETWORK";
  if (!/^0x[a-fA-F0-9]{40}$/.test(contractAddress)) return "WRONG_CONTRACT";
  try {
    assertUsdcIdentity({ code: "USDC", network: "base", issuer });
  } catch {
    return "ASSET_ISSUER_REQUIRED";
  }
  if (request.amount.asset !== "USDC") return "WRONG_ASSET";
  if (!request.destinationCapability) return "WRONG_BENEFICIARY";
  if (beneficiary.toLowerCase() !== request.destinationCapability.toLowerCase()) return "WRONG_BENEFICIARY";
  if (asset.toLowerCase() !== issuer.toLowerCase()) return "WRONG_ASSET";
  let amount: bigint;
  try {
    amount = BigInt(typeof amountRaw === "string" || typeof amountRaw === "number" ? amountRaw : "");
  } catch {
    return "WRONG_AMOUNT";
  }
  if (amount !== request.amount.units) return "WRONG_AMOUNT";
  if (!receipt.externalRef?.trim()) return "MISSING_EXECUTION";
  return null;
}
