import { classifyPrivyAppId, privySessionValidated } from "@/lib/auth/privyAppId";

export type SecretPresence = "ABSENT" | "PRESENT_REDACTED";

export type PrivyDiagnostic = {
  appId: "MISSING" | "PLACEHOLDER" | "PRESENT_UNVERIFIED";
  appSecret: SecretPresence;
  sessionValidated: false;
  productionAccess: false;
  allowedOrigins: "MISSING";
  callbackUrls: "MISSING";
  actorRefBoundBySession: false;
  cBindCanonChanged: false;
  ctoMustProvide: readonly string[];
};

const CTO_MUST_PROVIDE = [
  "PRIVY_DEVELOPMENT_APP_ID",
  "PRIVY_ALLOWED_ORIGINS_LOCAL_AND_PREPROD",
  "PRIVY_CALLBACK_URLS",
  "CONFIRMATION_THAT_THE_APP_IS_NOT_PRODUCTION",
] as const;

/** Reports configuration state. It never copies an app id or a secret into the result. */
export function diagnosePrivyConfig(env: Record<string, string | undefined>): PrivyDiagnostic {
  const secretPresent = Boolean(env.PRIVY_APP_SECRET?.trim() || env.PRIVY_SECRET?.trim());
  return {
    appId: classifyPrivyAppId(env.NEXT_PUBLIC_PRIVY_APP_ID),
    appSecret: secretPresent ? "PRESENT_REDACTED" : "ABSENT",
    sessionValidated: privySessionValidated(),
    productionAccess: false,
    allowedOrigins: "MISSING",
    callbackUrls: "MISSING",
    actorRefBoundBySession: false,
    cBindCanonChanged: false,
    ctoMustProvide: CTO_MUST_PROVIDE,
  };
}
