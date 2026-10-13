/**
 * Recovery requests are local state machines.
 * R0 has no proof-of-control API in the current wallet attach path.
 * R1 may advance to TIMELOCKED. Wallet replacement stays off until wait
 * and notification parameters are approved.
 * R2 execution is blocked: CDR-008 full text is not in this repository,
 * and a mediated binding change is not authorized.
 * R3 and R4 are design records only.
 * This module does not call C-BIND and does not reassign ActorRef.
 */

export type RecoveryLevel = "R0" | "R1" | "R2" | "R3" | "R4";

export type RecoveryState =
  | "REQUESTED"
  | "VERIFIED"
  | "TIMELOCKED"
  | "EXECUTED"
  | "REJECTED"
  | "CANCELLED"
  | "DISPUTED";

export type RecoveryRequest = {
  id: string;
  actorRef: string;
  level: RecoveryLevel;
  state: RecoveryState;
  execution: "BLOCKED";
  blockReason: string | null;
};

const R2_BLOCK = "R2_BLOCKED_PENDING_CDR008_REVIEW";

export function requestRecovery(input: {
  id: string;
  actorRef: string;
  level: RecoveryLevel;
}): RecoveryRequest {
  if (!input.actorRef.startsWith("moc:actor:")) throw new Error("INVALID_ACTOR");
  return {
    id: input.id,
    actorRef: input.actorRef,
    level: input.level,
    state: "REQUESTED",
    execution: "BLOCKED",
    blockReason: blockFor(input.level),
  };
}

export function verifyRecovery(
  request: RecoveryRequest,
  input: { sessionActorRef: string; proofOfControl?: boolean }
): RecoveryRequest {
  assertOpen(request);
  if (request.level === "R2") throw new Error(R2_BLOCK);
  if (request.level === "R3" || request.level === "R4") throw new Error("DESIGN_ONLY");
  if (request.level === "R0") {
    void input.proofOfControl;
    throw new Error("R0_BLOCKED_NO_PROOF_OF_CONTROL");
  }
  if (input.sessionActorRef !== request.actorRef) throw new Error("FORBIDDEN");
  return { ...request, state: "VERIFIED", blockReason: "RECOVERY_PARAMETERS_UNAPPROVED" };
}

export function timelockRecovery(request: RecoveryRequest): RecoveryRequest {
  if (request.level !== "R1" || request.state !== "VERIFIED") {
    throw new Error("INVALID_RECOVERY_TRANSITION");
  }
  return { ...request, state: "TIMELOCKED", blockReason: "RECOVERY_PARAMETERS_UNAPPROVED" };
}

export function cancelRecovery(request: RecoveryRequest): RecoveryRequest {
  if (request.state === "EXECUTED" || request.state === "REJECTED") {
    throw new Error("INVALID_RECOVERY_TRANSITION");
  }
  return { ...request, state: "CANCELLED" };
}

export function disputeRecovery(request: RecoveryRequest): RecoveryRequest {
  if (request.state === "EXECUTED" || request.state === "CANCELLED" || request.state === "REJECTED") {
    throw new Error("INVALID_RECOVERY_TRANSITION");
  }
  return { ...request, state: "DISPUTED" };
}

export function rejectRecovery(request: RecoveryRequest): RecoveryRequest {
  if (request.state === "EXECUTED" || request.state === "CANCELLED") {
    throw new Error("INVALID_RECOVERY_TRANSITION");
  }
  return { ...request, state: "REJECTED" };
}

/** Never reaches EXECUTED. Sensitive replacement and mediated bind stay off. */
export function executeRecovery(request: RecoveryRequest): never {
  if (request.level === "R2") throw new Error(R2_BLOCK);
  if (request.level === "R0") throw new Error("R0_BLOCKED_NO_PROOF_OF_CONTROL");
  if (request.level === "R3" || request.level === "R4") throw new Error("DESIGN_ONLY");
  if (request.state !== "TIMELOCKED") throw new Error("INVALID_RECOVERY_TRANSITION");
  throw new Error("RECOVERY_PARAMETERS_UNAPPROVED");
}

function blockFor(level: RecoveryLevel): string | null {
  if (level === "R0") return "R0_BLOCKED_NO_PROOF_OF_CONTROL";
  if (level === "R1") return "RECOVERY_PARAMETERS_UNAPPROVED";
  if (level === "R2") return R2_BLOCK;
  return "DESIGN_ONLY";
}

function assertOpen(request: RecoveryRequest) {
  if (request.state !== "REQUESTED") throw new Error("INVALID_RECOVERY_TRANSITION");
}
