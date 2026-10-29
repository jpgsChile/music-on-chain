import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { privateKeyToAccount } from "viem/accounts";
import { LOCAL_BENEFICIARY_B_KEY, LOCAL_BENEFICIARY_KEY } from "@/lib/domain/economics/execution/base/localChain";
import { persistMusicRelease } from "@/lib/domain/releaseRepository";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { masterAccessFromBrowserMark } from "./library";
import { payableQuoteFromRelease } from "./publication";

const ARTIST = "moc:actor:pilot-banda-norte";

describe("published release consent", () => {
  let client: PrismaClient;
  let file: string;

  beforeAll(async () => {
    const opened = await openIsolatedPrisma();
    client = opened.client;
    file = opened.file;
  }, 60_000);

  afterAll(async () => {
    await closeIsolatedPrisma(client, file);
  });

  it("does not turn a persisted release into a payable quote without accepted consent", async () => {
    await client.actor.create({ data: { actorRef: ARTIST } });
    const created = await persistMusicRelease({
      actorRef: ARTIST,
      primaryDisplayName: "Banda Norte",
      title: "Tema sintético",
      releaseType: "single",
      language: "es",
      primaryGenre: "rock",
      secondaryGenre: "",
      description: "Publicación de prueba",
      coverUrl: null,
      soloCreator: true,
      collaborators: [],
      pricingModels: ["download"],
      priceUsdc: 1,
      tokenId: null,
      tracks: [
        {
          title: "Tema sintético",
          version: "1",
          durationSec: 12,
          explicit: false,
          lyrics: "",
          previewUrl: "/assets/cleaver/mirrors-preview.wav",
        },
      ],
    });
    const wallet = privateKeyToAccount(LOCAL_BENEFICIARY_KEY).address;
    expect(() =>
      payableQuoteFromRelease({
        releaseId: created.id,
        workId: created.workId,
        bandId: "cleaver",
        title: created.title,
        artistActorRef: created.actorRef,
        priceUsdc: 1,
        protectedAssetId: "cleaver-track-1",
        treasuryActorRef: "moc:actor:pilot-treasury",
        treasuryWallet: privateKeyToAccount(LOCAL_BENEFICIARY_B_KEY).address,
        participants: created.participations.map((row) => ({
          actorRef: row.actorRef,
          revenueSharePercent: row.revenueSharePercent,
          wallet,
          invite: null,
        })),
      }),
    ).toThrow("CONSENT_MISSING");
    expect(masterAccessFromBrowserMark()).toBe(false);
  });

  it("accepts a quote only when the invite hash is present", () => {
    const quote = payableQuoteFromRelease({
      releaseId: "pub-norte-local",
      workId: "work-norte",
      bandId: "banda-norte",
      title: "Tema sintético",
      artistActorRef: ARTIST,
      priceUsdc: 1,
      protectedAssetId: "cleaver-track-1",
      treasuryActorRef: "moc:actor:pilot-treasury",
      treasuryWallet: privateKeyToAccount(LOCAL_BENEFICIARY_B_KEY).address,
      participants: [
        {
          actorRef: ARTIST,
          revenueSharePercent: 100,
          wallet: privateKeyToAccount(LOCAL_BENEFICIARY_KEY).address,
          invite: { acceptedAt: "2026-10-29T00:00:00.000Z", consentPayloadHash: "consent-norte" },
        },
      ],
    });
    expect(quote.priceMinor).toBe(1_000_000n);
    expect(quote.participants[0]?.consent).toBe("granted");
    expect(quote.bandId).toBe("banda-norte");
  });
});
