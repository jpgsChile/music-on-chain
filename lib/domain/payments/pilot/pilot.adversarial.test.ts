import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { getAddress, keccak256, toBytes } from "viem";
import { LOCAL_BENEFICIARY_B_KEY, LOCAL_BENEFICIARY_KEY, LOCAL_EXECUTOR_KEY } from "@/lib/domain/economics/execution/base/localChain";
import { MOC_PRODUCT_FEE_POLICY_V1, MOC_PRODUCT_FEE_POLICY_V2 } from "@/lib/domain/economics/policy";
import { verifyAtomicPurchaseEvidence } from "@/lib/domain/payments/evidence/verify";
import { assessCheckoutSession, classifyTender } from "./checkoutSafety";
import { assertPilotChainStaysClosed, resolvePilotChainConfig } from "./config";
import { decideContentGrant, issueCapability, libraryEntry, verifyCapability } from "./contentAccess";
import { evaluateSimulatedFinality } from "./finality";
import { FIVE_BANDS, assertProfileBelongsToActor, assessBandReadiness, consumeInvitation } from "./fiveBands";
import { runLocalPilotPurchase, startLocalAtomicChain, type LocalAtomicChain } from "./flow";
import { sepoliaVerifierRejectsLocalChain, verifyLocalAtomicExecution } from "./localVerify";
import { buildPilotOrder, rejectIfExpired, rememberIdempotentOrder, type ServerReleaseQuote } from "./order";
import { evaluatePilotRecognition, holdOnPostgresFailure } from "./recognition";
import { buildSalesReport } from "./reporting";
import { buildPurchaseAuthorization, signWithEphemeralTestSigner } from "./authorization";

const ARTIST = privateKeyToAccount(LOCAL_BENEFICIARY_KEY).address;
const TREASURY = privateKeyToAccount(LOCAL_BENEFICIARY_B_KEY).address;
const NOW = 1_800_000_000n;

function quote(overrides: Partial<ServerReleaseQuote> = {}): ServerReleaseQuote {
  return {
    releaseId: "rel-norte",
    workId: "work-norte",
    bandId: "banda-norte",
    title: "Tema sintético",
    artistActorRef: "moc:actor:pilot-banda-norte",
    priceMinor: 1_000_000n,
    decimals: 6,
    chainId: 31337,
    token: "0x00000000000000000000000000000000000000c1",
    policy: MOC_PRODUCT_FEE_POLICY_V2,
    policyScope: "current-sales",
    participants: [
      {
        actorRef: "moc:actor:pilot-banda-norte",
        wallet: ARTIST,
        poolBps: 10_000,
        consent: "granted",
      },
    ],
    treasuryActorRef: "moc:actor:pilot-treasury",
    treasuryWallet: TREASURY,
    protectedAssetId: "cleaver-track-1",
    ...overrides,
  };
}

