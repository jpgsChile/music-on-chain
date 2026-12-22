import { decimalToUnits } from "@/lib/domain/fanEconomy/display";

/** Campaign creation stays on the existing USDC ledger. There is no token selector. */
export const CAMPAIGN_CREATE_MONEY = { asset: "USDC", scale: 6 } as const;

export type CampaignMoney = { asset: string; scale: number };

export function registeredCampaignMoney(campaign: {
  committed: { asset: string; scale: number };
}): CampaignMoney {
  return { asset: campaign.committed.asset, scale: campaign.committed.scale };
}

export function moneyCommandFields(decimal: string, money: CampaignMoney) {
  return {
    units: decimalToUnits(decimal, money.scale).toString(),
    scale: money.scale,
    asset: money.asset,
  };
}
