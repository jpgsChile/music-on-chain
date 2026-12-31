import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { getTranslations } from "@/lib/i18n";
import { tryClaimAction, type ActionLock } from "./actionLock";
import { createCampaignThenReload } from "./createCampaignAction";

describe("create campaign and reload", () => {
  it("sends one create when two presses overlap", async () => {
    const lock: ActionLock = { current: null };
    const submit = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return { id: "campaign:new" };
    });
    const reload = vi.fn(async () => undefined);

    const run = async () => {
      if (!tryClaimAction(lock, "create-campaign")) return { ignored: true as const };
      try {
        return await createCampaignThenReload({ submit, reload });
      } finally {
        lock.current = null;
      }
    };

    const [first, second] = await Promise.all([run(), run()]);
    expect(first).toEqual({ ok: true, reloaded: true, campaignId: "campaign:new" });
    expect(second).toEqual({ ignored: true });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("keeps the created campaign when reload fails", async () => {
    const submit = vi.fn(async () => ({ id: "campaign:saved" }));
    const reload = vi.fn(async () => {
      throw new Error("reload failed");
    });
    const onSaved = vi.fn();

    await expect(createCampaignThenReload({ submit, reload, onSaved })).resolves.toEqual({
      ok: true,
      reloaded: false,
      campaignId: "campaign:saved",
    });
    expect(onSaved).toHaveBeenCalledWith({ id: "campaign:saved" });
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("announces the new campaign and the invite identifier in Spanish and English", () => {
    const artist = readFileSync("components/fan-economy/CampaignDesk.tsx", "utf8");
    const fan = readFileSync("components/fan-economy/SupportMusic.tsx", "utf8");
    const es = getTranslations("es").studio.fanEconomy;
    const en = getTranslations("en").studio.fanEconomy;
    expect(artist).toContain("createCampaignThenReload");
    expect(artist).toContain("campaign-card-");
    expect(artist).toContain("t.campaignCreated");
    expect(artist).toContain("t.inviteFanHint");
    expect(artist).toContain("t.refreshStatus");
    expect(fan).toContain("t.copyFanId");
    expect(fan).toContain("/api/identity/session");
    expect(es.inviteAlreadyParticipating).toBe("Este fan ya participa en esta campaña");
    expect(es.inviteAlreadyRegistered).toBe("Invitación ya registrada");
    expect(es.inviteSeatHint).toBe(
      "Los cupos son por campaña. Cada fan puede participar en una misión de esta campaña"
    );
    expect(es.seatsExhausted).toBe("Cupo agotado");
    expect(es.campaignCreated).toBe("Campaña creada");
    expect(es.refreshStatus).toBe("Actualizar estado");
    expect(es.copyFanId).toBe("Copiar identificador");
    expect(es.fanIdCopied).toBe("Identificador copiado");
    expect(en.inviteAlreadyParticipating).toBe("This fan already participates in this campaign");
    expect(en.inviteAlreadyRegistered).toBe("Invitation already registered");
    expect(en.campaignCreated).toBe("Campaign created");
    expect(en.copyFanId).toBe("Copy identifier");
    expect(en.fanIdCopied).toBe("Identifier copied");
  });
});
