import { FanEconomyError } from "@/lib/domain/fanEconomy/errors";

export const DIGITAL_PROMOTION_TEMPLATE = "digital-promotion";
export const LEGACY_STATEMENT_TEMPLATE = "legacy-statement";

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "si",
]);

function isTrackingParam(key: string): boolean {
  const normalized = key.toLowerCase();
  return normalized.startsWith("utm_") || TRACKING_PARAMS.has(normalized);
}

/**
 * Digital-promotion URL equivalence:
 * - trim, require http(s) with a host
 * - lowercase scheme and host; drop default ports
 * - drop the fragment
 * - drop tracking query keys (utm_*, fbclid, gclid, dclid, msclkid, mc_cid, mc_eid, igshid, si)
 * - keep path case and remaining query values; sort remaining query keys
 * - drop a trailing slash except for the root path
 * The server never fetches the URL. A human reviewer checks that the post is public and meets the mission.
 */
export function canonicalizeEvidenceUrl(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new FanEconomyError("EVIDENCE_URL_INVALID");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new FanEconomyError("EVIDENCE_URL_INVALID");
  }
  if (!parsed.hostname) throw new FanEconomyError("EVIDENCE_URL_INVALID");

  parsed.hash = "";
  parsed.protocol = parsed.protocol.toLowerCase();
  parsed.hostname = parsed.hostname.toLowerCase();
  if (
    (parsed.protocol === "http:" && parsed.port === "80") ||
    (parsed.protocol === "https:" && parsed.port === "443")
  ) {
    parsed.port = "";
  }

  const kept = [...parsed.searchParams.entries()]
    .filter(([key]) => !isTrackingParam(key))
    .sort(([leftKey, leftValue], [rightKey, rightValue]) =>
      leftKey === rightKey ? leftValue.localeCompare(rightValue) : leftKey.localeCompare(rightKey)
    );
  parsed.search = "";
  for (const [key, value] of kept) parsed.searchParams.append(key, value);

  if (parsed.pathname.length > 1) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  }

  return parsed.toString();
}

export function isDigitalPromotionTemplate(template: string | null | undefined): boolean {
  return template === DIGITAL_PROMOTION_TEMPLATE;
}
