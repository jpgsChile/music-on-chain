import { describe, expect, it } from "vitest";
import { orderFanAssignments } from "./missionOrder";

describe("fan mission order", () => {
  it("puts current work first and keeps the newest delivery ahead of older ones", () => {
    const ordered = orderFanAssignments([
      { id: "old-authorized", state: "verified", createdAt: "2026-12-20T10:00:00.000Z" },
      { id: "old-rejected", state: "rejected", createdAt: "2026-12-20T11:00:00.000Z" },
      { id: "pilot-review", state: "evidence-submitted", createdAt: "2026-12-21T23:10:00.000Z" },
      { id: "pilot-active", state: "active", createdAt: "2026-12-21T23:09:00.000Z" },
      { id: "pilot-approved", state: "verified", createdAt: "2026-12-21T23:11:00.000Z" },
    ]);

    expect(ordered.map((row) => row.id)).toEqual([
      "pilot-active",
      "pilot-review",
      "pilot-approved",
      "old-authorized",
      "old-rejected",
    ]);
  });

  it("keeps the just accepted mission first", () => {
    const ordered = orderFanAssignments(
      [
        { id: "older-active", state: "active", createdAt: "2026-12-21T22:00:00.000Z" },
        { id: "just-accepted", state: "active", createdAt: "2026-12-21T23:00:00.000Z" },
      ],
      "just-accepted"
    );
    expect(ordered.map((row) => row.id)).toEqual(["just-accepted", "older-active"]);
  });
});
