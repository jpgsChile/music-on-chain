import { diagnosePrivyConfig } from "./privyDiagnostic";
import { classifyConfiguredRoles, type RoleMaterial } from "./roleMaterial";
import { classifyDatabaseTarget, readMigrationReadiness } from "./migrationReadiness";
import { TESTNET_FINANCIAL_POLICY } from "./financialPolicy";

export type ResourceState = "READY" | "MISSING" | "UNVERIFIED" | "BLOCKED";

export type ActivationManifest = {
  marker: "MOC_PILOT_002B_PRE";
  liveSubmissionPermitted: false;
  resources: Record<string, ResourceState>;
  roles: RoleMaterial[];
  financialPolicyId: typeof TESTNET_FINANCIAL_POLICY.policyId;
  productiveAccountingEnabled: false;
};

function roleState(row: RoleMaterial | undefined): ResourceState {
  if (!row || row.status === "MISSING") return "MISSING";
  if (row.status === "ADDRESS_PRESENT_UNVERIFIED") return "UNVERIFIED";
  return "BLOCKED";
}

/** Public statuses only. Environment values are not copied. */
export function buildActivationManifest(env: Record<string, string | undefined> = {}): ActivationManifest {
  const privy = diagnosePrivyConfig(env);
  const roles = classifyConfiguredRoles(env);
  const database = classifyDatabaseTarget(env.DATABASE_URL);
  const migrations = readMigrationReadiness();
  const byRole = Object.fromEntries(roles.map((row) => [row.role, row])) as Record<string, RoleMaterial>;
  const resources: Record<string, ResourceState> = {
    privyAppId: privy.appId === "MISSING" ? "MISSING" : "UNVERIFIED",
    privyAllowedOrigins: privy.allowedOrigins === "MISSING" ? "MISSING" : "UNVERIFIED",
    privyCallbackUrls: "MISSING",
    baseSepoliaChain: "UNVERIFIED",
    usdcProxy: "UNVERIFIED",
    usdcImplementation: "UNVERIFIED",
    rpcPrimary: env.MOC_RPC_PRIMARY_OPERATOR && env.MOC_RPC_PRIMARY_ENDPOINT_ID ? "UNVERIFIED" : "MISSING",
    rpcSecondary: env.MOC_RPC_SECONDARY_OPERATOR && env.MOC_RPC_SECONDARY_ENDPOINT_ID ? "UNVERIFIED" : "MISSING",
    purchaseContract: "MISSING",
    deployer: roleState(byRole.DEPLOYER),
    orderSigner: roleState(byRole.ORDER_SIGNER),
    treasury: roleState(byRole.MOC_TREASURY),
    artistWallet: roleState(byRole.ARTIST_WALLET),
    fanWallet: roleState(byRole.FAN_WALLET),
    preprodDatabase: database === "MISSING" ? "MISSING" : database === "EPHEMERAL_LOCAL" ? "UNVERIFIED" : "BLOCKED",
    migrationArtifact: migrations.pilotCheckoutPresent && migrations.downSqlPresent ? "READY" : "MISSING",
    sharedDatabaseMigration: "BLOCKED",
    audioContentSecret: env.MOC_CONTENT_URL_SECRET?.trim() ? "UNVERIFIED" : "MISSING",
    consent: "MISSING",
    checkout: "BLOCKED",
    productiveAccounting: "BLOCKED",
  };
  return {
    marker: "MOC_PILOT_002B_PRE",
    liveSubmissionPermitted: false,
    resources,
    roles,
    financialPolicyId: TESTNET_FINANCIAL_POLICY.policyId,
    productiveAccountingEnabled: false,
  };
}
