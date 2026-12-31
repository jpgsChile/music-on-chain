import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { C_BIND_PROFILE } from "@/lib/c-bind/contract";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { createPrismaCBindStore } from "@/lib/c-bind/prismaStore";
import { createCBindEngine } from "@/lib/c-bind/engine";
import { provisionThenBind } from "@/lib/c-bind/session";
import { issueActorSession } from "@/lib/auth/actorSession";
import { upsertProfile } from "@/lib/artist-profile/repository";
import {
  getPublicArtistBySlug,
  getPublishedPublicProfileByWallet,
  listPublicCatalog,
  PUBLIC_ARTIST_DTO_KEYS,
} from "@/lib/artist-profile/publicCatalog";
import { publishOwnedProfile, unpublishOwnedProfile } from "@/lib/artist-profile/publication";
import { normalizePublicSlug } from "@/lib/artist-profile/publicSlug";
import { POST as postPublication } from "@/app/api/artist/profile/publication/route";
import { PUT as putProfile } from "@/app/api/artist/profile/route";
import { GET as getPublicWallet } from "@/app/api/artist/profile/[wallet]/route";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import type { PrismaClient } from "@prisma/client";

const PROOF = { sufficient: true as const };

async function bindSubject(client: PrismaClient, subject: string) {
  const store = createPrismaCBindStore(client);
  return provisionThenBind(store, {
    authSubject: { issuer: PRIVY_ISSUER, subject },
    proof: PROOF,
  });
}

function dtoKeys(value: object) {
  return Object.keys(value).sort();
}

