import ProtocolExperience from "@/components/protocol/ProtocolExperience";
import { stellarExpertTransactionUrl } from "@/lib/fan-economy/materialization/presentation";
import { getTranslations } from "@/lib/i18n";
import { getLocaleFromCookie } from "@/lib/locale-server";

const WEEK_3_SETTLEMENT = "743940d561be37076e409255ada73f7a1c633b3851001b940b2dcef87d65e8e8";

export default async function AboutPage() {
  const locale = await getLocaleFromCookie();
  const t = getTranslations(locale);
  const evidenceUrl = stellarExpertTransactionUrl("testnet", WEEK_3_SETTLEMENT);

  return (
    <>
      <ProtocolExperience />
      {evidenceUrl && (
        <section className="mx-auto max-w-6xl border-t border-border px-4 py-6 sm:px-6 lg:px-8">
          <span className="mr-3 text-xs font-medium text-foreground/60">
            {t.publicProof.testnetBadge}
          </span>
          <a
            href={evidenceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-accent underline-offset-4 hover:underline"
          >
            {t.publicProof.viewTransaction}
          </a>
        </section>
      )}
    </>
  );
}
