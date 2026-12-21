import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/domain/fanEconomy/display";
import { getTranslations } from "@/lib/i18n";
import {
  CAMPAIGN_CREATE_MONEY,
  moneyCommandFields,
  registeredCampaignMoney,
} from "@/lib/fan-economy/campaignMoney";

describe("Campaign desk money labels", () => {
  it("keeps campaign creation on USDC scale 6 and posts the registered campaign asset", () => {
    expect(CAMPAIGN_CREATE_MONEY).toEqual({ asset: "USDC", scale: 6 });
    expect(moneyCommandFields("10", CAMPAIGN_CREATE_MONEY)).toEqual({
      units: "10000000",
      scale: 6,
      asset: "USDC",
    });

    const registered = registeredCampaignMoney({
      committed: { asset: "USDC", scale: 6 },
    });
    expect(registered).toEqual({ asset: "USDC", scale: 6 });
    expect(moneyCommandFields("5", registered)).toEqual({
      units: "5000000",
      scale: 6,
      asset: "USDC",
    });

    const other = registeredCampaignMoney({
      committed: { asset: "EURC", scale: 6 },
    });
    expect(moneyCommandFields("5", other)).toEqual({
      units: "5000000",
      scale: 6,
      asset: "EURC",
    });
  });

  it("shows campaign total and maximum per participation with the asset code", () => {
    const es = getTranslations("es").studio.fanEconomy;
    const en = getTranslations("en").studio.fanEconomy;
    expect(es.campaignTotal).toBe("Presupuesto total de la campaña");
    expect(es.campaignBudgetHint).toBe("Es el límite para autorizar recompensas dentro de MOC.");
    expect(es.maxPerParticipation).toBe("Recompensa máxima por participación");
    expect(en.campaignTotal).toBe("Total campaign budget");
    expect(en.campaignBudgetHint).toBe("This is the limit for authorizing rewards inside MOC.");
    expect(en.maxPerParticipation).toBe("Maximum reward per participation");
    expect(formatMoney("20000000", 6, "USDC")).toBe("20 USDC");
    expect(formatMoney("5000000", 6, "USDC")).toBe("5 USDC");

    const desk = readFileSync("components/fan-economy/CampaignDesk.tsx", "utf8");
    expect(desk).toContain("t.campaignTotal");
    expect(desk).toContain("t.campaignBudgetHint");
    expect(desk).toContain("t.maxPerParticipation");
    expect(desk).toContain("CAMPAIGN_CREATE_MONEY.asset");
    expect(desk).toContain("registeredCampaignMoney");
    expect(desk).toContain("formatMoney");
    expect(desk).not.toContain("`$${");
    expect(desk).not.toContain('asset: "USDC"');
  });
});
