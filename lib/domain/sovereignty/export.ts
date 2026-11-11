import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { percentToBps } from "@/lib/domain/economics/shareBps";
import { canonicalJson, sha256Hex } from "./canonical";
import {
  buildParticipationConsentPayload,
  classifyParticipationConsent,
  participationConsentHash,
} from "./consent";
import { publicKeyHex, type SovereigntyKeyProvider } from "./keys";
import { assertSafeRelativePath, SOVEREIGNTY_EXPORT_FORMAT } from "./verify";

export type SovereigntyPackage = {
  actorRef: string;
  files: Record<string, string>;
};

const AMOUNT_KEYS = [
  "units",
  "grossUnits",
  "protocolFeeUnits",
  "convenienceFeeUnits",
  "netUnits",
  "priceUsdc",
  "committedUnits",
  "authorizedUnits",
] as const;

/**
 * Builds moc-sovereignty-export-v1 for one Actor.
 * Amounts stay out unless includeAmounts is true.
 * Auth subjects, invite tokens, and emails stay out.
 * Chain rows are references only and are marked UNVERIFIED_OFFLINE.
 */
export async function buildSovereigntyExport(
  client: PrismaClient,
  input: {
    actorRef: string;
    requesterActorRef: string;
    keys: SovereigntyKeyProvider;
    includeAmounts?: boolean;
    now?: string;
  }
): Promise<SovereigntyPackage> {
  if (!input.actorRef.startsWith("moc:actor:")) throw new Error("INVALID_ACTOR");
  if (input.requesterActorRef !== input.actorRef) throw new Error("FORBIDDEN");
  const actor = await client.actor.findUnique({
    where: { actorRef: input.actorRef },
    include: {
      artistProfile: { select: { artisticName: true } },
      bindings: { select: { status: true } },
    },
  });
  if (!actor) throw new Error("UNKNOWN_ACTOR");

  const includeAmounts = input.includeAmounts === true;
  const owned = await client.musicRelease.findMany({
    where: { actorRef: input.actorRef },
    select: {
      id: true,
      workId: true,
      title: true,
      releaseType: true,
      status: true,
      version: true,
      participations: {
        select: {
          id: true,
          releaseId: true,
          actorRef: true,
          role: true,
          displayName: true,
          revenueSharePercent: true,
          invite: {
            select: {
              acceptedAt: true,
              consentPayloadHash: true,
              consentVersion: true,
              consentPurpose: true,
            },
          },
        },
      },
    },
    orderBy: { id: "asc" },
  });
  const collaborated = await client.participation.findMany({
    where: { actorRef: input.actorRef, release: { actorRef: { not: input.actorRef } } },
    select: {
      id: true,
      releaseId: true,
      actorRef: true,
      role: true,
      displayName: true,
      revenueSharePercent: true,
      release: {
        select: { id: true, workId: true, title: true, releaseType: true, status: true, version: true },
      },
      invite: {
        select: {
          acceptedAt: true,
          consentPayloadHash: true,
          consentVersion: true,
          consentPurpose: true,
        },
      },
    },
    orderBy: { id: "asc" },
  });

  const catalog = [
    ...owned.map((release) => publicRelease(release)),
    ...collaborated.map((row) => publicRelease(row.release)),
  ].sort((a, b) => a.id.localeCompare(b.id));

  const participationRows = [
    ...owned.flatMap((release) =>
      release.participations.map((p) => ({ ...p, releaseVersion: release.version }))
    ),
    ...collaborated.map((row) => ({ ...row, releaseVersion: row.release.version })),
  ].sort((a, b) => a.id.localeCompare(b.id));

  const participations = participationRows.map((row) => ({
    participationId: row.id,
    releaseId: row.releaseId,
    actorRef: row.actorRef,
    role: row.role,
    displayName: row.displayName,
    bps: shareBpsOrNull(row.revenueSharePercent),
  }));

  const consents = participationRows.map((row) => {
    const currentHash = row.actorRef
      ? currentConsentHash({
          id: row.id,
          actorRef: row.actorRef,
          role: row.role,
          revenueSharePercent: row.revenueSharePercent,
          releaseId: row.releaseId,
          releaseVersion: row.releaseVersion,
        })
      : null;
    return {
      participationId: row.id,
      actorRef: row.actorRef,
      status: classifyParticipationConsent({
        actorRef: row.actorRef,
        acceptedAt: row.invite?.acceptedAt ?? null,
        storedHash: row.invite?.consentPayloadHash ?? null,
        currentHash,
      }),
      payloadHash: row.invite?.consentPayloadHash ?? null,
      version: row.invite?.consentVersion ?? null,
      purpose: row.invite?.consentPurpose ?? null,
      legalTitle: false as const,
      rightsAgreement: false as const,
    };
  });

  const entitlementRows = await client.economicEntitlement.findMany({
    where: { actorRef: input.actorRef },
    orderBy: { id: "asc" },
  });
  const entitlements = entitlementRows.map((row) => {
    const base = {
      id: row.id,
      revenueId: row.revenueId,
      actorRef: row.actorRef,
      shareBps: row.shareBps,
      sourceKind: row.sourceKind,
      status: row.status,
      asset: row.asset,
    };
    if (!includeAmounts) return base;
    return { ...base, units: row.units, scale: row.scale };
  });

  const evidenceRows = await client.economicChainEvidence.findMany({
    where: { redemption: { fanActorRef: input.actorRef } },
    select: {
      redemptionId: true,
      network: true,
      contractId: true,
      transactionHash: true,
      ledger: true,
      materializationHash: true,
      state: true,
    },
    orderBy: { id: "asc" },
  });
  const chain = evidenceRows.map((row) => ({
    redemptionId: row.redemptionId,
    network: row.network,
    contractId: row.contractId,
    transactionHash: row.transactionHash,
    ledger: row.ledger,
    materializationHash: row.materializationHash,
    state: row.state,
    verification: "UNVERIFIED_OFFLINE" as const,
  }));

  const identity = {
    actorRef: actor.actorRef,
    artisticName: actor.artistProfile?.artisticName ?? null,
    bindingStatuses: actor.bindings.map((binding) => binding.status).sort(),
  };

  const rightsClaims = await client.rightsClaim.findMany({
    where: {
      OR: [{ actorRef: input.actorRef }, { parties: { some: { actorRef: input.actorRef } } }],
    },
    include: { parties: true, consents: true, evidences: true },
    orderBy: { id: "asc" },
  });
  const claimIds = rightsClaims.map((claim) => claim.id);
  const agreements =
    claimIds.length === 0
      ? []
      : await client.rightsAgreement.findMany({
          where: { claims: { some: { claimId: { in: claimIds } } } },
          include: { claims: true },
          orderBy: { id: "asc" },
        });
  const disputes =
    claimIds.length === 0
      ? []
      : await client.rightsDispute.findMany({
          where: { claimId: { in: claimIds } },
          include: { events: { orderBy: { occurredAt: "asc" } } },
          orderBy: { id: "asc" },
        });
  const rightsView = rightsClaims.map((claim) => ({
    id: claim.id,
    actorRef: claim.actorRef,
    objectKind: claim.objectKind,
    objectId: claim.objectId,
    kind: claim.kind,
    statement: claim.statement,
    version: claim.version,
    state: claim.state,
    versionHash: claim.versionHash,
    legalTitle: false as const,
    parties: claim.parties.map((party) => party.actorRef).sort(),
    evidence: claim.evidences.map((row) => ({ id: row.id, contentHash: row.contentHash })),
  }));
  const rightsConsents = rightsClaims.flatMap((claim) =>
    claim.consents.map((row) => ({
      claimId: claim.id,
      actorRef: row.actorRef,
      payloadHash: row.payloadHash,
      version: row.version,
      legalTitle: false as const,
    }))
  );
  const agreementView = agreements.map((agreement) => ({
    id: agreement.id,
    versionHash: agreement.versionHash,
    state: agreement.state,
    legalTitle: false as const,
    claimIds: agreement.claims.map((link) => link.claimId).sort(),
  }));
  const disputeView = disputes.map((dispute) => ({
    id: dispute.id,
    claimId: dispute.claimId,
    openedBy: dispute.openedBy,
    version: dispute.version,
    reason: dispute.reason,
    state: dispute.state,
    settlementEffect: "NONE" as const,
    legalTitle: false as const,
    events: dispute.events.map((event) => ({
      id: event.id,
      fromState: event.fromState,
      toState: event.toState,
      actorRef: event.actorRef,
      occurredAt: event.occurredAt.toISOString(),
    })),
  }));

  const files: Record<string, string> = {
    "identity/actor.json": canonicalJson(identity),
    "catalog/releases.json": canonicalJson(catalog),
    "rights/participations.json": canonicalJson(participations),
    "rights/consents.json": canonicalJson(consents),
    "rights/claims.json": canonicalJson(rightsView),
    "rights/rights-consents.json": canonicalJson(rightsConsents),
    "rights/agreements.json": canonicalJson(agreementView),
    "rights/disputes.json": canonicalJson(disputeView),
    "economics/entitlements.json": canonicalJson(entitlements),
    "evidence/chain.json": canonicalJson(chain),
  };

  const manifest = {
    format: SOVEREIGNTY_EXPORT_FORMAT,
    actorRef: input.actorRef,
    includeAmounts,
    generatedAt: input.now ?? new Date().toISOString(),
    files: Object.keys(files)
      .sort()
      .map((filePath) => ({ path: filePath, sha256: sha256Hex(files[filePath]) })),
    legalTitle: false as const,
    layers: {
      integrity: "sha256",
      authenticity: "external_trust_anchor",
      consent: "economic_participation_only",
      onChain: "UNVERIFIED_OFFLINE",
      legalValidity: false,
    },
  };
  const manifestText = canonicalJson(manifest);
  files["manifest.json"] = manifestText;
  const signature = input.keys.sign(Buffer.from(manifestText, "utf8"));
  files["signatures/manifest.sig"] = canonicalJson({
    alg: "Ed25519",
    keyId: input.keys.keyId,
    publicKey: publicKeyHex(input.keys.publicKey),
    signature: Buffer.from(signature).toString("hex"),
    trust: "INCLUDED_KEY_IS_NOT_A_TRUST_ANCHOR",
  });

  if (!includeAmounts) assertNoAmounts(files);
  return { actorRef: input.actorRef, files };
}

