/**
 * Server-only R2 configuration. Never use NEXT_PUBLIC_* for secrets.
 */

export type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint: string;
  region: string;
};

export type R2ConfigResult =
  | { ok: true; config: R2Config }
  | { ok: false; error: "R2_NOT_CONFIGURED"; missing: string[] };

export function loadR2Config(
  env: Record<string, string | undefined> = process.env,
): R2ConfigResult {
  const accountId = env.R2_ACCOUNT_ID?.trim() ?? "";
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const bucket = env.R2_BUCKET?.trim() ?? "";
  const endpoint =
    env.R2_ENDPOINT?.trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
  const region = env.R2_REGION?.trim() || "auto";

  const missing: string[] = [];
  if (!accountId) missing.push("R2_ACCOUNT_ID");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (!bucket) missing.push("R2_BUCKET");
  if (!endpoint) missing.push("R2_ENDPOINT");

  if (missing.length) {
    return { ok: false, error: "R2_NOT_CONFIGURED", missing };
  }

  return {
    ok: true,
    config: {
      accountId,
      accessKeyId,
      secretAccessKey,
      bucket,
      endpoint,
      region,
    },
  };
}
