import { prisma } from "@/lib/prisma";
import { REVIEW_HOLD_STATUS } from "@/lib/request/review-hold";
import { hasAdminPermission } from "@/lib/auth/platform-admin";
import type { PlatformRole } from "@/lib/auth/platform-admin";

export function canInspectCommerce(role: PlatformRole) {
  return hasAdminPermission(role, "sensitive.view") &&
    hasAdminPermission(role, "requests.view") && hasAdminPermission(role, "offers.view");
}

export async function changeContentVisibility(actor: {id: string; platformRole: PlatformRole},
  requestId: string, offerId: string | null, hide: boolean, note: string) {
  const reason = note.trim();
  if (!canInspectCommerce(actor.platformRole) || !hasAdminPermission(actor.platformRole, "moderation.manage")
    || reason.length < 5 || reason.length > 500 || !requestId || offerId === "") return false;
  return prisma.$transaction(async tx => {
    const request = await tx.request.findFirst({ where: {id: requestId, deletedAt: null},
      select: {createdById: true, status: true} });
    if (!request || request.status === REVIEW_HOLD_STATUS) return false;
    const offer = offerId ? await tx.offer.findFirst({where: {id: offerId, requestId},
      select: {submittedById: true}}) : null;
    if (offerId && !offer) return false;
    const targetUserId = offer?.submittedById ?? request.createdById;
    const subjectType = offerId ? "OFFER" : "REQUEST";
    const subjectId = offerId ?? requestId;
    const data = {isModerationHidden: hide, moderationReason: hide ? reason : null,
      moderationHiddenAt: hide ? new Date() : null, moderationHiddenById: hide ? actor.id : null};
    const guard = {id: subjectId, isModerationHidden: !hide,
      ...(!hide ? {moderationHiddenById: {not: null}} : {})};
    const result = offerId
      ? await tx.offer.updateMany({where: {...guard, requestId, request: {deletedAt: null, status:{not: REVIEW_HOLD_STATUS}}}, data})
      : await tx.request.updateMany({where: {...guard, deletedAt: null, status: {not: REVIEW_HOLD_STATUS}}, data});
    if (result.count !== 1) return false;
    const record = await tx.moderationCase.create({data: {subjectType, subjectId, targetUserId,
      reporterId: actor.id, category: "ADMIN_CONTENT", summary: hide ? "İçerik gizlendi" : "Gizleme kaldırıldı",
      status: "RESOLVED", resolutionNote: reason, resolvedAt: new Date()}});
    await tx.adminAuditLog.create({data: {actorId: actor.id, targetUserId, action:"MODERATION_CASE_UPDATED",
      reason, before:{isModerationHidden: !hide}, after:{isModerationHidden: hide},
      metadata:{caseId: record.id, subjectType, subjectId, requestId, enforcement: hide ? "HIDE_CONTENT" : "RESTORE_CONTENT"}}});
    return true;
  });
}
