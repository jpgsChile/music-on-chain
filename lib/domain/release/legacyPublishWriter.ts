/**
 * In-process writers that still insert PUBLISHED rows without publishPolicy.
 *
 * Allowed in Vitest, and in non-production only when MOC_LEGACY_CATALOG_FIXTURE=1.
 * Production and Vercel production always refuse, including when the flag is set.
 * This is not an HTTP publish route and does not enable checkout.
 */
export function assertLegacyPublishWriterAllowed(writer: string): void {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
    throw new Error(`LEGACY_PUBLISH_WRITER_FORBIDDEN:${writer}`);
  }
  if (process.env.NODE_ENV === "test") return;
  if (process.env.MOC_LEGACY_CATALOG_FIXTURE === "1") return;
  throw new Error(`LEGACY_PUBLISH_WRITER_FORBIDDEN:${writer}`);
}
