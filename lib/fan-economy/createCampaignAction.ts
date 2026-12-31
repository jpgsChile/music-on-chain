export type CreateCampaignOutcome =
  | { ok: true; reloaded: true; campaignId: string }
  | { ok: true; reloaded: false; campaignId: string }
  | { ok: false; code?: string };

function errorCode(caught: unknown): string | undefined {
  if (typeof caught === "object" && caught !== null && "code" in caught) {
    const code = (caught as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

/** Saving the campaign and reloading the desk are separate results. */
export async function createCampaignThenReload(input: {
  submit: () => Promise<{ id: string }>;
  reload: () => Promise<void>;
  onSaved?: (campaign: { id: string }) => void;
}): Promise<CreateCampaignOutcome> {
  let campaignId = "";
  try {
    const created = await input.submit();
    campaignId = created.id;
  } catch (caught) {
    return { ok: false, code: errorCode(caught) };
  }
  input.onSaved?.({ id: campaignId });
  try {
    await input.reload();
    return { ok: true, reloaded: true, campaignId };
  } catch {
    return { ok: true, reloaded: false, campaignId };
  }
}
