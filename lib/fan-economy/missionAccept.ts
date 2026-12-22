export type MissionAcceptOutcome =
  | { ok: true; assignmentId: string; reloaded: true }
  | { ok: true; assignmentId: string; reloaded: false }
  | { ok: false; code?: string };

function errorCode(caught: unknown): string | undefined {
  if (typeof caught === "object" && caught !== null && "code" in caught) {
    const code = (caught as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function assignmentIdOf(value: unknown): string | null {
  if (typeof value !== "object" || value === null || !("id" in value)) return null;
  const id = (value as { id?: unknown }).id;
  return typeof id === "string" && id.trim() ? id : null;
}

/** Saving the participation and reloading the desk are separate results. */
export async function acceptMissionThenReload(input: {
  accept: () => Promise<unknown>;
  reload: () => Promise<void>;
}): Promise<MissionAcceptOutcome> {
  let assignmentId: string | null = null;
  try {
    assignmentId = assignmentIdOf(await input.accept());
    if (!assignmentId) return { ok: false };
  } catch (caught) {
    return { ok: false, code: errorCode(caught) };
  }
  try {
    await input.reload();
    return { ok: true, assignmentId, reloaded: true };
  } catch {
    return { ok: true, assignmentId, reloaded: false };
  }
}
