import { afterEach, describe, expect, it } from "vitest";
import { assertLegacyPublishWriterAllowed } from "./legacyPublishWriter";

const env = process.env as Record<string, string | undefined>;

describe("legacy publish writers", () => {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    MOC_LEGACY_CATALOG_FIXTURE: process.env.MOC_LEGACY_CATALOG_FIXTURE,
  };

  afterEach(() => {
    env.NODE_ENV = previous.NODE_ENV;
    env.VERCEL_ENV = previous.VERCEL_ENV;
    env.MOC_LEGACY_CATALOG_FIXTURE = previous.MOC_LEGACY_CATALOG_FIXTURE;
  });

  it("allows Vitest and a non-production fixture flag", () => {
    env.NODE_ENV = "test";
    delete env.VERCEL_ENV;
    delete env.MOC_LEGACY_CATALOG_FIXTURE;
    expect(() => assertLegacyPublishWriterAllowed("persistMusicRelease")).not.toThrow();

    env.NODE_ENV = "development";
    env.MOC_LEGACY_CATALOG_FIXTURE = "1";
    expect(() => assertLegacyPublishWriterAllowed("copyCertifiedHackathonProof")).not.toThrow();
  });

  it("refuses production and an unmarked development call", () => {
    env.NODE_ENV = "production";
    env.MOC_LEGACY_CATALOG_FIXTURE = "1";
    expect(() => assertLegacyPublishWriterAllowed("persistMusicRelease")).toThrow(
      "LEGACY_PUBLISH_WRITER_FORBIDDEN"
    );

    env.NODE_ENV = "development";
    env.VERCEL_ENV = "production";
    expect(() => assertLegacyPublishWriterAllowed("copyCertifiedHackathonProof")).toThrow(
      "LEGACY_PUBLISH_WRITER_FORBIDDEN"
    );

    env.NODE_ENV = "development";
    delete env.VERCEL_ENV;
    delete env.MOC_LEGACY_CATALOG_FIXTURE;
    expect(() => assertLegacyPublishWriterAllowed("persistMusicRelease")).toThrow(
      "LEGACY_PUBLISH_WRITER_FORBIDDEN"
    );
  });
});
