import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { canonicalEvidenceHash, payloadHash } from "./canonical";
import { defaultAccountingFor } from "./stateMachine";
import type {
  PersistObservationInput,
  PersistObservationResult,
  PersistedEvidenceStatus,
  PersistedFinalityStatus,
  UpdateFinalityInput,
} from "./types";

type Tx = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends" | "$use"
>;

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const record = error as { code?: string; message?: string; cause?: { code?: string } };
  if (record.code === "P2002") return true;
  if (record.cause?.code === "23505") return true;
  const message = `${record.message ?? ""} ${String(error)}`;
  return (
    message.includes("Unique constraint") ||
    message.includes("unique constraint") ||
    message.includes("23505")
  );
}

/**
 * Persistent atomic-purchase evidence repository.
 * Uniqueness is enforced by PostgreSQL. Does not write EconomicRevenue.
 */
export function createAtomicPurchaseEvidenceRepository(prisma: PrismaClient) {
  return {
    async recordObservation(input: PersistObservationInput): Promise<PersistObservationResult> {
      const hash = canonicalEvidenceHash(input);
      const attemptPayload = payloadHash(input);

      return prisma.$transaction(async (tx) => {
        const existing = await tx.atomicPurchaseEvidence.findUnique({
          where: {
            chainId_transactionHash_logIndex: {
              chainId: input.chainId,
              transactionHash: input.transactionHash.toLowerCase(),
              logIndex: input.logIndex,
            },
          },
        });

        if (existing) {
          if (existing.canonicalEvidenceHash === hash) {
            const attempt = await appendAttempt(tx, {
              evidenceId: existing.id,
              input,
              payloadHash: attemptPayload,
              resultStatus: existing.evidenceStatus as PersistedEvidenceStatus,
              reasonCode: "IDEMPOTENT_REPLAY",
            });
            return {
              outcome: "IDEMPOTENT_REPLAY",
              evidenceId: existing.id,
              evidenceStatus: existing.evidenceStatus as PersistedEvidenceStatus,
              finalityStatus: existing.finalityStatus as PersistedFinalityStatus,
              attemptId: attempt.id,
            };
          }

          const conflicted = await tx.atomicPurchaseEvidence.update({
            where: { id: existing.id },
            data: {
              evidenceStatus: "CONFLICTED",
              failureReason: "PAYLOAD_MISMATCH",
            },
          });
          const attempt = await appendAttempt(tx, {
            evidenceId: conflicted.id,
            input,
            payloadHash: attemptPayload,
            resultStatus: "CONFLICTED",
            reasonCode: "PAYLOAD_MISMATCH",
            detail: {
              priorHash: existing.canonicalEvidenceHash,
              nextHash: hash,
            },
          });
          return {
            outcome: "CONFLICT",
            evidenceId: conflicted.id,
            evidenceStatus: "CONFLICTED",
            finalityStatus: conflicted.finalityStatus as PersistedFinalityStatus,
            attemptId: attempt.id,
            reasonCode: "PAYLOAD_MISMATCH",
          };
        }

        const id = randomUUID();
        const executionValidatedAt =
          input.evidenceStatus === "EXECUTION_VALID" ? new Date() : null;
        const accountingRecognitionStatus = defaultAccountingFor(input.evidenceStatus);

        let created;
        await tx.$executeRawUnsafe("SAVEPOINT ape_insert");
        try {
          created = await tx.atomicPurchaseEvidence.create({
            data: {
              id,
              purchaseOrderRef: input.purchaseOrderRef,
              chainId: input.chainId,
              contractAddress: input.contractAddress.toLowerCase(),
              transactionHash: input.transactionHash.toLowerCase(),
              logIndex: input.logIndex,
              blockNumber: input.blockNumber.toString(),
              blockHash: input.blockHash.toLowerCase(),
              evidenceStatus: input.evidenceStatus,
              finalityStatus: input.finalityStatus,
              verificationVersion: input.verificationVersion,
              snapshotHash: input.snapshotHash.toLowerCase(),
              orderId: input.orderId.toLowerCase(),
              canonicalEvidenceHash: hash,
              payer: input.payer.toLowerCase(),
              token: input.token.toLowerCase(),
              grossAmount: input.grossAmount.toString(),
              recipientsHash: input.recipientsHash.toLowerCase(),
              policyVersion: input.policyVersion,
              policyIdHash: input.policyIdHash.toLowerCase(),
              normalizedJson: input.normalized ? JSON.stringify(input.normalized) : null,
              failureReason: input.failureReason ?? null,
              executionValidatedAt,
              accountingRecognitionStatus,
            },
          });
          await tx.$executeRawUnsafe("RELEASE SAVEPOINT ape_insert");
        } catch (error) {
          await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT ape_insert");
          if (!isUniqueViolation(error)) throw error;
          // Concurrent insert won the race — re-read and treat as replay or conflict.
          const raced = await tx.atomicPurchaseEvidence.findUnique({
            where: {
              chainId_transactionHash_logIndex: {
                chainId: input.chainId,
                transactionHash: input.transactionHash.toLowerCase(),
                logIndex: input.logIndex,
              },
            },
          });
          if (!raced) throw error;
          if (raced.canonicalEvidenceHash === hash) {
            const attempt = await appendAttempt(tx, {
              evidenceId: raced.id,
              input,
              payloadHash: attemptPayload,
              resultStatus: raced.evidenceStatus as PersistedEvidenceStatus,
              reasonCode: "CONCURRENT_IDEMPOTENT",
            });
            return {
              outcome: "IDEMPOTENT_REPLAY",
              evidenceId: raced.id,
              evidenceStatus: raced.evidenceStatus as PersistedEvidenceStatus,
              finalityStatus: raced.finalityStatus as PersistedFinalityStatus,
              attemptId: attempt.id,
            };
          }
          await tx.atomicPurchaseEvidence.update({
            where: { id: raced.id },
            data: { evidenceStatus: "CONFLICTED", failureReason: "CONCURRENT_PAYLOAD_MISMATCH" },
          });
          const attempt = await appendAttempt(tx, {
            evidenceId: raced.id,
            input,
            payloadHash: attemptPayload,
            resultStatus: "CONFLICTED",
            reasonCode: "CONCURRENT_PAYLOAD_MISMATCH",
          });
          return {
            outcome: "CONFLICT",
            evidenceId: raced.id,
            evidenceStatus: "CONFLICTED",
            finalityStatus: raced.finalityStatus as PersistedFinalityStatus,
            attemptId: attempt.id,
            reasonCode: "CONCURRENT_PAYLOAD_MISMATCH",
          };
        }

        if (input.claimOrder && input.evidenceStatus === "EXECUTION_VALID") {
          const priorByOrder = await tx.atomicPurchaseOrderBinding.findUnique({
            where: { purchaseOrderRef: input.purchaseOrderRef },
          });
          const priorByOnchain = await tx.atomicPurchaseOrderBinding.findUnique({
            where: { orderId: input.orderId.toLowerCase() },
          });
          if (priorByOrder || priorByOnchain) {
            await tx.atomicPurchaseEvidence.update({
              where: { id: created.id },
              data: {
                evidenceStatus: "CONFLICTED",
                failureReason: "ORDER_ALREADY_CLAIMED",
              },
            });
            const attempt = await appendAttempt(tx, {
              evidenceId: created.id,
              input,
              payloadHash: attemptPayload,
              resultStatus: "CONFLICTED",
              reasonCode: "ORDER_ALREADY_CLAIMED",
            });
            return {
              outcome: "ORDER_CLAIMED",
              evidenceId: created.id,
              evidenceStatus: "CONFLICTED",
              finalityStatus: created.finalityStatus as PersistedFinalityStatus,
              attemptId: attempt.id,
              reasonCode: "ORDER_ALREADY_CLAIMED",
            };
          }
          await tx.atomicPurchaseOrderBinding.create({
            data: {
              purchaseOrderRef: input.purchaseOrderRef,
              evidenceId: created.id,
              orderId: input.orderId.toLowerCase(),
              chainId: input.chainId,
              transactionHash: input.transactionHash.toLowerCase(),
              logIndex: input.logIndex,
            },
          });
        }

        const attempt = await appendAttempt(tx, {
          evidenceId: created.id,
          input,
          payloadHash: attemptPayload,
          resultStatus: created.evidenceStatus as PersistedEvidenceStatus,
          reasonCode: "CREATED",
        });

        return {
          outcome: "CREATED",
          evidenceId: created.id,
          evidenceStatus: created.evidenceStatus as PersistedEvidenceStatus,
          finalityStatus: created.finalityStatus as PersistedFinalityStatus,
          attemptId: attempt.id,
        };
      });
    },

    async updateFinality(input: UpdateFinalityInput) {
      return prisma.$transaction(async (tx) => {
        const existing = await tx.atomicPurchaseEvidence.findUnique({
          where: { id: input.evidenceId },
        });
        if (!existing) {
          return { ok: false as const, reasonCode: "EVIDENCE_NOT_FOUND" };
        }

        if (
          existing.finalityStatus === "FINALITY_CONFIRMED" &&
          input.finalityStatus === "FINALITY_CONFLICT"
        ) {
          const updated = await tx.atomicPurchaseEvidence.update({
            where: { id: existing.id },
            data: {
              evidenceStatus: "REORG_DETECTED",
              finalityStatus: "FINALITY_CONFLICT",
              failureReason: input.reasonCode,
              blockHash: input.blockHash.toLowerCase(),
            },
          });
          await tx.atomicPurchaseEvidenceAttempt.create({
            data: {
              id: randomUUID(),
              evidenceId: updated.id,
              purchaseOrderRef: updated.purchaseOrderRef,
              chainId: updated.chainId,
              transactionHash: updated.transactionHash,
              logIndex: updated.logIndex,
              blockHash: input.blockHash.toLowerCase(),
              payloadHash: existing.canonicalEvidenceHash,
              resultStatus: "REORG_DETECTED",
              reasonCode: input.reasonCode,
              verificationVersion: input.verificationVersion,
            },
          });
          return { ok: true as const, evidenceStatus: "REORG_DETECTED" as const };
        }

        if (
          existing.blockHash.toLowerCase() !== input.blockHash.toLowerCase() &&
          input.finalityStatus !== "FINALITY_CONFLICT"
        ) {
          const updated = await tx.atomicPurchaseEvidence.update({
            where: { id: existing.id },
            data: {
              evidenceStatus: "REORG_DETECTED",
              finalityStatus: "FINALITY_CONFLICT",
              failureReason: "BLOCKHASH_CHANGED",
              blockHash: input.blockHash.toLowerCase(),
            },
          });
          await tx.atomicPurchaseEvidenceAttempt.create({
            data: {
              id: randomUUID(),
              evidenceId: updated.id,
              purchaseOrderRef: updated.purchaseOrderRef,
              chainId: updated.chainId,
              transactionHash: updated.transactionHash,
              logIndex: updated.logIndex,
              blockHash: input.blockHash.toLowerCase(),
              payloadHash: existing.canonicalEvidenceHash,
              resultStatus: "REORG_DETECTED",
              reasonCode: "BLOCKHASH_CHANGED",
              verificationVersion: input.verificationVersion,
            },
          });
          return { ok: true as const, evidenceStatus: "REORG_DETECTED" as const };
        }

        await tx.atomicPurchaseEvidence.update({
          where: { id: existing.id },
          data: {
            finalityStatus: input.finalityStatus,
            failureReason:
              input.finalityStatus === "FINALITY_CONFLICT" ? input.reasonCode : existing.failureReason,
          },
        });
        await tx.atomicPurchaseEvidenceAttempt.create({
          data: {
            id: randomUUID(),
            evidenceId: existing.id,
            purchaseOrderRef: existing.purchaseOrderRef,
            chainId: existing.chainId,
            transactionHash: existing.transactionHash,
            logIndex: existing.logIndex,
            blockHash: input.blockHash.toLowerCase(),
            payloadHash: existing.canonicalEvidenceHash,
            resultStatus: input.finalityStatus,
            reasonCode: input.reasonCode,
            verificationVersion: input.verificationVersion,
          },
        });
        return { ok: true as const, evidenceStatus: existing.evidenceStatus };
      });
    },

    async getByEvent(chainId: number, transactionHash: string, logIndex: number) {
      return prisma.atomicPurchaseEvidence.findUnique({
        where: {
          chainId_transactionHash_logIndex: {
            chainId,
            transactionHash: transactionHash.toLowerCase(),
            logIndex,
          },
        },
        include: { attempts: true, orderBinding: true },
      });
    },

    async listAttempts(purchaseOrderRef: string) {
      return prisma.atomicPurchaseEvidenceAttempt.findMany({
        where: { purchaseOrderRef },
        orderBy: { createdAt: "asc" },
      });
    },
  };
}

async function appendAttempt(
  tx: Tx,
  input: {
    evidenceId: string | null;
    input: PersistObservationInput;
    payloadHash: string;
    resultStatus: string;
    reasonCode: string;
    detail?: unknown;
  },
) {
  return tx.atomicPurchaseEvidenceAttempt.create({
    data: {
      id: randomUUID(),
      evidenceId: input.evidenceId,
      purchaseOrderRef: input.input.purchaseOrderRef,
      chainId: input.input.chainId,
      transactionHash: input.input.transactionHash.toLowerCase(),
      logIndex: input.input.logIndex,
      blockHash: input.input.blockHash.toLowerCase(),
      payloadHash: input.payloadHash,
      resultStatus: input.resultStatus,
      reasonCode: input.reasonCode,
      verificationVersion: input.input.verificationVersion,
      detailJson: input.detail ? JSON.stringify(input.detail) : null,
    },
  });
}

export type AtomicPurchaseEvidenceRepository = ReturnType<
  typeof createAtomicPurchaseEvidenceRepository
>;
