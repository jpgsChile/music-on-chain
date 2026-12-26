const ACTOR_REF =
  /^moc:actor:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVM_WALLET = /^0x[0-9a-fA-F]{40}$/;
const STELLAR_WALLET = /^G[A-Z2-7]{55}$/;

export type FanInviteRefProblem = "email" | "wallet" | "incomplete";

/** Classify a pasted invite value before looking up the Actor. */
export function classifyFanInviteRef(raw: string): { ok: true; actorRef: string } | { ok: false; problem: FanInviteRefProblem } {
  const value = raw.trim();
  if (!value) return { ok: false, problem: "incomplete" };
  if (value.includes("@")) return { ok: false, problem: "email" };
  if (EVM_WALLET.test(value) || STELLAR_WALLET.test(value) || value.startsWith("0x")) {
    return { ok: false, problem: "wallet" };
  }
  if (!ACTOR_REF.test(value)) return { ok: false, problem: "incomplete" };
  return { ok: true, actorRef: value };
}
