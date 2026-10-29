import { privateKeyToAccount } from "viem/accounts";
import {
  LOCAL_BENEFICIARY_B_KEY,
  LOCAL_BENEFICIARY_KEY,
} from "@/lib/domain/economics/execution/base/localChain";
import { MOC_PRODUCT_FEE_POLICY_V2 } from "@/lib/domain/economics/policy";
import { issueCapability } from "./contentAccess";
import { withLocalAtomicChain, runLocalPilotPurchase } from "./flow";
import { recordLocalLibraryGrant } from "./library";
import {
  claimedChainId,
  guardLocalPilotRequest,
  LOCAL_REFERENCE_RELEASE_ID,
  readLocalPurchaseBody,
} from "./localGuard";
import { localPublicationQuote } from "./publication";
import type { ServerReleaseQuote } from "./order";

export {
  claimedChainId,
  guardLocalPilotRequest,
  LOCAL_REFERENCE_RELEASE_ID,
  readLocalPurchaseBody,
};

export function localReferenceQuote(): ServerReleaseQuote {
  const artist = privateKeyToAccount(LOCAL_BENEFICIARY_KEY).address;
  const treasury = privateKeyToAccount(LOCAL_BENEFICIARY_B_KEY).address;
  return {
    releaseId: LOCAL_REFERENCE_RELEASE_ID,
    workId: "local-reference-work",
    bandId: "local-reference",
    title: "Referencia local de audio",
    artistActorRef: "moc:actor:pilot-local-reference",
    priceMinor: 1_000_000n,
    decimals: 6,
    chainId: 31337,
    token: "0x0000000000000000000000000000000000000001",
    policy: MOC_PRODUCT_FEE_POLICY_V2,
    policyScope: "current-sales",
    participants: [
      {
        actorRef: "moc:actor:pilot-local-reference",
        wallet: artist,
        poolBps: 10_000,
        consent: "granted",
      },
    ],
    treasuryActorRef: "moc:actor:pilot-treasury",
    treasuryWallet: treasury,
    protectedAssetId: "cleaver-track-1",
  };
}

export async function runGuardedLocalPurchase(input: {
  buyerActorRef: string;
  idempotencyKey: string;
  releaseId: string;
  secret: string;
  nowMs: number;
}) {
  const quote = resolveLocalQuote(input.releaseId);
  const outcome = await withLocalAtomicChain((chain) =>
    runLocalPilotPurchase({
      chain,
      quote,
      buyerActorRef: input.buyerActorRef,
      idempotencyKey: input.idempotencyKey,
      nowSeconds: BigInt(Math.floor(input.nowMs / 1000)),
    }),
  );
  const audio =
    outcome.grant.status === "granted"
      ? {
          assetId: outcome.grant.assetId,
          actorRef: outcome.grant.actorRef,
          token: issueCapability({
            grant: outcome.grant,
            secret: input.secret,
            nowMs: input.nowMs,
          }),
        }
      : null;
  if (audio && outcome.grant.status === "granted") {
    recordLocalLibraryGrant({
      actorRef: outcome.grant.actorRef,
      assetId: outcome.grant.assetId,
      orderRef: outcome.order.orderRef,
      grantId: outcome.grant.grantId,
      transactionHash: outcome.transactionHash,
      baseSepoliaVerified: false,
      fundingVerified: false,
    });
  }
  return {
    scope: "LOCAL_EVM_VERIFIED" as const,
    baseSepoliaVerified: false as const,
    fundingVerified: false as const,
    accountingRecognized: false as const,
    cleaverRightsAsserted: false as const,
    label: "LOCAL_SIMULATION_NOT_BASE_SEPOLIA" as const,
    transactionHash: outcome.transactionHash,
    orderRef: outcome.order.orderRef,
    reconciliationStatus: outcome.reconciliationStatus,
    recognition: {
      execution: outcome.recognition.execution,
      finality: outcome.recognition.finality,
      economics: outcome.recognition.economics,
      accounting: outcome.recognition.accounting,
      content: outcome.recognition.content,
    },
    creativeBalance: outcome.creativeBalance.toString(),
    treasuryBalance: outcome.treasuryBalance.toString(),
    mocFee: outcome.order.mocFee.toString(),
    creativePool: outcome.order.creativePool.toString(),
    audio,
  };
}

function resolveLocalQuote(releaseId: string): ServerReleaseQuote {
  if (releaseId === LOCAL_REFERENCE_RELEASE_ID) return localReferenceQuote();
  const stored = localPublicationQuote(releaseId);
  if (!stored) throw new Error("RELEASE_UNKNOWN");
  return stored;
}
