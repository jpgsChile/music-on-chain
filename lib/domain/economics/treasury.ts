type HostEnv = Record<string, string | undefined>;

/** Server configuration. Not a wallet and not an Actor created by this module. */
export const TREASURY_ACTOR_ENV = "MOC_TREASURY_ACTOR_REF";

const WALLET = /^0x[a-fA-F0-9]{40}$/;

export function readConfiguredTreasuryActorRef(env: HostEnv = process.env): string {
  const raw = env[TREASURY_ACTOR_ENV]?.trim() ?? "";
  if (!raw) throw new Error("TREASURY_ACTOR_UNCONFIGURED");
  if (WALLET.test(raw)) throw new Error("WALLET_IS_NOT_BENEFICIARY");
  if (!raw.startsWith("moc:actor:")) throw new Error("TREASURY_ACTOR_INVALID");
  return raw;
}

/**
 * Resolves the treasury Actor. Does not insert an Actor.
 * Callers that accrue a commission must invoke this before any write.
 */
export async function requireExistingTreasuryActor(
  env: HostEnv,
  exists: (actorRef: string) => Promise<boolean>
): Promise<string> {
  const actorRef = readConfiguredTreasuryActorRef(env);
  if (!(await exists(actorRef))) throw new Error("TREASURY_ACTOR_NOT_FOUND");
  return actorRef;
}
