export type PrivyOriginDecision = "ALLOWED" | "ORIGIN_NOT_AUTHORIZED";

export function assessPrivyBrowserOrigin(
  origin: string,
  allowedDomains: readonly string[],
): PrivyOriginDecision {
  const current = origin.replace(/\/$/, "");
  const allowed = allowedDomains.some((domain) => domain.replace(/\/$/, "") === current);
  return allowed ? "ALLOWED" : "ORIGIN_NOT_AUTHORIZED";
}

export async function loadPrivyAllowedDomains(
  appId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<readonly string[] | null> {
  if (!appId) return null;
  const response = await fetchImpl(
    `https://auth.privy.io/api/v1/apps/${encodeURIComponent(appId)}`,
    { signal: AbortSignal.timeout(5000) },
  );
  if (!response.ok) return null;
  const body = (await response.json()) as { allowed_domains?: unknown };
  if (!Array.isArray(body.allowed_domains)) return null;
  return body.allowed_domains.filter((item): item is string => typeof item === "string");
}
