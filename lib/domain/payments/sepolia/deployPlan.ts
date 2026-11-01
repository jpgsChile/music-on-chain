import { encodeAbiParameters, getAddress, keccak256 } from "viem";
import { compileAtomicPurchaseArtifacts } from "@/lib/domain/payments/pilot/compile";

const ZERO = "0x0000000000000000000000000000000000000000";

export type DeployRefusal = {
  refused: true;
  broadcast: false;
  reason: "DEPLOY_REFUSED";
};

export type DeployPlan = {
  refused: false;
  broadcast: false;
  network: "local-dry-run";
  contract: "MOCAtomicPurchase";
  bytecodeSha256Ready: false;
  bytecodeKeccak: `0x${string}`;
  constructorArgs: `0x${string}`;
  token: `0x${string}`;
  signer: `0x${string}`;
  gasEstimate: null;
  gasReason: "NOT_ESTIMATED_ON_A_PUBLIC_NETWORK";
  rollback: "STOP_USING_ADDRESS_REDEPLOY_IF_SIGNER_COMPROMISED";
};

/** Plans constructor arguments and a bytecode fingerprint. Never broadcasts. */
export function planAtomicPurchaseDeployment(input: {
  network: string;
  token: string;
  signer: string;
}): DeployPlan | DeployRefusal {
  if (input.network !== "local-dry-run") {
    return { refused: true, broadcast: false, reason: "DEPLOY_REFUSED" };
  }
  const token = getAddress(input.token);
  const signer = getAddress(input.signer);
  if (token === ZERO || signer === ZERO || token === signer) {
    return { refused: true, broadcast: false, reason: "DEPLOY_REFUSED" };
  }
  const compiled = compileAtomicPurchaseArtifacts();
  return {
    refused: false,
    broadcast: false,
    network: "local-dry-run",
    contract: "MOCAtomicPurchase",
    bytecodeSha256Ready: false,
    bytecodeKeccak: keccak256(compiled.purchase.bytecode),
    constructorArgs: encodeAbiParameters(
      [
        { type: "address" },
        { type: "address" },
      ],
      [token, signer],
    ),
    token,
    signer,
    gasEstimate: null,
    gasReason: "NOT_ESTIMATED_ON_A_PUBLIC_NETWORK",
    rollback: "STOP_USING_ADDRESS_REDEPLOY_IF_SIGNER_COMPROMISED",
  };
}
