import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import { LOCAL_BENEFICIARY_B_KEY, LOCAL_BENEFICIARY_KEY } from "@/lib/domain/economics/execution/base/localChain";
import { MOC_PRODUCT_FEE_POLICY_V2 } from "@/lib/domain/economics/policy";
import { evaluateBaseSepoliaFinality } from "@/lib/domain/payments/evidence/finality/policy";
import { createEmptyMockRpcState, createMockPaymentRpc } from "@/lib/domain/payments/evidence/rpc/mock";
import { issueCapability, verifyCapability } from "@/lib/domain/payments/pilot/contentAccess";
import { assertBrowserCannotSetEconomics, buildPilotOrder, type ServerReleaseQuote } from "@/lib/domain/payments/pilot/order";
import { classifyPrivyAppId, privySessionValidated } from "@/lib/auth/privyAppId";
import { decidePersistedMasterAccess, assertBoundPayer } from "@/lib/domain/payments/sepolia/accessDecision";
import { evaluateSepoliaActivation } from "@/lib/domain/payments/sepolia/activationGate";
import {
  transitionCheckout,
  type CheckoutEvent,
  type CheckoutGuard,
  type CheckoutState,
} from "@/lib/domain/payments/sepolia/checkoutMachine";
import { planAtomicPurchaseDeployment } from "@/lib/domain/payments/sepolia/deployPlan";
import { assessRpcIndependence, parseOperatorRef, refuseSingleOperatorFinality } from "@/lib/domain/payments/sepolia/rpcQuorum";
import { BASE_SEPOLIA_USDC_OBSERVATION } from "@/lib/domain/payments/sepolia/usdcObservation";
import { GET } from "@/app/api/checkout/base-sepolia/route";
import { createOrderOrWithhold } from "@/lib/domain/payments/sepolia/repository";

const artist = privateKeyToAccount(LOCAL_BENEFICIARY_KEY).address;
const treasury = privateKeyToAccount(LOCAL_BENEFICIARY_B_KEY).address;
const buyer = "moc:actor:fan-synthetic";

function quote(patch: Partial<ServerReleaseQuote> = {}): ServerReleaseQuote {
  return {
    releaseId: "pub-synthetic-norte",
    workId: "work-norte",
    bandId: "synthetic-norte",
    title: "Pieza sintética",
    artistActorRef: "moc:actor:synthetic-norte",
    priceMinor: 5_000_000n,
    decimals: 6,
    chainId: 84532,
    token: BASE_SEPOLIA_USDC_OBSERVATION.proxy,
    policy: MOC_PRODUCT_FEE_POLICY_V2,
    policyScope: "current-sales",
    participants: [
      { actorRef: "moc:actor:synthetic-norte", wallet: artist, poolBps: 10_000, consent: "granted" },
    ],
    treasuryActorRef: "moc:actor:treasury-synthetic",
    treasuryWallet: treasury,
    protectedAssetId: "synthetic-norte-track",
    ...patch,
  };
}

function guard(patch: Partial<CheckoutGuard> = {}): CheckoutGuard {
  return {
    mode: "LOCAL_MACHINE",
    nowSeconds: 1_000n,
    expiresAt: 5_000n,
    requesterActorRef: buyer,
    buyerActorRef: buyer,
    sessionActive: true,
    snapshotMatches: true,
    quorumAgrees: true,
    browserMark: false,
    fundingVerifiedRequested: false,
    accountingRequested: false,
    liveSubmissionPermitted: false,
    ...patch,
  };
}

const happyPath: CheckoutEvent[] = [
  "APPROVAL_REQUIRED",
  "SIGNATURE_REQUIRED",
  "READY",
  "SUBMIT",
  "EXECUTION_OK",
  "FINALITY_WAIT",
  "FINALITY_OK",
  "RECONCILE_MATCH",
  "GRANT_ACCESS",
];

function walk(events: CheckoutEvent[], patch: Partial<CheckoutGuard> = {}) {
  let state: CheckoutState = "ORDER_CREATED";
  let last = transitionCheckout(state, events[0] ?? "BLOCK", guard(patch));
  state = last.state;
  for (const event of events.slice(1)) {
    last = transitionCheckout(state, event, guard(patch));
    state = last.state;
  }
  return last;
}

