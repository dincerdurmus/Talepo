import type { Prisma } from "@/generated/prisma/client";
import { hasAdminPermission, type PlatformRole } from "@/lib/auth/platform-admin";
import { prisma } from "@/lib/prisma";
import { recoveryStage } from "@/lib/request/no-offer-recovery";
import { isReviewCategory, REVIEW_CATEGORY_WHERE } from "@/lib/request/review-correction";
import { writeAdminAudit } from "@/server/admin/audit";
import { canInspectCommerce } from "@/server/admin/content-visibility";
import {
  deliverRecovery, lockRecoveryRequest, ownerCanWrite, recoveryRequest, recoveryVersion, type RecoveryRequest,
} from "./no-offer-recovery";

const CATEGORY_PROPOSAL = "request.recovery.category";
type DB = Prisma.TransactionClient;
type Actor = { id: string; platformRole: PlatformRole };

export const RECOVERY_ACTIONS = {
  INVITE: "Firma daveti",
  REMATCH: "Yeniden eşleştirme",
  SUGGEST_CATEGORY: "Kategori önerisi",
} as const;

type Intervention = {
  requestId: string;
  version: string;
  reason: string;
  action: keyof typeof RECOVERY_ACTIONS;
  targetId?: string;
  expectedMatches?: number;
};

export async function categoryProposal(db: DB, request: RecoveryRequest) {
  const key = recoveryVersion(request);
  const record = await db.idempotencyRecord.findFirst({
    where: { id: "proposal-" + key, userId: request.createdById, key },
    select: { resourceId: true, scope: true },
  });
  if (!record) return null;
  if (record.scope === CATEGORY_PROPOSAL + ".decline") return { state: "declined" } as const;
  if (record.scope !== CATEGORY_PROPOSAL || record.resourceId === request.categoryId) return { state: "closed" } as const;
  const category = await db.category.findFirst({
    where: { id: record.resourceId, ...REVIEW_CATEGORY_WHERE },
    select: { id: true, name: true, slug: true, isActive: true },
  });
  return category && isReviewCategory(category)
    ? { state: "pending", category } as const : { state: "closed" } as const;
}

export async function pendingCategory(db: DB, request: RecoveryRequest) {
  const proposal = await categoryProposal(db, request);
  return proposal?.state === "pending" ? proposal.category : null;
}

async function proposeCategory(tx: DB, request: RecoveryRequest, categoryId: string) {
  if (categoryId === request.categoryId || !await ownerCanWrite(tx, request)) return false;
  const category = await tx.category.findFirst({
    where: { id: categoryId, ...REVIEW_CATEGORY_WHERE },
    select: { name: true, slug: true, isActive: true },
  });
  if (!category || !isReviewCategory(category)) return false;
  const key = recoveryVersion(request);
  const proposal = await tx.idempotencyRecord.createMany({
    data: [{
      id: "proposal-" + key, userId: request.createdById, scope: CATEGORY_PROPOSAL, key, resourceId: categoryId,
    }],
    skipDuplicates: true,
  });
  if (!proposal.count) return false;
  await tx.notification.create({
    data: {
      id: "proposal-" + key, type: "GENERAL", userId: request.createdById,
      title: "Talebiniz için kategori önerisi",
      message: "“" + request.title + "” için “" + category.name + "” kategorisi önerildi. Karar size ait.",
      actionUrl: "/panel/taleplerim/" + request.id, requestId: request.id,
    },
  });
  return true;
}

/** The calling server action must authenticate the actor, including MFA. */
export async function interveneOnRequest(actor: Actor, input: Intervention) {
  const { requestId, action, targetId, version } = input;
  const reason = input.reason.trim();
  if (!canInspectCommerce(actor.platformRole) || !hasAdminPermission(actor.platformRole, "moderation.manage") ||
      !Object.hasOwn(RECOVERY_ACTIONS, action) || reason.length < 5 || reason.length > 500 ||
      !requestId || !version || (action !== "REMATCH" && !targetId) ||
      (action === "SUGGEST_CATEGORY" && !hasAdminPermission(actor.platformRole, "categories.manage"))) return false;

  return prisma.$transaction(async tx => {
    await lockRecoveryRequest(tx, requestId);
    const now = new Date();
    const request = await recoveryRequest(tx, requestId, now);
    if (!request || recoveryVersion(request) !== version || actor.id === request.createdById) return false;
    const stage = recoveryStage(request.publishedAt, now);
    if (stage < (action === "INVITE" ? 6 : 1)) return false;
    // A double submit must not start a second batch of new invitations.
    if (action === "REMATCH" && input.expectedMatches !== request._count.matches) return false;

    let notified: string[] = [];
    if (action === "SUGGEST_CATEGORY") {
      if (!targetId || !await proposeCategory(tx, request, targetId)) return false;
    } else {
      notified = await deliverRecovery(tx, request, now, action === "INVITE" ? targetId : undefined);
      if (!notified.length) return false;
    }
    await writeAdminAudit(tx, {
      actorId: actor.id, targetUserId: request.createdById, action: "MODERATION_CASE_UPDATED", reason,
      before: { categoryId: request.categoryId, matchCount: request._count.matches },
      after: action === "SUGGEST_CATEGORY" ? { proposedCategoryId: targetId!, awaitingOwner: true } : { notified },
      metadata: { subjectType: "REQUEST", subjectId: requestId, requestId, enforcement: action, version },
    });
    return true;
  });
}

/** Reclassification requires the request owner to approve the exact active
 * proposal. A change of copy, area, offers or publication invalidates consent.
 */
export async function decideRecoveryCategory(userId: string, requestId: string, version: string,
  categoryId: string, decision: "approve" | "decline") {
  if (!userId || !requestId || !categoryId || !["approve", "decline"].includes(decision)) return false;
  const { reviewProjection } = await import("./review-publication");
  return prisma.$transaction(async tx => {
    await lockRecoveryRequest(tx, requestId);
    const now = new Date();
    const request = await recoveryRequest(tx, requestId, now, { ownerId: userId });
    if (!request || recoveryVersion(request) !== version || !await ownerCanWrite(tx, request)) return false;
    const category = await pendingCategory(tx, request);
    if (!category || category.id !== categoryId || !isReviewCategory(category)) return false;

    if (decision === "approve") {
      const answers = await tx.requestFieldValue.findMany({
        where: { requestId },
        select: { field: { select: { key: true } }, textValue: true, numberValue: true, booleanValue: true, jsonValue: true },
      });
      const discoveryProjection = reviewProjection(category.slug, request.rawInput || request.description,
        answers.map(row => ({ ...row, key: row.field.key })));
      await tx.request.update({
        where: { id: requestId, createdById: userId, updatedAt: request.updatedAt },
        data: { categoryId, formId: null, discoveryProjection, aiScore: null, aiSummary: null },
      });
      await tx.requestChange.create({
        data: { requestId, field: "category", oldValue: request.category.name, newValue: category.name },
      });
      await deliverRecovery(tx, { ...request, categoryId, category }, now);
    }
    const id = "proposal-" + version;
    await tx.idempotencyRecord.update({ where: { id }, data: { scope: CATEGORY_PROPOSAL + "." + decision } });
    await tx.notification.updateMany({
      where: { id, userId, requestId, status: "UNREAD" }, data: { status: "READ", readAt: now },
    });
    return true;
  });
}
