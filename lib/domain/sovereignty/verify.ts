import { lstatSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { createPublicKey, verify } from "node:crypto";
import { canonicalJson, sha256Hex } from "./canonical";
import { ed25519SpkiPrefix, publicKeyFromHex } from "./keys";
import { evaluateKeyTrust, type KeyCommitment } from "./trust";

export const SOVEREIGNTY_EXPORT_FORMAT = "moc-sovereignty-export-v1";

export type VerificationLayer = "PASS" | "FAIL" | "UNTRUSTED_KEY" | "REPORTED" | "UNVERIFIED_OFFLINE";

export type VerificationReport = {
  ok: boolean;
  format: string | null;
  integrity: "PASS" | "FAIL";
  authenticity: "PASS" | "FAIL" | "UNTRUSTED_KEY";
  consent: "REPORTED" | "ABSENT";
  consents: {
    participationId: string;
    status: string;
    legalTitle: false;
    rightsAgreement: false;
  }[];
  onChain: "UNVERIFIED_OFFLINE";
  evidence: "ABSENT" | "PRESENT_UNVERIFIED" | "INVALID";
  signature: "VALID_SIGNATURE" | "INVALID_SIGNATURE";
  trust: "TRUSTED_SIGNER" | "REVOKED_KEY" | "UNKNOWN_TRUST" | "INVALID_SIGNATURE";
  historicalTrust: "TRUSTED_SIGNER" | "REVOKED_KEY" | "UNKNOWN_TRUST" | "INVALID_SIGNATURE";
  legalTitle: false;
  errors: string[];
};

export type TrustPolicy = {
  revokedPublicKeys?: string[];
  revokedKeyIds?: string[];
  commitments?: KeyCommitment[];
  verifiedAt?: string;
};

const SAFE_RELATIVE = /^(?:[a-z0-9][a-z0-9_-]*\/)*[a-z0-9][a-z0-9_.-]*$/;

/** Rejects absolute paths, parent segments, and any path that can leave the package root. */
export function assertSafeRelativePath(relative: string): void {
  if (
    relative.includes("\\") ||
    relative.includes("\0") ||
    path.isAbsolute(relative) ||
    relative.split("/").some((part) => part === "" || part === "." || part === "..") ||
    !SAFE_RELATIVE.test(relative)
  ) {
    throw new Error("UNSAFE_PATH");
  }
}

type ManifestFile = { path: string; sha256: string };

type Manifest = {
  format: string;
  actorRef: string;
  includeAmounts: boolean;
  files: ManifestFile[];
  legalTitle: false;
};

/**
 * Offline verifier. It does not call MOC APIs.
 * A public key embedded in the package is not accepted as the trust anchor.
 * On-chain references stay UNVERIFIED_OFFLINE because this function has no network.
 */
export function verifySovereigntyPackage(
  files: Record<string, string>,
  trustedPublicKeyHex?: string,
  policy?: TrustPolicy
): VerificationReport {
  const errors: string[] = [];
  const report: VerificationReport = {
    ok: false,
    format: null,
    integrity: "FAIL",
    authenticity: "UNTRUSTED_KEY",
    consent: "ABSENT",
    consents: [],
    onChain: "UNVERIFIED_OFFLINE",
    evidence: "ABSENT",
    signature: "INVALID_SIGNATURE",
    trust: "UNKNOWN_TRUST",
    historicalTrust: "UNKNOWN_TRUST",
    legalTitle: false,
    errors,
  };

  const manifestText = files["manifest.json"];
  if (!manifestText) {
    errors.push("MISSING_FILE:manifest.json");
    return report;
  }

  let manifest: Manifest;
  try {
    manifest = JSON.parse(manifestText) as Manifest;
  } catch {
    errors.push("MANIFEST_NOT_JSON");
    return report;
  }
  report.format = typeof manifest.format === "string" ? manifest.format : null;
  if (manifest.format !== SOVEREIGNTY_EXPORT_FORMAT) {
    errors.push("UNSUPPORTED_FORMAT");
  }
  if (manifest.legalTitle !== false) {
    errors.push("LEGAL_TITLE_CLAIM");
  }
  if (!Array.isArray(manifest.files)) {
    errors.push("MANIFEST_FILES_MISSING");
    return report;
  }

  let integrityOk = errors.length === 0;
  const listed = new Set<string>();
  for (const entry of manifest.files) {
    try {
      assertSafeRelativePath(entry.path);
    } catch {
      integrityOk = false;
      errors.push(`UNSAFE_PATH:${entry.path}`);
      continue;
    }
    listed.add(entry.path);
    const body = files[entry.path];
    if (body === undefined) {
      integrityOk = false;
      errors.push(`MISSING_FILE:${entry.path}`);
      continue;
    }
    if (sha256Hex(body) !== entry.sha256) {
      integrityOk = false;
      errors.push(`HASH_MISMATCH:${entry.path}`);
    }
  }
  for (const filePath of Object.keys(files)) {
    if (filePath === "manifest.json" || filePath === "signatures/manifest.sig") continue;
    try {
      assertSafeRelativePath(filePath);
    } catch {
      integrityOk = false;
      errors.push(`UNSAFE_PATH:${filePath}`);
      continue;
    }
    if (!listed.has(filePath)) {
      integrityOk = false;
      errors.push(`UNEXPECTED_FILE:${filePath}`);
    }
  }
  report.integrity = integrityOk ? "PASS" : "FAIL";

  const signatureText = files["signatures/manifest.sig"];
  const generatedAt = (manifest as unknown as { generatedAt?: unknown }).generatedAt;
  const signedAt = typeof generatedAt === "string" ? generatedAt : null;
  const verifiedAt = policy?.verifiedAt ?? new Date().toISOString();
  if (!signatureText) {
    report.authenticity = "FAIL";
    errors.push("MISSING_FILE:signatures/manifest.sig");
  } else {
    try {
      const signature = JSON.parse(signatureText) as {
        signature?: string;
        publicKey?: string;
        keyId?: string;
      };
      const signerHex = signature.publicKey ?? "";
      let cryptographic = false;
      if (signerHex && signature.signature) {
        cryptographic = verifyEd25519(
          Buffer.from(manifestText, "utf8"),
          signature.signature,
          publicKeyFromHex(signerHex)
        );
      }
      report.signature = cryptographic ? "VALID_SIGNATURE" : "INVALID_SIGNATURE";
      if (!trustedPublicKeyHex) {
        report.authenticity = "UNTRUSTED_KEY";
        report.trust = cryptographic ? "UNKNOWN_TRUST" : "INVALID_SIGNATURE";
        report.historicalTrust = report.trust;
        errors.push("TRUST_ANCHOR_REQUIRED");
      } else if (!signerHex || signerHex !== trustedPublicKeyHex) {
        report.authenticity = "FAIL";
        report.trust = cryptographic ? "UNKNOWN_TRUST" : "INVALID_SIGNATURE";
        report.historicalTrust = report.trust;
        errors.push("KEY_LABEL_MISMATCH");
      } else if (!cryptographic) {
        report.authenticity = "FAIL";
        report.trust = "INVALID_SIGNATURE";
        report.historicalTrust = "INVALID_SIGNATURE";
        errors.push("INVALID_SIGNATURE");
      } else {
        const verdict = evaluateKeyTrust({
          cryptographic: "VALID_SIGNATURE",
          publicKeyHex: signerHex,
          keyId: signature.keyId,
          signedAt,
          verifiedAt,
          commitments: commitmentsFor(trustedPublicKeyHex, signature.keyId ?? "anchor", verifiedAt, policy),
        });
        report.authenticity = "PASS";
        report.trust = verdict.current;
        report.historicalTrust = verdict.historical;
        if (verdict.current === "REVOKED_KEY") errors.push("KEY_REVOKED");
        if (verdict.current === "UNKNOWN_TRUST") errors.push("UNKNOWN_TRUST");
      }
    } catch {
      report.authenticity = "FAIL";
      report.signature = "INVALID_SIGNATURE";
      report.trust = "INVALID_SIGNATURE";
      report.historicalTrust = "INVALID_SIGNATURE";
      errors.push("INVALID_SIGNATURE");
    }
  }

  const consentText = files["rights/consents.json"];
  if (consentText) {
    try {
      const rows = JSON.parse(consentText) as {
        participationId?: string;
        status?: string;
        payloadHash?: string | null;
        legalTitle?: boolean;
        rightsAgreement?: boolean;
      }[];
      report.consent = "REPORTED";
      report.consents = rows.map((row) => ({
        participationId: row.participationId ?? "",
        status: row.status ?? "ABSENT",
        legalTitle: false,
        rightsAgreement: false,
      }));
      if (rows.some((row) => row.legalTitle === true || row.rightsAgreement === true)) {
        errors.push("CONSENT_OVERCLAIM");
        report.integrity = "FAIL";
      }
      if (rows.some((row) => row.status === "VERIFIED" && !row.payloadHash)) {
        errors.push("EVIDENCE_ABSENT");
        report.integrity = "FAIL";
      }
    } catch {
      errors.push("CONSENTS_NOT_JSON");
      report.integrity = "FAIL";
    }
  }

  const evidenceText = files["evidence/chain.json"];
  if (!evidenceText) {
    report.evidence = "ABSENT";
    if (!errors.some((error) => error.startsWith("MISSING_FILE:evidence/chain.json"))) {
      errors.push("MISSING_EVIDENCE:evidence/chain.json");
      report.integrity = "FAIL";
    }
  } else {
    try {
      const rows = JSON.parse(evidenceText) as { verification?: string }[];
      if (!Array.isArray(rows)) throw new Error("CHAIN_NOT_JSON");
      if (rows.length === 0) report.evidence = "ABSENT";
      else if (rows.every((row) => row.verification === "UNVERIFIED_OFFLINE")) {
        report.evidence = "PRESENT_UNVERIFIED";
      } else {
        report.evidence = "INVALID";
        errors.push("CHAIN_VERIFICATION_OVERCLAIM");
        report.integrity = "FAIL";
      }
    } catch {
      report.evidence = "INVALID";
      errors.push("CHAIN_NOT_JSON");
      report.integrity = "FAIL";
    }
  }

  report.ok =
    report.integrity === "PASS" &&
    report.authenticity === "PASS" &&
    report.trust === "TRUSTED_SIGNER" &&
    report.signature === "VALID_SIGNATURE" &&
    report.format === SOVEREIGNTY_EXPORT_FORMAT &&
    errors.length === 0;
  return report;
}

function commitmentsFor(
  trustedPublicKeyHex: string,
  keyId: string,
  verifiedAt: string,
  policy?: TrustPolicy
): KeyCommitment[] {
  if (policy?.commitments?.length) return policy.commitments;
  const revoked =
    (policy?.revokedPublicKeys ?? []).includes(trustedPublicKeyHex) ||
    (policy?.revokedKeyIds ?? []).includes(keyId);
  return [
    {
      keyId,
      publicKeyHex: trustedPublicKeyHex,
      validFrom: "1970-01-01T00:00:00.000Z",
      revokedAt: revoked ? verifiedAt : null,
    },
  ];
}

export function verifyExportDirectory(
  dir: string,
  trustedPublicKeyHex?: string,
  policy?: TrustPolicy
): VerificationReport {
  try {
    const files: Record<string, string> = {};
    const root = path.resolve(dir);
    for (const relative of walk(root)) {
      assertSafeRelativePath(relative);
      const absolute = path.resolve(root, relative);
      if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) {
        throw new Error("UNSAFE_PATH");
      }
      files[relative] = readFileSync(absolute, "utf8");
    }
    return verifySovereigntyPackage(files, trustedPublicKeyHex, policy);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNSAFE_PATH";
    return {
      ok: false,
      format: null,
      integrity: "FAIL",
      authenticity: "UNTRUSTED_KEY",
      consent: "ABSENT",
      consents: [],
      onChain: "UNVERIFIED_OFFLINE",
      evidence: "INVALID",
      signature: "INVALID_SIGNATURE",
      trust: "UNKNOWN_TRUST",
      historicalTrust: "UNKNOWN_TRUST",
      legalTitle: false,
      errors: [message === "UNSAFE_PATH" ? "UNSAFE_PATH" : message],
    };
  }
}

function walk(dir: string, prefix = ""): string[] {
  const names = readdirSync(dir).sort();
  const out: string[] = [];
  for (const name of names) {
    if (name === "." || name === "..") continue;
    const absolute = path.join(dir, name);
    const relative = prefix ? `${prefix}/${name}` : name;
    const info = lstatSync(absolute);
    if (info.isSymbolicLink()) throw new Error("UNSAFE_PATH");
    if (info.isDirectory()) out.push(...walk(absolute, relative));
    else out.push(relative);
  }
  return out;
}

function verifyEd25519(message: Buffer, signatureHex: string, rawPublic: Uint8Array): boolean {
  const signature = Buffer.from(signatureHex, "hex");
  if (signature.length !== 64) return false;
  const der = Buffer.concat([ed25519SpkiPrefix(), Buffer.from(rawPublic)]);
  const key = createPublicKey({ key: der, format: "der", type: "spki" });
  return verify(null, message, key, signature);
}

export function canonicalManifestBytes(manifest: unknown): string {
  return canonicalJson(manifest);
}
