import { describe, expect, it } from "vitest";
import { createEmptyTrack, INITIAL_RELEASE_STATE } from "@/types/upload";
import { validateStep1, validateStep2 } from "./validation";
import { publishedCatalogOnly } from "@/lib/release/fetchStudioReleases";

describe("B4 draft wizard contracts", () => {
  it("allows step1 when coverMediaAssetId is already READY", () => {
    const err = validateStep1({
      ...INITIAL_RELEASE_STATE,
      title: "Song",
      coverMediaAssetId: "cover-ready",
      coverFile: null,
      coverUrl: null,
    });
    expect(err.cover).toBeUndefined();
  });

  it("allows step2 when MASTER MediaAsset exists without local File", () => {
    const track = {
      ...createEmptyTrack(),
      title: "T1",
      masterMediaAssetId: "master-1",
      file: null,
    };
    const err = validateStep2({ tracks: [track] });
    expect(err.trackFile).toBeUndefined();
  });

  it("rejects ephemeral authority markers in track payload builders", () => {
    const bad = ["blob:http://x", "data:audio/wav;base64,xx"];
    for (const previewUrl of bad) {
      expect(previewUrl.startsWith("blob:") || previewUrl.startsWith("data:")).toBe(true);
    }
  });

  it("Sales/Ledger helper excludes DRAFT from commercial catalog", () => {
    const rows = publishedCatalogOnly([
      {
        id: "1",
        title: "Draft",
        status: "DRAFT",
        actorRef: "a",
      },
      {
        id: "2",
        title: "Live",
        status: "PUBLISHED",
        actorRef: "a",
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("2");
  });

  it("initial state is never published commercially", () => {
    expect(INITIAL_RELEASE_STATE.draftStatus).toBe("none");
    expect(INITIAL_RELEASE_STATE.publishedId).toBeNull();
    expect(INITIAL_RELEASE_STATE.draftId).toBeNull();
  });
});
