import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { parseOfferValidity } from "@/lib/offer/validity";

export function requireSubmissionVersion(value: unknown): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString() !== value) {
    throw new DomainError({
      code: DomainErrorCode.VALIDATION_FAILED,
      status: 409,
      userMessage: "Güncel koşulları doğrulamak için sayfayı yenileyin.",
    });
  }
  return value;
}

export function readSubmissionTerms(body: Record<string, unknown>) {
  const expectedRequestUpdatedAt = requireSubmissionVersion(body.expectedRequestUpdatedAt);
  // An omitted field on PATCH keeps the saved date. An explicit null clears it.
  if (!("validUntil" in body)) return { expectedRequestUpdatedAt };
  const validUntil = parseOfferValidity(body.validUntil);
  if (validUntil === undefined) {
    throw new DomainError({
      code: DomainErrorCode.VALIDATION_FAILED,
      userMessage: "Geçerlilik için bugünü veya ileri bir tarihi seçin.",
    });
  }
  return { expectedRequestUpdatedAt, validUntil };
}
