import { describe, expect, it } from "vitest";
import { classifyFanInviteRef } from "./fanInviteRef";

describe("fan invite identifier", () => {
  it("accepts a complete MOC actor identifier", () => {
    expect(classifyFanInviteRef(" moc:actor:22222222-2222-4222-8222-222222222222 ")).toEqual({
      ok: true,
      actorRef: "moc:actor:22222222-2222-4222-8222-222222222222",
    });
  });

  it("rejects email, wallet, and incomplete identifiers", () => {
    expect(classifyFanInviteRef("fan@example.com")).toEqual({ ok: false, problem: "email" });
    expect(classifyFanInviteRef("0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toEqual({
      ok: false,
      problem: "wallet",
    });
    expect(classifyFanInviteRef("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF")).toEqual({
      ok: false,
      problem: "wallet",
    });
    expect(classifyFanInviteRef("moc:actor:2222")).toEqual({ ok: false, problem: "incomplete" });
    expect(classifyFanInviteRef("22222222-2222-4222-8222-222222222222")).toEqual({
      ok: false,
      problem: "incomplete",
    });
  });
});