export function writeSovereigntyPackage(dir: string, pkg: SovereigntyPackage) {
  const root = path.resolve(dir);
  for (const [relative, body] of Object.entries(pkg.files)) {
    assertSafeRelativePath(relative);
    const target = path.resolve(root, relative);
    if (target !== root && !target.startsWith(`${root}${path.sep}`)) throw new Error("UNSAFE_PATH");
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, body, "utf8");
  }
}

function shareBpsOrNull(percent: number): string | null {
  try {
    return String(percentToBps(percent));
  } catch {
    return null;
  }
}

function currentConsentHash(row: {
  id: string;
  actorRef: string | null;
  role: string;
  revenueSharePercent: number;
  revenueShareBps?: number | null;
  releaseId: string;
  releaseVersion?: number;
}): string | null {
  if (!row.actorRef) return null;
  try {
    return participationConsentHash(
      buildParticipationConsentPayload({
        participationId: row.id,
        actorRef: row.actorRef,
        role: row.role,
        revenueSharePercent: row.revenueSharePercent,
        revenueShareBps: row.revenueShareBps,
        releaseId: row.releaseId,
        releaseVersion: row.releaseVersion ?? 1,
      })
    );
  } catch {
    return null;
  }
}

function publicRelease(release: {
  id: string;
  workId: string;
  title: string;
  releaseType: string;
  status: string;
}) {
  return {
    id: release.id,
    workId: release.workId,
    title: release.title,
    releaseType: release.releaseType,
    status: release.status,
  };
}

function assertNoAmounts(files: Record<string, string>) {
  const body = Object.values(files).join("\n");
  for (const key of AMOUNT_KEYS) {
    if (body.includes(`"${key}"`)) throw new Error("AMOUNT_LEAK");
  }
}
