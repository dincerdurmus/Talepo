import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { assertSelectedCompanyWriteAccess } from "@/server/company/company-write-access";
import {
  deliverRecovery, lockRecoveryRequest, ownerCanWrite, recoveryCompanies, recoveryRequest, recoveryVersion,
} from "./no-offer-recovery";

// The clone is a different request. Its publication, eligibility, consent
// and notification must never reactivate or copy an earlier offer.
async function requoteContext(
  db: Prisma.TransactionClient, userId: string, requestId: string, companyId: string | null,
  now: Date, preferredCompanyId?: string,
) {
  const source = await db.idempotencyRecord.findUnique({
    where: { userId_scope_key: { userId, scope: "request.cancel.source.v1", key: requestId } },
    select: { resourceId: true },
  });
  if (!source) return null;
  const request = await recoveryRequest(db, requestId, now, {
    ownerId: userId, preferredCompanyId, listRequoteCandidates: !preferredCompanyId,
  });
  if (!request || request.companyId !== companyId || !await ownerCanWrite(db, request)) return null;
  const cancelled = await db.request.findFirst({
    where: {
      id: source.resourceId, status: "CANCELLED", cancelledAt: { not: null },
      createdById: userId, companyId, categoryId: request.categoryId, deletedAt: null,
      isModerationHidden: false, categoryPausedAt: null,
      dealOutcomes: { some: { status: "CANCELLED", buyerUserId: userId } },
    },
    select: {
      offers: {
        where: { status: { in: ["REJECTED", "ACCEPTED"] }, companyId: { not: null },
          isModerationHidden: false, submittedAt: { not: null } },
        select: { companyId: true, status: true },
      },
    },
  });
  if (!cancelled) return null;
  const winning = new Set(cancelled.offers.filter(o => o.status === "ACCEPTED").map(o => o.companyId));
  const companies = cancelled.offers.flatMap(o =>
    o.companyId && o.status === "REJECTED" && !winning.has(o.companyId) ? [o.companyId] : []);
  if (!companies.length || (preferredCompanyId && !companies.includes(preferredCompanyId))) return null;
  return { request, companies };
}

export async function requoteOptions(userId: string, requestId: string) {
  const now = new Date();
  const { companyId } = await getCompanyContextOptions();
  const context = await requoteContext(prisma, userId, requestId, companyId ?? null, now);
  if (!context) return null;
  const firms = await recoveryCompanies(prisma, context.request, now, { companyIds: context.companies });
  return { version: recoveryVersion(context.request), firms: firms.map(({ id, name }) => ({ id, name })) };
}

export async function inviteForRequote(userId: string, requestId: string, firmId: string, version: string) {
  if (!firmId || !version || !requestId) return false;
  await assertUserCanAct(userId);
  const companyId = await assertSelectedCompanyWriteAccess(userId);
  return prisma.$transaction(async tx => {
    await lockRecoveryRequest(tx, requestId);
    const now = new Date();
    const context = await requoteContext(tx, userId, requestId, companyId, now, firmId);
    if (!context || version !== recoveryVersion(context.request)) return false;
    return (await deliverRecovery(tx, context.request, now, firmId)).length === 1;
  });
}
