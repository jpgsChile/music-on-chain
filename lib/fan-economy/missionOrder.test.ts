import { describe, expect, it } from "vitest";
import { orderAvailableMissions, orderFanAssignments } from "./missionOrder";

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

describe("available mission order", () => {
  it("puts invite missions with seats first, keeps date order in each group, and leaves exhausted seats last", () => {
    const ordered = orderAvailableMissions([
      { id: "open-old", title: "Comparte el lanzamiento", accessMode: "open", seatsRemaining: null, seatsExhausted: false },
      { id: "open-newer", title: "Otra misión abierta", accessMode: "open", seatsRemaining: null, seatsExhausted: false },
      {
        id: "invite-full",
        title: "Comparte el lanzamiento piloto",
        accessMode: "invite",
        seatsRemaining: 0,
        seatsExhausted: true,
      },
      {
        id: "primer-qa-week3",
        title: "Primer QA Week3",
        accessMode: "invite",
        seatsRemaining: 1,
        seatsExhausted: false,
      },
      {
        id: "invite-full-later",
        title: "Mision invita 1 FAN",
        accessMode: "invite",
        seatsRemaining: 0,
        seatsExhausted: true,
      },
    ]);

    expect(ordered.map((row) => row.id)).toEqual([
      "primer-qa-week3",
      "open-old",
      "open-newer",
      "invite-full",
      "invite-full-later",
    ]);
  });

  it("keeps the server date order when two invite missions still have seats", () => {
    const ordered = orderAvailableMissions([
      { id: "invite-earlier", accessMode: "invite", seatsRemaining: 1, seatsExhausted: false },
      { id: "open", accessMode: "open", seatsRemaining: null, seatsExhausted: false },
      { id: "invite-later", accessMode: "invite", seatsRemaining: 2, seatsExhausted: false },
    ]);

    expect(ordered.map((row) => row.id)).toEqual(["invite-earlier", "invite-later", "open"]);
  });
});
