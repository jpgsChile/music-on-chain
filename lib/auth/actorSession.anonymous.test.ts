import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { resolveVerifiedActorSession } from "./actorSession";

describe("anonymous actor session", () => {
  it("returns 401 before a database is required", async () => {
    const request = new NextRequest("http://127.0.0.1/api/identity/session");
    await expect(resolveVerifiedActorSession(request)).resolves.toEqual({
      error: "UNAUTHENTICATED",
      status: 401,
    });
  });
});
