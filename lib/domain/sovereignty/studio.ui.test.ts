import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getTranslations } from "@/lib/i18n";
import { groupStudioClaims, type StudioClaimView } from "./studioView";

function claim(partial: Partial<StudioClaimView> & Pick<StudioClaimView, "id" | "actorRef" | "state">): StudioClaimView {
  return {
    objectKind: "music_release",
    objectId: partial.id,
    kind: "composition",
    statement: partial.id,
    version: 1,
    versionHash: "hash",
    legalTitle: false,
    parties: [],
    consents: [],
    ...partial,
  };
}

describe("artist studio sovereignty presentation", () => {
  it("groups declarations, pending consent, accepted consent, and disputes", () => {
    const artist = "moc:actor:artist";
    const other = "moc:actor:other";
    const groups = groupStudioClaims(
      [
        claim({ id: "mine", actorRef: artist, state: "DECLARED" }),
        claim({
          id: "wait",
          actorRef: artist,
          state: "PENDING_CONSENT",
          parties: [{ actorRef: other }],
          consents: [],
        }),
        claim({
          id: "mine-turn",
          actorRef: other,
          state: "PENDING_CONSENT",
          parties: [{ actorRef: artist }],
        }),
        claim({ id: "done", actorRef: artist, state: "ACCEPTED" }),
        claim({ id: "fight", actorRef: artist, state: "DISPUTED" }),
      ],
      artist
    );
    expect(groups.declarations.map((row) => row.id)).toEqual(["mine", "wait", "done", "fight"]);
    expect(groups.pendingConsent.map((row) => row.id)).toEqual(["mine-turn"]);
    expect(groups.accepted.map((row) => row.id)).toEqual(["done"]);
    expect(groups.disputed.map((row) => row.id)).toEqual(["fight"]);
  });

  it("keeps accepted consent distinct from copyright in both locales", () => {
    for (const locale of ["es", "en"] as const) {
      const copy = getTranslations(locale).studio.sovereignty;
      expect(copy.status.DECLARED.length).toBeGreaterThan(0);
      expect(copy.status.PENDING_CONSENT.length).toBeGreaterThan(0);
      expect(copy.status.ACCEPTED.toLowerCase()).not.toContain("copyright");
      expect(copy.status.DISPUTED.length).toBeGreaterThan(0);
      expect(copy.notLegal.toLowerCase()).toContain("copyright");
    }
    const es = getTranslations("es");
    const en = getTranslations("en");
    expect(es.studio.nav.sovereignty).toBe("Declaraciones");
    expect(en.studio.nav.sovereignty).toBe("Declarations");
    const page = readFileSync(new URL("../../../app/dashboard/sovereignty/page.tsx", import.meta.url), "utf8");
    const sidebar = readFileSync(new URL("../../../components/studio/StudioSidebar.tsx", import.meta.url), "utf8");
    expect(page).toContain("getTranslations");
    expect(page).toContain("versionHash");
    expect(page).toContain("sessionExpired");
    expect(page).toContain("consentHint");
    expect(page).not.toContain("Wallet Address");
    expect(page).not.toContain("Publicar");
    expect(sidebar).toContain("/dashboard/sovereignty");
    const release = readFileSync(new URL("../../../app/dashboard/release/page.tsx", import.meta.url), "utf8");
    expect(release).not.toContain("/api/studio/sovereignty");
  });
});
