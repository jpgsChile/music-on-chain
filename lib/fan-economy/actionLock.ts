export type ActionLock = { current: string | null };

/** Claim the action on the first press, before any await. */
export function tryClaimAction(lock: ActionLock, actionId: string): boolean {
  if (lock.current) return false;
  lock.current = actionId;
  return true;
}

export function releaseAction(lock: ActionLock, actionId?: string) {
  if (actionId && lock.current !== actionId) return;
  lock.current = null;
}
