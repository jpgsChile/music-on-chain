import { describe, expect, it } from "vitest";
import { assessPrivyBrowserOrigin, loadPrivyAllowedDomains } from "./privyOrigin";

const observedAllowlist = [
  "http://localhost:3000",
  "http://localhost:3010",
  "https://music-on-chain.vercel.app",
  "https://moc-hackathon-rc.vercel.app",
];

describe("assessPrivyBrowserOrigin", () => {
  it("allows an origin that is present and rejects the pilot dev origins", () => {
    expect(assessPrivyBrowserOrigin("http://localhost:3000", observedAllowlist)).toBe("ALLOWED");
    expect(assessPrivyBrowserOrigin("http://localhost:3000/", observedAllowlist)).toBe("ALLOWED");
    expect(assessPrivyBrowserOrigin("http://127.0.0.1:3461", observedAllowlist)).toBe(
      "ORIGIN_NOT_AUTHORIZED",
    );
    expect(assessPrivyBrowserOrigin("http://localhost:3461", observedAllowlist)).toBe(
      "ORIGIN_NOT_AUTHORIZED",
    );
  });
});

describe("loadPrivyAllowedDomains", () => {
  it("returns only string domains and never the app id", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ allowed_domains: ["http://localhost:3000", 1] }), {
        status: 200,
      })) as typeof fetch;
    const domains = await loadPrivyAllowedDomains("app-id-not-logged", fetchImpl);
    expect(domains).toEqual(["http://localhost:3000"]);
  });

  it("returns null when the config request fails", async () => {
    const fetchImpl = (async () => new Response("", { status: 403 })) as typeof fetch;
    await expect(loadPrivyAllowedDomains("app-id-not-logged", fetchImpl)).resolves.toBeNull();
  });
});
