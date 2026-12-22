import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { getTranslations } from "@/lib/i18n";
import { acceptMissionThenReload } from "./missionAccept";

describe("mission accept and reload", () => {
  it("keeps the participation id when the desk reload fails", async () => {
    const accept = vi.fn(async () => ({ id: "assignment:accepted" }));
    const reload = vi.fn(async () => {
      throw new Error("reload failed");
    });

    await expect(acceptMissionThenReload({ accept, reload })).resolves.toEqual({
      ok: true,
      assignmentId: "assignment:accepted",
      reloaded: false,
    });
    expect(accept).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("returns the same participation id on retry without a second accept side effect in the helper", async () => {
    const accept = vi.fn(async () => ({ id: "assignment:accepted" }));
    const reload = vi.fn(async () => undefined);

    await expect(acceptMissionThenReload({ accept, reload })).resolves.toEqual({
      ok: true,
      assignmentId: "assignment:accepted",
      reloaded: true,
    });
    await expect(acceptMissionThenReload({ accept, reload })).resolves.toEqual({
      ok: true,
      assignmentId: "assignment:accepted",
      reloaded: true,
    });
    expect(accept).toHaveBeenCalledTimes(2);
  });

  it("does not reload when accepting the mission fails", async () => {
    const accept = vi.fn(async () => {
      const error = new Error("failed") as Error & { code?: string };
      error.code = "CAMPAIGN_FULL";
      throw error;
    });
    const reload = vi.fn(async () => undefined);

    await expect(acceptMissionThenReload({ accept, reload })).resolves.toEqual({
      ok: false,
      code: "CAMPAIGN_FULL",
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it("announces the accepted mission, focuses its heading once, and keeps accept errors on the card", () => {
    const fan = readFileSync("components/fan-economy/SupportMusic.tsx", "utf8");
    const es = getTranslations("es").studio.fanEconomy;
    const en = getTranslations("en").studio.fanEconomy;
    expect(fan).toContain("acceptMissionThenReload");
    expect(fan).toContain("t.missionAccepted");
    expect(fan).toContain("assignment-heading-");
    expect(fan).toContain("accept-error-");
    expect(fan).toContain("focusedAssignment");
    expect(fan).not.toContain("autoFocus");
    expect(es.missionAccepted).toBe("Misión aceptada");
    expect(es.refreshStatus).toBe("Actualizar estado");
    expect(en.missionAccepted).toBe("Mission accepted");
    expect(en.refreshStatus).toBe("Update status");
  });
});
