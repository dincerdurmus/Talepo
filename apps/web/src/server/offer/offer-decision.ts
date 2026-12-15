import { DomainError, DomainErrorCode } from "@/lib/observability/errors";

export type OfferDecisionVersion = {
  expectedUpdatedAt: string;
  // Null means the user explicitly saw no open counter, not "any counter".
  expectedPendingId: string | null;
};

function staleDecision(): never {
  throw new DomainError({
    code: DomainErrorCode.VALIDATION_FAILED,
    status: 409,
    userMessage: "Teklif veya pazarlık değişmiş olabilir. Sayfayı yenileyip güncel fiyatı ve koşulları kontrol edin.",
  });
}

export function readOfferDecision(value: unknown, requireCounter = false): OfferDecisionVersion {
  if (!value || typeof value !== "object") staleDecision();
  const { expectedUpdatedAt, expectedPendingId } = value as Record<string, unknown>;
  if (typeof expectedUpdatedAt !== "string" ||
      !Number.isFinite(Date.parse(expectedUpdatedAt)) ||
      new Date(expectedUpdatedAt).toISOString() !== expectedUpdatedAt) staleDecision();
  if (expectedPendingId !== null && (typeof expectedPendingId !== "string" || !expectedPendingId.trim())) {
    staleDecision();
  }
  if (requireCounter && !expectedPendingId) staleDecision();
  return { expectedUpdatedAt, expectedPendingId };
}

export function assertOfferDecision(
  expected: Partial<OfferDecisionVersion> | undefined,
  updatedAt: Date,
  pendingId: string | null,
) {
  if ((expected?.expectedUpdatedAt !== undefined && expected.expectedUpdatedAt !== updatedAt.toISOString()) ||
      (expected?.expectedPendingId !== undefined && expected.expectedPendingId !== pendingId)) {
    staleDecision();
  }
}
