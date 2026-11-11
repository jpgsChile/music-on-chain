/**
 * Studio catalog fetch — always scoped by authorized ArtistProfile id.
 */

export type StudioReleaseRow = {
  id: string;
  title: string;
  status: string;
  workId?: string;
  work?: { title?: string } | null;
  actorRef: string;
  publishedAt?: string | null;
  tracks?: unknown[];
  participations?: {
    actorRef?: string | null;
    displayName?: string;
    revenueSharePercent?: number;
  }[];
};

export async function fetchStudioReleases(
  artistProfileId: string
): Promise<{ ok: true; value: StudioReleaseRow[] } | { ok: false; error: string; status: number }> {
  const id = artistProfileId.trim();
  if (!id) return { ok: false, error: "ARTIST_PROFILE_REQUIRED", status: 400 };

  const res = await fetch(`/api/releases?artistProfileId=${encodeURIComponent(id)}`, {
    credentials: "include",
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    value?: StudioReleaseRow[];
  };
  if (!res.ok || !data.ok) {
    return {
      ok: false,
      error: data.error ?? "RELEASES_FETCH_FAILED",
      status: res.status,
    };
  }
  return { ok: true, value: Array.isArray(data.value) ? data.value : [] };
}

/** Economic surfaces: only PUBLISHED rows count as commercial catalog. */
export function publishedCatalogOnly(rows: StudioReleaseRow[]): StudioReleaseRow[] {
  return rows.filter((r) => r.status === "PUBLISHED");
}
