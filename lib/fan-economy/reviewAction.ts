import { tryClaimAction, type ActionLock } from "./actionLock";

export type ReviewLock = ActionLock;

export type ReviewActionOutcome =
  | { ok: true; ignored: true }
  | { ok: true; ignored: false; assignmentId: string; reloaded: boolean }
  | { ok: false; ignored: false; assignmentId: string; code?: string };

function errorCode(caught: unknown): string | undefined {
  if (typeof caught === "object" && caught !== null && "code" in caught) {
    const code = (caught as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

/** Claim the review on the first press, before any await. */
export function tryClaimReview(lock: ReviewLock, assignmentId: string): boolean {
  return tryClaimAction(lock, assignmentId);
}

/** The first press owns the review. Later presses wait until that decision finishes. */
export async function reviewEvidenceOnce(input: {
  assignmentId: string;
  lock: ReviewLock;
  submit: () => Promise<void>;
  reload: () => Promise<void>;
  held?: boolean;
  onSaved?: () => void;
}): Promise<ReviewActionOutcome> {
  if (!input.held && !tryClaimReview(input.lock, input.assignmentId)) {
    return { ok: true, ignored: true };
  }
  if (input.held && input.lock.current !== input.assignmentId) {
    return { ok: true, ignored: true };
  }
  try {
    await input.submit();
  } catch (caught) {
    input.lock.current = null;
    return { ok: false, ignored: false, assignmentId: input.assignmentId, code: errorCode(caught) };
  }
  input.onSaved?.();
  try {
    await input.reload();
    return { ok: true, ignored: false, assignmentId: input.assignmentId, reloaded: true };
  } catch {
    return { ok: true, ignored: false, assignmentId: input.assignmentId, reloaded: false };
  } finally {
    input.lock.current = null;
  }
}
