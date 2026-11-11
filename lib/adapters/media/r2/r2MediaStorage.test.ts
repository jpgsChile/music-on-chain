import { describe, expect, it } from "vitest";
import { loadR2Config } from "./config";
import { createR2MediaStorage } from "./r2MediaStorage";
import { MediaDomainError } from "@/lib/domain/media/errors";

describe("R2 adapter — G2", () => {
  it("fails closed when env is incomplete", () => {
    const result = loadR2Config({});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.missing.length).toBeGreaterThan(0);
    }
  });

  it("loads config when all required vars are present", () => {
    const result = loadR2Config({
      R2_ACCOUNT_ID: "acct",
      R2_ACCESS_KEY_ID: "key",
      R2_SECRET_ACCESS_KEY: "secret",
      R2_BUCKET: "moc-media-dev",
      R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com",
      R2_REGION: "auto",
    });
    expect(result.ok).toBe(true);
  });

  it("createReadGrant rejects invalid TTL without calling the network", async () => {
    const port = createR2MediaStorage({
      accountId: "acct",
      accessKeyId: "key",
      secretAccessKey: "secret",
      bucket: "bucket",
      endpoint: "https://acct.r2.cloudflarestorage.com",
      region: "auto",
    });
    await expect(port.createReadGrant("k", 0)).rejects.toBeInstanceOf(MediaDomainError);
    await expect(port.createReadGrant("k", 0)).rejects.toMatchObject({
      code: "MEDIA_INTENT_INVALID",
    });
    await expect(port.createReadGrant("", 60)).rejects.toMatchObject({
      code: "MEDIA_INTENT_INVALID",
    });
  });
});
