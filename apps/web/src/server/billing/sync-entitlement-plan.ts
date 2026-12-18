import type { Prisma } from "@/generated/prisma/client";
import { BillingError, BillingErrorCode } from "@/lib/billing/errors";
import type { PlanTierId } from "@/lib/membership/plans";
import { prisma } from "@/lib/prisma";

import type { BillingSubjectRef } from "@/lib/billing/types";
import {
  onCompanyPlanActivated,
  onProfessionalActivated,
} from "@/server/membership/professional-activated";

/**
 * Billing → membership sync.
 * featuresForPlan remains SoT for features; we only set planTier + expiry.
 */
export async function syncSubjectPlanFromBilling(input: {
  subject: BillingSubjectRef;
  planTier: PlanTierId;
  planExpiresAt: Date | null;
}): Promise<void> {
  if (input.subject.type === "COMPANY") {
    await prisma.company.update({
      where: { id: input.subject.id },
      data: {
        planTier: input.planTier,
        planExpiresAt: input.planExpiresAt,
      },
    });
    void onCompanyPlanActivated({ companyId: input.subject.id, planTier: input.planTier });
    return;
  }

  await prisma.user.update({
    where: { id: input.subject.id },
    data: {
      planTier: input.planTier,
      planExpiresAt: input.planExpiresAt,
    },
  });
  /* Gerçek ödeme yolunda da aynı kanca: firma yoksa yönlendir, varsa açık
     talepleri geri getir (2026-11-28). */
  void onProfessionalActivated({ userId: input.subject.id, planTier: input.planTier });
}

// The caller must commit the credit receipt and the affected balance together.
type BonusAdjustment = { subject: BillingSubjectRef; credits: number };

export async function grantBonusCredits(tx: Prisma.TransactionClient, { subject, credits }: BonusAdjustment) {
  if (!Number.isSafeInteger(credits) || credits <= 0) throw new Error("Invalid offer credit quantity");
  const args = { where: { id: subject.id }, data: { bonusOfferCredits: { increment: credits } } };
  if (subject.type === "COMPANY") await tx.company.update(args);
  else await tx.user.update(args);
}

export async function reverseBonusCredits(tx: Prisma.TransactionClient, { subject, credits }: BonusAdjustment) {
  if (!Number.isSafeInteger(credits) || credits <= 0) throw new Error("Invalid offer credit quantity");
  // The predicate and debit run in a single UPDATE, including when a seller
  // is submitting an offer at the same time as the refund.
  const args = {
    where: { id: subject.id, bonusOfferCredits: { gte: credits } },
    data: { bonusOfferCredits: { decrement: credits } },
  };
  const result = subject.type === "COMPANY"
    ? await tx.company.updateMany(args)
    : await tx.user.updateMany(args);
  if (!result.count) {
    throw new BillingError({
      code: BillingErrorCode.CREDIT_GRANT_FAILED,
      status: 409,
      userMessage: "İade için yeterli kullanılmamış ek teklif hakkı bulunamadı.",
    });
  }
}
