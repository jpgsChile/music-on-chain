import { describe, expect, it } from "vitest";
import {
  BASE_MAINNET_CHAIN_ID,
  BASE_SEPOLIA_CHAIN_ID,
  assessUsdcDepositPolicy,
  usdcDepositUiAllowed,
} from "./usdcDepositPolicy";

describe("assessUsdcDepositPolicy — UX-001 fail-closed", () => {
  it("labels Base Sepolia 84532 as test environment and never enables deposits", () => {
    const a = assessUsdcDepositPolicy(BASE_SEPOLIA_CHAIN_ID);
    expect(a.isBaseSepolia).toBe(true);
    expect(a.environmentKind).toBe("base_sepolia");
    expect(a.depositsEnabled).toBe(false);
    expect(a.environmentLabelEs).toContain("Base Sepolia");
    expect(a.environmentLabelEs).toContain("pruebas");
    expect(a.environmentLabelEn).toContain("Base Sepolia");
    expect(a.environmentLabelEn.toLowerCase()).toContain("test");
    expect(usdcDepositUiAllowed(BASE_SEPOLIA_CHAIN_ID)).toBe(false);
  });

  it("does not enable deposits for Base mainnet 8453", () => {
    const a = assessUsdcDepositPolicy(BASE_MAINNET_CHAIN_ID);
    expect(a.depositsEnabled).toBe(false);
    expect(a.isBaseSepolia).toBe(false);
    expect(a.environmentKind).toBe("base_mainnet");
    expect(usdcDepositUiAllowed(BASE_MAINNET_CHAIN_ID)).toBe(false);
  });

  it("does not enable deposits for an unknown chainId", () => {
    const a = assessUsdcDepositPolicy(1);
    expect(a.depositsEnabled).toBe(false);
    expect(a.environmentKind).toBe("unknown");
    expect(usdcDepositUiAllowed(999_999)).toBe(false);
  });

  it("does not enable deposits for a non-Sepolia L2 that is not Base mainnet", () => {
    // e.g. Optimism — still fail-closed
    expect(assessUsdcDepositPolicy(10).depositsEnabled).toBe(false);
  });
});
