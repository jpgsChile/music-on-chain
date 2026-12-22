export type AuthorizeRewardOutcome =
  | { ok: true; reloaded: true }
  | { ok: true; reloaded: false }
  | { ok: false; code?: string };

function errorCode(caught: unknown): string | undefined {
  if (typeof caught === "object" && caught !== null && "code" in caught) {
    const code = (caught as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

/** Saving the reward authorization and reloading the desk are separate results. */
export async function authorizeRewardThenReload(input: {
  submit: () => Promise<void>;
  reload: () => Promise<void>;
  onSaved?: () => void;
}): Promise<AuthorizeRewardOutcome> {
  try {
    await input.submit();
  } catch (caught) {
    return { ok: false, code: errorCode(caught) };
  }
  input.onSaved?.();
  try {
    await input.reload();
    return { ok: true, reloaded: true };
  } catch {
    return { ok: true, reloaded: false };
  }
}