describe("Base Sepolia checkout preparation (no broadcast)", () => {
  it("keeps the public route blocked and does not treat Privy text as a session", async () => {
    const response = GET();
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.checkoutStatus).toBe("BLOCKED");
    expect(body.liveSubmissionPermitted).toBe(false);
    expect(body.accessGranted).toBe(false);
    expect(body.transactionHash).toBeNull();
    expect(privySessionValidated()).toBe(false);
    expect(classifyPrivyAppId(undefined)).toBe("MISSING");
    expect(classifyPrivyAppId("your_privy_app_id")).toBe("PLACEHOLDER");
    expect(classifyPrivyAppId("clxxxxxxxxxxxxxxxxxxxx")).toBe("PLACEHOLDER");
    expect(classifyPrivyAppId("cldevelopmentappid00001")).toBe("PRESENT_UNVERIFIED");
  });

  it("walks a local machine to access without funding or a second settlement", () => {
    const last = walk(happyPath);
    expect(last.state).toBe("ACCESS_GRANTED");
    expect(last.broadcast).toBe(false);
    expect(last.fundingVerified).toBe(false);
    expect(last.accountingRecognized).toBe(false);
    expect(last.reason).toBe("LOCAL_MACHINE_ACCESS");
    expect(() => transitionCheckout("ACCESS_GRANTED", "SETTLE_AGAIN", guard())).toThrow(/SECOND_SETTLEMENT/);
  });

  it("rejects a publication without consent, wallet, or treasury", () => {
    expect(() =>
      buildPilotOrder({
        quote: quote({
          participants: [{ actorRef: "moc:actor:synthetic-norte", wallet: artist, poolBps: 10_000, consent: "missing" }],
        }),
        buyerActorRef: buyer,
        idempotencyKey: "consent",
        nowSeconds: 1_000n,
      }),
    ).toThrow(/CONSENT_MISSING/);
    expect(() =>
      buildPilotOrder({
        quote: quote({
          participants: [{ actorRef: "moc:actor:synthetic-norte", wallet: null, poolBps: 10_000, consent: "granted" }],
        }),
        buyerActorRef: buyer,
        idempotencyKey: "wallet",
        nowSeconds: 1_000n,
      }),
    ).toThrow(/BENEFICIARY_WALLET_MISSING/);
    expect(() =>
      buildPilotOrder({
        quote: quote({ treasuryWallet: null }),
        buyerActorRef: buyer,
        idempotencyKey: "treasury",
        nowSeconds: 1_000n,
      }),
    ).toThrow(/TREASURY_ABSENT/);
    expect(() =>
      buildPilotOrder({
        quote: quote({
          participants: [{ actorRef: "moc:actor:synthetic-norte", wallet: artist, poolBps: 4_000, consent: "granted" }],
        }),
        buyerActorRef: buyer,
        idempotencyKey: "shares",
        nowSeconds: 1_000n,
      }),
    ).toThrow(/PARTICIPATIONS_INCOMPLETE/);
  });

  it("rejects browser price, token, and chain overrides", () => {
    const server = quote();
    expect(() => assertBrowserCannotSetEconomics({ priceMinor: 1n }, server)).toThrow(/PRICE_MISMATCH/);
    expect(() => assertBrowserCannotSetEconomics({ token: treasury }, server)).toThrow(/TOKEN_MISMATCH/);
    expect(() => assertBrowserCannotSetEconomics({ chainId: 8453 }, server)).toThrow(/CHAIN_MISMATCH/);
    expect(() =>
      buildPilotOrder({
        quote: quote({ chainId: 8453 }),
        buyerActorRef: buyer,
        idempotencyKey: "mainnet",
        nowSeconds: 1_000n,
      }),
    ).toThrow(/MAINNET_FORBIDDEN/);
  });

  it("fails closed on signature, expiry, replay, allowance, revert, and ambiguous receipts", () => {
    expect(transitionCheckout("AWAITING_SIGNATURE", "FAIL", guard()).reason).toBe("SIGNATURE_REJECTED");
    expect(transitionCheckout("ORDER_CREATED", "EXPIRE", guard({ nowSeconds: 9_000n })).state).toBe("EXPIRED");
    expect(transitionCheckout("AWAITING_APPROVAL", "FAIL", guard()).state).toBe("FAILED");
    const submitted = walk(["APPROVAL_REQUIRED", "SIGNATURE_REQUIRED", "READY", "SUBMIT"]);
    expect(submitted.state).toBe("SUBMITTED");
    expect(submitted.reason).toBe("LOCAL_MACHINE_NOT_BROADCAST");
    expect(() => transitionCheckout("SUBMITTED", "SUBMIT", guard())).toThrow(/REPLAY/);
    expect(transitionCheckout("SUBMITTED", "EXECUTION_FAIL", guard()).reason).toBe("EXECUTION_REVERTED");
    const ambiguous = transitionCheckout("SUBMITTED", "AMBIGUOUS_RECEIPT", guard());
    expect(ambiguous.state).toBe("BLOCKED");
    expect(ambiguous.planes.executionStatus).toBe("INDETERMINATE");
    expect(ambiguous.planes.accessStatus).toBe("WITHHELD");
  });

  it("requires two operators and withholds access on disagreement, reorg, and snapshot mismatch", async () => {
    expect(refuseSingleOperatorFinality().fallback).toBe(false);
    expect(
      assessRpcIndependence(
        { operatorId: "alchemy", endpointId: "primary" },
        { operatorId: "alchemy", endpointId: "backup" },
      ).reason,
    ).toBe("SAME_OPERATOR");
    const same = await evaluateBaseSepoliaFinality({
      observedBlockNumber: 1n,
      observedBlockHash: `0x${"ab".repeat(32)}`,
      sourceA: createMockPaymentRpc("a", createEmptyMockRpcState(), { operatorId: "one", endpointId: "a" }),
      sourceB: createMockPaymentRpc("b", createEmptyMockRpcState(), { operatorId: "one", endpointId: "b" }),
    });
    expect(same.status).toBe("FINALITY_CONFLICT");
    expect(same.reasonCode).toBe("SAME_OPERATOR");
    const pending = walk([
      "APPROVAL_REQUIRED",
      "SIGNATURE_REQUIRED",
      "READY",
      "SUBMIT",
      "EXECUTION_OK",
      "FINALITY_WAIT",
    ]);
    expect(pending.state).toBe("FINALITY_PENDING");
    expect(() => transitionCheckout("FINALITY_PENDING", "FINALITY_OK", guard({ quorumAgrees: false }))).toThrow(
      /QUORUM_REQUIRED/,
    );
    expect(transitionCheckout("FINALITY_PENDING", "FINALITY_CONFLICT", guard()).reason).toBe("RPC_DISAGREEMENT");
    const confirmed = walk([
      "APPROVAL_REQUIRED",
      "SIGNATURE_REQUIRED",
      "READY",
      "SUBMIT",
      "EXECUTION_OK",
      "FINALITY_WAIT",
      "FINALITY_OK",
    ]);
    expect(transitionCheckout(confirmed.state, "REORG", guard()).planes.accessStatus).toBe("WITHHELD");
    expect(transitionCheckout(confirmed.state, "RECONCILE_MISMATCH", guard()).planes.reconciliationStatus).toBe(
      "MISMATCH",
    );
    expect(() => transitionCheckout(confirmed.state, "RECONCILE_MATCH", guard({ snapshotMatches: false }))).toThrow(
      /SNAPSHOT_MISMATCH/,
    );
  });

  it("does not grant from localStorage, another fan, a revoked session, or a premature order", () => {
    const denied = decidePersistedMasterAccess({
      scope: "LOCAL_MACHINE",
      checkoutStatus: "ORDER_CREATED",
      reconciliationStatus: "NONE",
      accessStatus: "WITHHELD",
      buyerActorRef: buyer,
      requesterActorRef: buyer,
      sessionActive: true,
      browserMark: true,
      fundingVerified: false,
      accountingRecognized: false,
    });
    expect(denied.granted).toBe(false);
    expect(denied.reason).toBe("BROWSER_MARK_IS_NOT_ACCESS");
    expect(
      decidePersistedMasterAccess({
        scope: "BASE_SEPOLIA",
        checkoutStatus: "ACCESS_GRANTED",
        reconciliationStatus: "MATCHED",
        accessStatus: "GRANTED",
        buyerActorRef: buyer,
        requesterActorRef: buyer,
        sessionActive: true,
        browserMark: false,
        fundingVerified: false,
        accountingRecognized: false,
      }).reason,
    ).toBe("CHECKOUT_NOT_ACTIVATED");
    expect(
      decidePersistedMasterAccess({
        scope: "LOCAL_MACHINE",
        checkoutStatus: "ACCESS_GRANTED",
        reconciliationStatus: "MATCHED",
        accessStatus: "GRANTED",
        buyerActorRef: buyer,
        requesterActorRef: "moc:actor:other-fan",
        sessionActive: true,
        browserMark: false,
        fundingVerified: false,
        accountingRecognized: false,
      }).reason,
    ).toBe("ACTOR_MISMATCH");
    expect(() => transitionCheckout("AWAITING_SIGNATURE", "READY", guard({ sessionActive: false }))).toThrow(
      /SESSION_REVOKED/,
    );
    expect(() => assertBoundPayer(artist, treasury)).toThrow(/PAYER_CHANGED/);
    const token = issueCapability({
      grant: {
        grantId: "grant-1",
        orderRef: "order-1",
        actorRef: buyer,
        assetId: "test-asset:norte",
        status: "granted",
      },
      secret: "ephemeral-matrix-secret",
      nowMs: 0,
      ttlMs: 1_000,
    });
    expect(
      verifyCapability({
        token,
        secret: "ephemeral-matrix-secret",
        nowMs: 5_000,
        actorRef: buyer,
        assetId: "test-asset:norte",
      }),
    ).toMatchObject({ ok: false, reason: "URL_EXPIRED" });
  });

  it("withholds access when postgres fails and ignores declarative flags", async () => {
    const withheld = await createOrderOrWithhold(
      {
        pilotCheckoutOrder: {
          create: async () => {
            throw new Error("connection refused");
          },
        },
      } as never,
      { quote: quote(), buyerActorRef: buyer, idempotencyKey: "db", nowSeconds: 1_000n },
    );
    expect(withheld).toEqual({ access: "WITHHELD", orderId: null, error: "POSTGRES_FAILURE" });
    const flags = {
      MOC_BASE_SEPOLIA_CHECKOUT_ENABLED: "true",
      MOC_BASE_SEPOLIA_CONTRACT_VERIFIED: "true",
      MOC_BASE_SEPOLIA_RPC_QUORUM_READY: "true",
      MOC_BASE_SEPOLIA_SIGNER_READY: "true",
      MOC_BASE_SEPOLIA_ACCOUNTING_ENABLED: "true",
    };
    const decision = evaluateSepoliaActivation(flags, {
      contractBytecodeMatchesAllowlist: true,
      independentOperators: true,
      signerCustodyOutsideBrowserAndDatabase: true,
      tokenDecimals: 6,
      chainId: 84532,
      implementationBytecodeHashedSeparately: true,
    });
    expect(decision.ready).toBe(false);
    expect(decision.fundingVerifiedPermitted).toBe(false);
    expect(decision.accountingRecognitionPermitted).toBe(false);
    expect(decision.reasons).toContain("DECLARATIVE_FLAGS_IGNORED");
    expect(decision.reasons).toContain("ACCOUNTING_FLAG_REFUSED");
  });

  it("keeps five synthetic artists isolated and lets one fan hold two orders in memory", () => {
    const bands = ["norte", "gris", "vacia", "lumen", "cleaver-unauthorized"];
    const orders = bands.map((band) =>
      buildPilotOrder({
        quote: quote({
          releaseId: `pub-${band}`,
          bandId: band,
          artistActorRef: `moc:actor:${band}`,
          participants: [{ actorRef: `moc:actor:${band}`, wallet: artist, poolBps: 10_000, consent: "granted" }],
        }),
        buyerActorRef: buyer,
        idempotencyKey: `fan-${band}`,
        nowSeconds: 1_000n,
      }),
    );
    expect(new Set(orders.map((order) => order.orderId)).size).toBe(5);
    expect(orders.every((order) => order.quote.chainId === 84532)).toBe(true);
    expect(parseOperatorRef("PRIMARY", { MOC_RPC_PRIMARY_URL: "https://secret.example" })).toBeNull();
  });

  it("refuses a Base Sepolia deploy and records the USDC observation as inactive", () => {
    expect(planAtomicPurchaseDeployment({ network: "base-sepolia", token: artist, signer: treasury })).toMatchObject({
      refused: true,
      broadcast: false,
    });
    const plan = planAtomicPurchaseDeployment({ network: "local-dry-run", token: artist, signer: treasury });
    expect(plan.broadcast).toBe(false);
    if (plan.refused) throw new Error("plan refused");
    expect(plan.bytecodeKeccak.startsWith("0x")).toBe(true);
    expect(plan.gasEstimate).toBeNull();
    expect(BASE_SEPOLIA_USDC_OBSERVATION.activation).toBe("CLOSED");
    expect(BASE_SEPOLIA_USDC_OBSERVATION.decimals).toBe(6);
    expect(BASE_SEPOLIA_USDC_OBSERVATION.proxyBytecodeSha256).not.toBe(
      BASE_SEPOLIA_USDC_OBSERVATION.implementationBytecodeSha256,
    );
    expect(() => transitionCheckout("ORDER_CREATED", "SUBMIT", guard({ mode: "PUBLIC_CHECKOUT" }))).toThrow(
      /CHECKOUT_BLOCKED/,
    );
  });
});