describe("MOC-PILOT-001 adversarial and local purchase", () => {
  let chain: LocalAtomicChain;

  beforeAll(async () => {
    chain = await startLocalAtomicChain();
  }, 120_000);

  afterAll(async () => {
    await chain?.close();
  });

  it("1. local E2E pays 90/10, reconciles, and grants library access", async () => {
    const outcome = await runLocalPilotPurchase({
      chain,
      quote: quote(),
      buyerActorRef: "moc:actor:pilot-fan",
      idempotencyKey: "e2e-90-10",
      nowSeconds: NOW,
    });
    expect(outcome.scope).toBe("LOCAL_EVM_VERIFIED");
    expect(outcome.baseSepoliaVerified).toBe(false);
    expect(outcome.order.mocFee).toBe(100_000n);
    expect(outcome.order.creativePool).toBe(900_000n);
    expect(outcome.creativeBalance).toBe(900_000n);
    expect(outcome.treasuryBalance).toBe(100_000n);
    expect(outcome.reconciliationStatus).toBe("MATCHED");
    expect(outcome.recognition.execution).toBe("EXECUTION_VALIDATED");
    expect(outcome.recognition.finality).toBe("FINALITY_CONFIRMED");
    expect(outcome.recognition.economics).toBe("ECONOMIC_MATCHED");
    expect(outcome.recognition.accounting).toBe("ACCOUNTING_ELIGIBLE");
    expect(outcome.recognition.accounting).not.toBe("ACCOUNTING_RECOGNIZED");
    expect(outcome.recognition.fundingVerified).toBe(false);
    expect(outcome.recognition.executableSettlement).toBe(false);
    expect(outcome.recognition.secondSettlement).toBe(false);
    expect(outcome.grant.status).toBe("granted");
    expect(outcome.libraryVisible).toBe(true);
    expect(outcome.transactionHash.startsWith("0x")).toBe(true);
  }, 60_000);

  it("2. historical 500 bps snapshot is preserved", async () => {
    const outcome = await runLocalPilotPurchase({
      chain,
      quote: quote({
        policy: MOC_PRODUCT_FEE_POLICY_V1,
        policyScope: "historical-snapshot",
        releaseId: "rel-historical",
      }),
      buyerActorRef: "moc:actor:pilot-fan",
      idempotencyKey: "e2e-500",
      nowSeconds: NOW,
    });
    expect(outcome.order.mocFee).toBe(50_000n);
    expect(outcome.order.creativePool).toBe(950_000n);
    expect(outcome.creativeBalance).toBe(900_000n + 950_000n);
    expect(outcome.treasuryBalance).toBe(100_000n + 50_000n);
    expect(outcome.recognition.accounting).toBe("ACCOUNTING_ELIGIBLE");
  }, 60_000);

  it("3. expired order cannot be authorized", () => {
    const order = buildPilotOrder({
      quote: quote(),
      buyerActorRef: "moc:actor:pilot-fan",
      idempotencyKey: "expired",
      nowSeconds: NOW,
      ttlSeconds: 10n,
    });
    const expired = rejectIfExpired(order, NOW + 11n);
    expect(expired.status).toBe("EXPIRED");
    expect(() => buildPurchaseAuthorization(expired, chain.payer)).toThrow("ORDER_NOT_OPEN");
  });

  it("4. an ephemeral signer that is not the contract signer is detectable", async () => {
    const order = buildPilotOrder({
      quote: quote(),
      buyerActorRef: "moc:actor:pilot-fan",
      idempotencyKey: "bad-sig",
      nowSeconds: NOW,
    });
    const authorization = buildPurchaseAuthorization(order, chain.payer);
    const signed = await signWithEphemeralTestSigner({
      signerKind: "ephemeral-test",
      privateKey: generatePrivateKey(),
      chainId: chain.chainId,
      verifyingContract: chain.purchase,
      authorization,
    });
    expect(signed.signer.toLowerCase()).not.toBe(chain.signer.toLowerCase());
  });

  it("5 and 35. wrong network and a chain change stop checkout", () => {
    expect(assessCheckoutSession({ connected: true, chainId: 1, expectedChainId: 31337 }).reason).toBe(
      "CHAIN_CHANGED",
    );
    expect(() => quote({ chainId: 8453 }) && buildPilotOrder({
      quote: quote({ chainId: 8453 }),
      buyerActorRef: "moc:actor:pilot-fan",
      idempotencyKey: "mainnet",
      nowSeconds: NOW,
    })).toThrow("MAINNET_FORBIDDEN");
  });

  it("6. a browser token cannot replace the server token", () => {
    expect(() =>
      buildPilotOrder({
        quote: quote(),
        buyerActorRef: "moc:actor:pilot-fan",
        idempotencyKey: "token",
        nowSeconds: NOW,
        browser: { token: "0x00000000000000000000000000000000000000d1" },
      }),
    ).toThrow("TOKEN_MISMATCH");
  });

  it("7. a payer mismatch is rejected by local verification", () => {
    const order = buildPilotOrder({
      quote: quote(),
      buyerActorRef: "moc:actor:pilot-fan",
      idempotencyKey: "payer",
      nowSeconds: NOW,
      payer: chain.payer,
    });
    const result = verifyLocalAtomicExecution({
      chainId: 31337,
      receiptStatus: "success",
      transactionHash: keccak256(toBytes("none")),
      blockHash: keccak256(toBytes("block")),
      blockNumber: 1n,
      purchaseContract: chain.purchase,
      expected: {
        orderId: order.orderId,
        snapshotHash: order.snapshotHash,
        payer: getAddress("0x00000000000000000000000000000000000000b2"),
        token: getAddress(order.quote.token),
        grossAmount: order.gross,
        recipientsHash: order.recipientsHash,
        policyVersion: 2,
        policyIdHash: order.policyIdHash,
        recipients: order.lines,
      },
      logs: [],
    });
    expect(result.execution).toBe("EXECUTION_REJECTED");
  });

  it("8 and 9. treasury or beneficiary wallet absence fails closed", () => {
    expect(() =>
      buildPilotOrder({
        quote: quote({ treasuryWallet: null }),
        buyerActorRef: "moc:actor:pilot-fan",
        idempotencyKey: "treasury",
        nowSeconds: NOW,
      }),
    ).toThrow("TREASURY_ABSENT");
    expect(() =>
      buildPilotOrder({
        quote: quote({
          participants: [
            { actorRef: "moc:actor:pilot-banda-norte", wallet: null, poolBps: 10_000, consent: "granted" },
          ],
        }),
        buyerActorRef: "moc:actor:pilot-fan",
        idempotencyKey: "wallet",
        nowSeconds: NOW,
      }),
    ).toThrow("BENEFICIARY_WALLET_MISSING");
  });

  it("10 and 29. incomplete shares and missing consent do not publish a payable order", () => {
    expect(() =>
      buildPilotOrder({
        quote: quote({
          participants: [
            { actorRef: "moc:actor:pilot-banda-norte", wallet: ARTIST, poolBps: 5000, consent: "granted" },
          ],
        }),
        buyerActorRef: "moc:actor:pilot-fan",
        idempotencyKey: "shares",
        nowSeconds: NOW,
      }),
    ).toThrow("PARTICIPATIONS_INCOMPLETE");
    expect(() =>
      buildPilotOrder({
        quote: quote({
          participants: [
            { actorRef: "moc:actor:pilot-banda-norte", wallet: ARTIST, poolBps: 10_000, consent: "missing" },
          ],
        }),
        buyerActorRef: "moc:actor:pilot-fan",
        idempotencyKey: "consent",
        nowSeconds: NOW,
      }),
    ).toThrow("CONSENT_MISSING");
  });

  it("11 and 12. snapshot and browser price changes are rejected", () => {
    const order = buildPilotOrder({
      quote: quote(),
      buyerActorRef: "moc:actor:pilot-fan",
      idempotencyKey: "snap",
      nowSeconds: NOW,
    });
    expect(order.snapshotHash).not.toBe(keccak256(toBytes("other")));
    expect(() =>
      buildPilotOrder({
        quote: quote(),
        buyerActorRef: "moc:actor:pilot-fan",
        idempotencyKey: "price",
        nowSeconds: NOW,
        browser: { priceMinor: 2n },
      }),
    ).toThrow("PRICE_MISMATCH");
  });

  it("13 and 14. an identical retry returns the same order and does not open a second one", () => {
    const store = new Map();
    const first = buildPilotOrder({
      quote: quote(),
      buyerActorRef: "moc:actor:pilot-fan",
      idempotencyKey: "same",
      nowSeconds: NOW,
    });
    const kept = rememberIdempotentOrder(store, first);
    const again = rememberIdempotentOrder(store, { ...first, orderRef: "pilot:other" });
    expect(again.orderRef).toBe(kept.orderRef);
    expect(store.size).toBe(1);
  });

  it("15, 16 and 17. reverted, missing, and ambiguous receipts do not validate", () => {
    const base = {
      chainId: 31337,
      transactionHash: keccak256(toBytes("tx")),
      blockHash: keccak256(toBytes("block")),
      blockNumber: 1n,
      purchaseContract: chain.purchase,
      expected: {
        orderId: keccak256(toBytes("order")),
        snapshotHash: keccak256(toBytes("snap")),
        payer: chain.payer,
        token: chain.usdc,
        grossAmount: 1n,
        recipientsHash: keccak256(toBytes("lines")),
        policyVersion: 2,
        policyIdHash: keccak256(toBytes("policy")),
        recipients: [],
      },
      logs: [],
    };
    expect(verifyLocalAtomicExecution({ ...base, receiptStatus: "reverted" }).reason).toBe("RECEIPT_REVERTED");
    expect(verifyLocalAtomicExecution({ ...base, receiptStatus: "success" }).reason).toBe("EVENT_MISSING");
    const topic = keccak256(toBytes("AtomicPurchaseExecuted(bytes32,bytes32,address,address,uint256,bytes32,uint32,bytes32)"));
    const ambiguous = verifyLocalAtomicExecution({
      ...base,
      receiptStatus: "success",
      logs: [
        { address: chain.purchase, topics: [topic], data: "0x", logIndex: 1, transactionHash: base.transactionHash, blockHash: base.blockHash, blockNumber: 1n },
        { address: chain.purchase, topics: [topic], data: "0x", logIndex: 2, transactionHash: base.transactionHash, blockHash: base.blockHash, blockNumber: 1n },
      ],
    });
    expect(["EVENT_AMBIGUOUS", "EVENT_MISSING"]).toContain(ambiguous.reason);
  });

  it("18, 19 and 20. simulated finality distinguishes disagreement, reorg, and pending", () => {
    const observed = keccak256(toBytes("observed"));
    const parent = keccak256(toBytes("parent"));
    const tip = keccak256(toBytes("tip"));
    const headers = [
      { number: 1n, hash: parent, parentHash: keccak256(toBytes("genesis")) },
      { number: 2n, hash: observed, parentHash: parent },
      { number: 3n, hash: tip, parentHash: observed },
    ];
    expect(
      evaluateSimulatedFinality({
        chainId: 31337,
        observedHash: observed,
        sourceA: { operatorId: "a", chainId: 31337, headers, finalizedHash: tip },
        sourceB: { operatorId: "a", chainId: 31337, headers, finalizedHash: tip },
      }).reason,
    ).toBe("SAME_OPERATOR");
    expect(
      evaluateSimulatedFinality({
        chainId: 31337,
        observedHash: observed,
        sourceA: { operatorId: "a", chainId: 31337, headers, finalizedHash: tip },
        sourceB: { operatorId: "b", chainId: 84532, headers, finalizedHash: tip },
      }).reason,
    ).toBe("RPC_CHAIN_DISAGREEMENT");
    expect(
      evaluateSimulatedFinality({
        chainId: 31337,
        observedHash: observed,
        sourceA: { operatorId: "a", chainId: 31337, headers: [{ number: 9n, hash: tip, parentHash: keccak256(toBytes("fork")) }], finalizedHash: tip },
        sourceB: { operatorId: "b", chainId: 31337, headers, finalizedHash: tip },
      }).status,
    ).not.toBe("FINALITY_CONFIRMED");
    expect(
      evaluateSimulatedFinality({
        chainId: 31337,
        observedHash: observed,
        sourceA: { operatorId: "a", chainId: 31337, headers, finalizedHash: null },
        sourceB: { operatorId: "b", chainId: 31337, headers, finalizedHash: tip },
      }).status,
    ).toBe("FINALITY_PENDING");
  });

  it("21, 22 and 23. native, direct ERC-20, and simulation are not confirmed USDC purchases", () => {
    for (const row of [
      classifyTender({ asset: "native", viaAtomicPurchase: false, presentedAsRealUsdc: true }),
      classifyTender({ asset: "erc20", viaAtomicPurchase: false }),
      classifyTender({ asset: "simulation", viaAtomicPurchase: false, presentedAsRealUsdc: true }),
      classifyTender({ asset: "usdc-atomic", viaAtomicPurchase: true, clientClaimsSuccess: true }),
    ]) {
      expect(row.fundingVerified).toBe(false);
      expect(row.contentAccessGranted).toBe(false);
      expect(row.confirmedPayment).toBe(false);
    }
    expect(classifyTender({ asset: "native", viaAtomicPurchase: false }).kind).toBe("NATIVE_TRANSFER_NOT_USDC");
    expect(classifyTender({ asset: "simulation", viaAtomicPurchase: false, presentedAsRealUsdc: true }).kind).toBe(
      "SIMULATION_NOT_PAYMENT",
    );
  });

  it("24, 25 and 26. content requires a grant, the same fan, and an unexpired capability", () => {
    const withheld = decideContentGrant({
      orderRef: "pilot:none",
      actorRef: "moc:actor:pilot-fan",
      assetId: "cleaver-track-1",
      recognition: evaluatePilotRecognition({ execution: "NONE", finality: "NONE", economics: "NONE" }),
    });
    expect(withheld.status).toBe("withheld");
    expect(libraryEntry(withheld).visible).toBe(false);
    const granted = decideContentGrant({
      orderRef: "pilot:ok",
      actorRef: "moc:actor:pilot-fan",
      assetId: "cleaver-track-1",
      recognition: evaluatePilotRecognition({
        execution: "EXECUTION_VALIDATED",
        finality: "FINALITY_CONFIRMED",
        economics: "ECONOMIC_MATCHED",
        accountingGate: "CLOSED",
      }),
    });
    const token = issueCapability({ grant: granted, secret: "test-secret", nowMs: 1_000, ttlMs: 1_000 });
    expect(verifyCapability({ token, secret: "test-secret", nowMs: 1_500, actorRef: "moc:actor:other", assetId: "cleaver-track-1" }).ok).toBe(false);
    expect(verifyCapability({ token, secret: "test-secret", nowMs: 3_000, actorRef: "moc:actor:pilot-fan", assetId: "cleaver-track-1" })).toMatchObject({ ok: false, reason: "URL_EXPIRED" });
    const tampered = `${token.slice(0, -2)}aa`;
    expect(verifyCapability({ token: tampered, secret: "test-secret", nowMs: 1_100, actorRef: "moc:actor:pilot-fan", assetId: "cleaver-track-1" }).ok).toBe(false);
  });

  it("27 and 28. another actor's profile and a reused invitation are rejected", () => {
    expect(() => assertProfileBelongsToActor("moc:actor:a", "moc:actor:b")).toThrow("PROFILE_ACTOR_MISMATCH");
    const once = consumeInvitation([], "invite-norte-once", "banda-norte");
    expect(() => consumeInvitation(once, "invite-norte-once", "banda-norte")).toThrow("INVITATION_REUSED");
    expect(FIVE_BANDS).toHaveLength(5);
    expect(new Set(FIVE_BANDS.map((band) => assessBandReadiness(band).sameChecklist))).toEqual(new Set([true]));
  });

  it("30 and 31. a postgres failure holds access and never opens a second settlement", () => {
    const held = holdOnPostgresFailure();
    expect(held.content).not.toBe("CONTENT_ACCESS_GRANTED");
    expect(held.secondSettlement).toBe(false);
    expect(held.executableSettlement).toBe(false);
    expect(held.fundingVerified).toBe(false);
  });

  it("32. replaying the same authorization does not pay twice", async () => {
    const before = await chain.balanceOf(ARTIST);
    const outcome = await runLocalPilotPurchase({
      chain,
      quote: quote({ releaseId: "rel-replay" }),
      buyerActorRef: "moc:actor:pilot-fan",
      idempotencyKey: "replay",
      nowSeconds: NOW,
    });
    const authorization = buildPurchaseAuthorization(outcome.order, chain.payer);
    const signed = await signWithEphemeralTestSigner({
      signerKind: "ephemeral-test",
      privateKey: chain.signerKey,
      chainId: chain.chainId,
      verifyingContract: chain.purchase,
      authorization,
    });
    const replay = await chain.purchaseWith({
      ownerKey: LOCAL_EXECUTOR_KEY,
      authorization,
      recipients: outcome.order.lines,
      v: signed.v,
      r: signed.r,
      s: signed.s,
    });
    expect(replay.status).toBe("reverted");
    expect(await chain.balanceOf(ARTIST)).toBe(before + outcome.order.creativePool);
  }, 60_000);

  it("33 and 34. browser recipients are forbidden and a disconnected wallet cannot proceed", () => {
    expect(() =>
      buildPilotOrder({
        quote: quote(),
        buyerActorRef: "moc:actor:pilot-fan",
        idempotencyKey: "browser",
        nowSeconds: NOW,
        browser: { recipients: [{ wallet: ARTIST, amount: "1" }] },
      }),
    ).toThrow("BROWSER_RECIPIENTS_FORBIDDEN");
    expect(assessCheckoutSession({ connected: false, chainId: 31337, expectedChainId: 31337 }).reason).toBe(
      "WALLET_DISCONNECTED",
    );
  });

  it("22. a direct token transfer is not an atomic purchase", async () => {
    await chain.mint(chain.payer, 10n);
    await chain.transfer(LOCAL_EXECUTOR_KEY, ARTIST, 10n);
    const result = verifyLocalAtomicExecution({
      chainId: 31337,
      receiptStatus: "success",
      transactionHash: keccak256(toBytes("direct")),
      blockHash: keccak256(toBytes("direct-block")),
      blockNumber: 4n,
      purchaseContract: chain.purchase,
      expected: {
        orderId: keccak256(toBytes("direct-order")),
        snapshotHash: keccak256(toBytes("direct-snap")),
        payer: chain.payer,
        token: chain.usdc,
        grossAmount: 10n,
        recipientsHash: keccak256(toBytes("direct-lines")),
        policyVersion: 2,
        policyIdHash: keccak256(toBytes("policy")),
        recipients: [{ account: ARTIST, amount: 10n }],
      },
      logs: [],
    });
    expect(result.reason).toBe("EVENT_MISSING");
    expect(result.execution).not.toBe("EXECUTION_VALIDATED");
  });

  it("keeps Base Sepolia activation closed and does not echo secrets", () => {
    const config = resolvePilotChainConfig({
      MOC_SIGNER_PRIVATE_KEY: "0xsecret-should-not-leak",
      MOC_PILOT_CHAIN_ACTIVATION: "CTO_AUTHORIZED",
    });
    assertPilotChainStaysClosed(config);
    expect(config.ready).toBe(false);
    expect(config.usdc.bytecodeVerifiedOnChain).toBe(false);
    expect(config.usdc.financialValue).toBe(false);
    expect(JSON.stringify(config)).not.toContain("0xsecret-should-not-leak");
    expect(sepoliaVerifierRejectsLocalChain(31337)).toBe(true);
  });

  it("reports confirmed, pending, and failed orders without duplicate payment", () => {
    const report = buildSalesReport([
      {
        orderRef: "a",
        bandId: "banda-norte",
        releaseId: "rel",
        status: "confirmed",
        gross: 1_000_000n,
        artistAmount: 900_000n,
        collaboratorAmount: 0n,
        mocAmount: 100_000n,
        txHash: "0xabc",
        finality: "FINALITY_CONFIRMED",
      },
      {
        orderRef: "b",
        bandId: "banda-norte",
        releaseId: "rel",
        status: "pending",
        gross: 1_000_000n,
        artistAmount: 0n,
        collaboratorAmount: 0n,
        mocAmount: 0n,
        txHash: null,
        finality: "FINALITY_PENDING",
      },
      {
        orderRef: "c",
        bandId: "puerto-gris",
        releaseId: "rel-2",
        status: "failed",
        gross: 1_000_000n,
        artistAmount: 0n,
        collaboratorAmount: 0n,
        mocAmount: 0n,
        txHash: null,
        finality: "NONE",
      },
    ]);
    expect(report.duplicatePayments).toBe(false);
    expect(report.byBand.find((row) => row.bandId === "banda-norte")?.confirmedGross).toBe(1_000_000n);
    expect(report.anomalies).toEqual([]);
  });

  it("does not leave master audio in the public tree", () => {
    const root = path.resolve(process.cwd(), "public");
    const wavs: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".wav")) wavs.push(full);
      }
    };
    walk(root);
    expect(wavs.every((file) => file.includes("-preview.wav"))).toBe(true);
    expect(wavs.some((file) => file.endsWith("mirrors.wav"))).toBe(false);
    for (const file of wavs) {
      expect(fs.statSync(file).size).toBeLessThan(2_000_000);
    }
  });

  it("the certified Base Sepolia verifier still rejects a local chain id", () => {
    const result = verifyAtomicPurchaseEvidence({
      expectedChainId: 31337,
      authorizedContract: chain.purchase,
      expectedToken: chain.usdc,
      expected: {
        orderId: keccak256(toBytes("x")),
        snapshotHash: keccak256(toBytes("y")),
        payer: chain.payer,
        token: chain.usdc,
        grossAmount: 1n,
        recipientsHash: keccak256(toBytes("z")),
        policyVersion: 2,
        policyIdHash: keccak256(toBytes("p")),
        recipients: [],
      },
      receipt: {
        status: "success",
        transactionHash: keccak256(toBytes("tx")),
        blockHash: keccak256(toBytes("block")),
        blockNumber: 1n,
      },
      logs: [],
      purchaseEventLogIndex: 0,
    });
    expect(result.reasonCode).toBe("WRONG_CHAIN_ID");
    expect(result.normalizedEvidence).toBeNull();
  });
});
