export type PrivyAppIdClass = "MISSING" | "PLACEHOLDER" | "PRESENT_UNVERIFIED";

/** Classifies a Privy App ID without treating a present value as a completed login. */
export function classifyPrivyAppId(value: string | undefined): PrivyAppIdClass {
  if (!value || !value.trim()) return "MISSING";
  const trimmed = value.trim();
  if (trimmed === "your_privy_app_id" || trimmed.includes(" ") || trimmed.length < 20) {
    return "PLACEHOLDER";
  }
  if (trimmed.includes("x".repeat(8))) return "PLACEHOLDER";
  return "PRESENT_UNVERIFIED";
}

export function privySessionValidated(): false {
  return false;
}
