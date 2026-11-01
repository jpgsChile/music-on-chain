import { getAddress } from "viem";
import { BASE_SEPOLIA_USDC_OBSERVATION } from "./usdcObservation";

export type UsdcProbe = {
  chainId: number;
  proxy: string;
  decimals: number;
  implementation: string;
  implementationBytecodeSha256: string;
  sources: number;
};

export type UsdcPinResult = {
  matchesPin: boolean;
  activation: "CLOSED";
  quorum: false;
  reason: string;
};

/** One observation can match the pin. It cannot prove independent finality. */
export function compareUsdcToPin(probe: UsdcProbe): UsdcPinResult {
  const pin = BASE_SEPOLIA_USDC_OBSERVATION;
  const closed = { activation: "CLOSED" as const, quorum: false as const };
  if (probe.sources < 2) {
    const identity = identityMatches(probe);
    return {
      ...closed,
      matchesPin: identity,
      reason: identity ? "SINGLE_SOURCE_MATCHES_PIN" : "SINGLE_SOURCE_DIVERGES",
    };
  }
  if (probe.chainId !== pin.chainId) return { ...closed, matchesPin: false, reason: "CHAIN_CHANGED" };
  if (getAddress(probe.proxy) !== getAddress(pin.proxy)) {
    return { ...closed, matchesPin: false, reason: "PROXY_CHANGED" };
  }
  if (probe.decimals !== pin.decimals) return { ...closed, matchesPin: false, reason: "DECIMALS_CHANGED" };
  if (getAddress(probe.implementation) !== getAddress(pin.implementation)) {
    return { ...closed, matchesPin: false, reason: "IMPLEMENTATION_ADDRESS_CHANGED" };
  }
  if (probe.implementationBytecodeSha256 !== pin.implementationBytecodeSha256) {
    return { ...closed, matchesPin: false, reason: "IMPLEMENTATION_BYTECODE_CHANGED" };
  }
  return { ...closed, matchesPin: true, reason: "PIN_MATCHES_TWO_SOURCES_FINALITY_STILL_SEPARATE" };
}

function identityMatches(probe: UsdcProbe): boolean {
  const pin = BASE_SEPOLIA_USDC_OBSERVATION;
  return (
    probe.chainId === pin.chainId &&
    getAddress(probe.proxy) === getAddress(pin.proxy) &&
    probe.decimals === pin.decimals &&
    getAddress(probe.implementation) === getAddress(pin.implementation) &&
    probe.implementationBytecodeSha256 === pin.implementationBytecodeSha256
  );
}
