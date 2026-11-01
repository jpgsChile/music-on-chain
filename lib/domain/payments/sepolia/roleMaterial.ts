import { getAddress, isAddress } from "viem";

export const ROLE_IDS = [
  "DEPLOYER",
  "ORDER_SIGNER",
  "MOC_TREASURY",
  "ARTIST_WALLET",
  "FAN_WALLET",
] as const;

export type RoleId = (typeof ROLE_IDS)[number];

export type RoleMaterial =
  | { role: RoleId; status: "MISSING" }
  | { role: RoleId; status: "PRIVATE_KEY_REJECTED" }
  | { role: RoleId; status: "SECRET_MATERIAL_REJECTED" }
  | { role: RoleId; status: "ADDRESS_PRESENT_UNVERIFIED"; address: `0x${string}` };

const PRIVATE_KEY = /^(0x)?[0-9a-fA-F]{64}$/;

/**
 * Accepts a public address for a role. A private key or a seed phrase is rejected
 * and is not copied into the result.
 */
export function classifyRoleMaterial(role: RoleId, value: string | undefined): RoleMaterial {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return { role, status: "MISSING" };
  if (PRIVATE_KEY.test(trimmed)) return { role, status: "PRIVATE_KEY_REJECTED" };
  if (trimmed.split(/\s+/).length >= 12) return { role, status: "SECRET_MATERIAL_REJECTED" };
  if (!isAddress(trimmed)) return { role, status: "SECRET_MATERIAL_REJECTED" };
  return { role, status: "ADDRESS_PRESENT_UNVERIFIED", address: getAddress(trimmed) };
}

export const ROLE_ENV_NAMES: Record<RoleId, string> = {
  DEPLOYER: "MOC_DEPLOYER_ADDRESS",
  ORDER_SIGNER: "MOC_ORDER_SIGNER_ADDRESS",
  MOC_TREASURY: "MOC_TREASURY_ADDRESS",
  ARTIST_WALLET: "MOC_ARTIST_WALLET_ADDRESS",
  FAN_WALLET: "MOC_FAN_WALLET_ADDRESS",
};

export function classifyConfiguredRoles(env: Record<string, string | undefined>): RoleMaterial[] {
  return ROLE_IDS.map((role) => classifyRoleMaterial(role, env[ROLE_ENV_NAMES[role]]));
}
