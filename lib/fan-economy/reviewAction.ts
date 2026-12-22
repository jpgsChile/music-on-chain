export type ReviewLock = { current: string | null };

export type ReviewActionOutcome =
  | { ok: true; ignored: true }
  | { ok: true; ignored: false; assignmentId: string }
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
  if (lock.current) return false;
  lock.current = assignmentId;
  return true;
}

/** The first press owns the review. Later presses wait until that decision finishes. */
export async function reviewEvidenceOnce(input: {
  assignmentId: string;
  lock: ReviewLock;
  submit: () => Promise<void>;
  reload: () => Promise<void>;
  held?: boolean;
}): Promise<ReviewActionOutcome> {
  if (!input.held && !tryClaimReview(input.lock, input.assignmentId)) {
    return { ok: true, ignored: true };
  }
  if (input.held && input.lock.current !== input.assignmentId) {
    return { ok: true, ignored: true };
  }
  try {
    await input.submit();
    await input.reload();
    return { ok: true, ignored: false, assignmentId: input.assignmentId };
  } catch (caught) {
    return { ok: false, ignored: false, assignmentId: input.assignmentId, code: errorCode(caught) };
  } finally {
    input.lock.current = null;
  }
}