describe("Public artist catalog", { timeout: 30_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
  });

  it("normalizes a stable public slug", () => {
    expect(normalizePublicSlug("@Los Andes")).toBe("los-andes");
    expect(normalizePublicSlug("losandes")).toBe("losandes");
  });

  it("keeps historical Cleaver and Sou URLs without duplicating persisted owners", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;

    const catalog = await listPublicCatalog();
    expect(catalog.map((entry) => entry.slug)).toEqual(expect.arrayContaining(["cleaver", "sou"]));
    expect(catalog.filter((entry) => entry.slug === "cleaver")).toHaveLength(1);

    const page = await getPublicArtistBySlug("cleaver");
    expect(page?.profile.slug).toBe("cleaver");
    expect(page?.commercial?.tracks.length).toBeGreaterThan(0);

    await client.actor.create({ data: { actorRef: "moc:actor:cleaver-owner" } });
    await upsertProfile(
      "0x4459A9a79B343A447A0e9811B02AEbc823707706",
      { artisticName: "CLEAVER", username: "cleaver", biography: "Ficha persistida" },
      "moc:actor:cleaver-owner"
    );
    const draftCatalog = await listPublicCatalog();
    expect(draftCatalog.filter((entry) => entry.slug === "cleaver")).toHaveLength(1);
    expect((await getPublicArtistBySlug("cleaver"))?.profile.bio).not.toBe("Ficha persistida");

    await publishOwnedProfile("moc:actor:cleaver-owner");
    const published = await listPublicCatalog();
    expect(published.filter((entry) => entry.slug === "cleaver")).toHaveLength(1);
    expect((await getPublicArtistBySlug("cleaver"))?.profile.bio).toBe("Ficha persistida");
  });

  it("publishes an existing band without releases and withdraws it from public surfaces", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await client.actor.create({ data: { actorRef: "moc:actor:banda-existente" } });
    const saved = await upsertProfile(
      null,
      {
        artisticName: "Los Andes",
        username: "losandes",
        biography: "Folk del valle",
        defaultRoyaltySplits: [{ role: "artist", percentage: 100 }],
      },
      "moc:actor:banda-existente"
    );
    expect(saved.published).toBe(false);
    expect((await listPublicCatalog()).some((entry) => entry.slug === "losandes")).toBe(false);
    expect(await getPublicArtistBySlug("losandes")).toBeNull();

    const published = await publishOwnedProfile("moc:actor:banda-existente");
    expect(published.published).toBe(true);
    expect(published.publicSlug).toBe("losandes");

    const catalog = await listPublicCatalog();
    const card = catalog.find((entry) => entry.slug === "losandes");
    expect(card).toMatchObject({
      name: "Los Andes",
      slug: "losandes",
      bio: "Folk del valle",
    });
    expect(dtoKeys(card!)).toEqual([...PUBLIC_ARTIST_DTO_KEYS].sort());
    expect(card).not.toHaveProperty("actorRef");
    expect(card).not.toHaveProperty("wallet");
    expect(card).not.toHaveProperty("defaultRoyaltySplits");

    const detail = await getPublicArtistBySlug("losandes");
    expect(detail?.commercial).toBeNull();
    expect(detail?.profile.name).toBe("Los Andes");

    await upsertProfile(
      null,
      { artisticName: "Los Andes Norte" },
      "moc:actor:banda-existente"
    );
    expect((await getPublicArtistBySlug("losandes"))?.profile.name).toBe("Los Andes Norte");
    expect((await publishOwnedProfile("moc:actor:banda-existente")).publicSlug).toBe("losandes");

    await unpublishOwnedProfile("moc:actor:banda-existente");
    expect((await listPublicCatalog()).some((entry) => entry.slug === "losandes")).toBe(false);
    expect(await getPublicArtistBySlug("losandes")).toBeNull();
    expect((await upsertProfile(null, { biography: "Sigue en Studio" }, "moc:actor:banda-existente")).biography).toBe(
      "Sigue en Studio"
    );
  });

  it("gives similar names different public URLs and does not assign reserved slugs", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await client.actor.create({ data: { actorRef: "moc:actor:andes-a" } });
    await client.actor.create({ data: { actorRef: "moc:actor:andes-b" } });
    await client.actor.create({ data: { actorRef: "moc:actor:impostor" } });

    await upsertProfile(null, { artisticName: "Los Andes", username: "losandes" }, "moc:actor:andes-a");
    await upsertProfile(null, { artisticName: "Los Andes", username: "losandes" }, "moc:actor:andes-b");
    const first = await publishOwnedProfile("moc:actor:andes-a");
    const second = await publishOwnedProfile("moc:actor:andes-b");
    expect(first.publicSlug).toBe("losandes");
    expect(second.publicSlug).toBe("losandes-2");

    await upsertProfile(null, { artisticName: "Otra banda", username: "cleaver" }, "moc:actor:impostor");
    const impostor = await publishOwnedProfile("moc:actor:impostor");
    expect(impostor.publicSlug).not.toBe("cleaver");
    expect((await getPublicArtistBySlug("cleaver"))?.profile.slug).toBe("cleaver");
  });

  it("keeps drafts private and rejects a foreign session", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const owner = await bindSubject(client, "did:privy:owner");
    const stranger = await bindSubject(client, "did:privy:stranger");
    expect(owner.ok && stranger.ok).toBe(true);
    if (!owner.ok || !stranger.ok) return;

    const ownerSession = await issueActorSession(
      { actorRef: owner.value.actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:owner" },
      client
    );
    const strangerSession = await issueActorSession(
      { actorRef: stranger.value.actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:stranger" },
      client
    );

    await upsertProfile(
      "0x1111111111111111111111111111111111111111",
      { artisticName: "Banda Borrador", username: "borrador", biography: "Privado" },
      owner.value.actorRef
    );

    const save = await putProfile(
      new NextRequest("http://localhost/api/artist/profile", {
        method: "PUT",
        headers: {
          authorization: `Bearer ${ownerSession.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          artisticName: "Banda Borrador",
          published: true,
          publicSlug: "borrador",
        }),
      })
    );
    expect(save.status).toBe(200);
    const saved = await save.json();
    expect(saved.published).toBe(false);
    expect(saved.publicSlug).toBeNull();
    expect(await getPublishedPublicProfileByWallet("0x1111111111111111111111111111111111111111")).toBeNull();

    const foreign = await postPublication(
      new NextRequest("http://localhost/api/artist/profile/publication", {
        method: "POST",
        headers: {
          authorization: `Bearer ${strangerSession.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ action: "publish", actorRef: owner.value.actorRef }),
      })
    );
    expect(foreign.status).toBe(404);

    const publish = await postPublication(
      new NextRequest("http://localhost/api/artist/profile/publication", {
        method: "POST",
        headers: {
          authorization: `Bearer ${ownerSession.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ action: "publish" }),
      })
    );
    expect(publish.status).toBe(200);

    const publicRead = await getPublicWallet(
      new NextRequest("http://localhost/api/artist/profile/0x1111111111111111111111111111111111111111"),
      { params: Promise.resolve({ wallet: "0x1111111111111111111111111111111111111111" }) }
    );
    const publicBody = await publicRead.json();
    expect(dtoKeys(publicBody)).toEqual([...PUBLIC_ARTIST_DTO_KEYS].sort());
    expect(JSON.stringify(publicBody)).not.toContain(owner.value.actorRef);
    expect(JSON.stringify(publicBody)).not.toContain("0x1111111111111111111111111111111111111111");
  });
});
