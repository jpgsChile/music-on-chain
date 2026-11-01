export type OperatorRef = {
  operatorId: string;
  endpointId: string;
};

export const FINALITY_POLICY = "BOTH_OPERATORS_REQUIRED_NO_SINGLE_FALLBACK" as const;

const UNSAFE = /KEY|SECRET|TOKEN|PRIVATE|MNEMONIC|SEED|PASSWORD|https?:\/\//i;

export function parseOperatorRef(
  prefix: "PRIMARY" | "SECONDARY",
  env: Record<string, string | undefined>,
): OperatorRef | null {
  const operatorId = env[`MOC_RPC_${prefix}_OPERATOR`]?.trim() ?? "";
  const endpointId = env[`MOC_RPC_${prefix}_ENDPOINT_ID`]?.trim() ?? "";
  if (!operatorId || !endpointId) return null;
  if (UNSAFE.test(operatorId) || UNSAFE.test(endpointId)) return null;
  return { operatorId, endpointId };
}

export function assessRpcIndependence(
  primary: OperatorRef | null,
  secondary: OperatorRef | null,
): { independent: true; reason: "INDEPENDENT" } | { independent: false; reason: string } {
  if (!primary || !secondary) return { independent: false, reason: "OPERATORS_MISSING" };
  if (primary.operatorId === secondary.operatorId) return { independent: false, reason: "SAME_OPERATOR" };
  if (primary.endpointId === secondary.endpointId) return { independent: false, reason: "SAME_ENDPOINT" };
  return { independent: true, reason: "INDEPENDENT" };
}

/** One operator is never enough to confirm finality. There is no fallback. */
export function refuseSingleOperatorFinality(): {
  status: "FINALITY_CONFLICT";
  reasonCode: "SINGLE_OPERATOR_FORBIDDEN";
  fallback: false;
} {
  return { status: "FINALITY_CONFLICT", reasonCode: "SINGLE_OPERATOR_FORBIDDEN", fallback: false };
}
