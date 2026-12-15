/** D-0032: request visibility, case closure and owner notification commit together. */
import { randomUUID } from "node:crypto";

import { hasAdminPermission, type PlatformRole } from "@/lib/auth/platform-admin";
import { reviewLearningTerm } from "@/lib/request/review-learning";
import type { Prisma } from "@/generated/prisma/client";
import type { LearnedRouteRow } from "@/server/request-understanding/learned-routes-store";
import { sanitizeCommercialText } from "@/lib/membership/contact-filter";
import { sanitizeRawInput } from "@/lib/request/raw-input";
import { REVIEW_LIMITS, isReviewCategory, requiresCategoryChoice, type ReviewCorrection } from "@/lib/request/review-correction";
import { acceptsPublicCopy, reviewProjection } from "./review-publication";
import { prisma } from "@/lib/prisma";
import { createSubsystemLogger } from "@/lib/observability/logger";
import { REVIEW_HOLD_STATUS } from "@/lib/request/review-hold";
import { REQUEST_REVIEW_MODERATION_CATEGORY } from "@/lib/request-understanding/publish-disposition";
import { writeAdminAudit } from "@/server/admin/audit";
import { addOneCalendarMonth } from "./public-visibility";
import { distributeRequestToCompanies } from "./distribute-request";

const log = createSubsystemLogger("request");
const activeCases = ["OPEN", "INVESTIGATING"] as const;
export type ReviewHoldOutcome = {
  requestId: string;
  applied: boolean;
  learningStatus?: LearnedRouteRow["status"];
  distribution: { matchedCompanyCount: number; notifiedUserCount: number };
};
type DecisionInput = {
  requestId: string;
  adminUserId: string;
  caseId?: string;
  reason?: string;
  request?: Request;
  actorRole?: PlatformRole;
  expectedUpdatedAt?: string;
  correction?: unknown;
  learningPhrase?: unknown;
};

export class ReviewHoldDecisionError extends Error {
  constructor(message: string, public readonly status: 400 | 403 | 409) {
    super(message);
    this.name = "ReviewHoldDecisionError";
  }
}

function checkedCorrection(input: DecisionInput, decision: "APPROVE" | "REJECT"): ReviewCorrection | null {
  if (input.correction === undefined) return null;
  if (input.actorRole !== "ADMIN" && input.actorRole !== "SUPER_ADMIN") {
    throw new ReviewHoldDecisionError("Düzeltme için yönetici yetkisi gerekiyor.", 403);
  }
  const value = input.correction;
  if (decision !== "APPROVE" || !input.caseId || !input.expectedUpdatedAt ||
      !value || typeof value !== "object" || Array.isArray(value) || !Object.keys(value).length) {
    throw new ReviewHoldDecisionError("Düzeltmeler yalnız onay sırasında kaydedilebilir.", 400);
  }
  const result: ReviewCorrection = {};
  for (const [key, field] of Object.entries(value)) {
    if (typeof field !== "string" || !field.trim() || field.trim() !== sanitizeRawInput(field)) {
      throw new ReviewHoldDecisionError("Geçersiz veya boş düzeltme alanı.", 400);
    }
    const text = field.trim();
    if (key === "categorySlug") {
      if (text.length > 80) throw new ReviewHoldDecisionError("Geçersiz kategori.", 400);
      result.categorySlug = text;
    } else if (key === "title" || key === "description") {
      const [min, max] = REVIEW_LIMITS[key];
      if (text.length < min || text.length > max) throw new ReviewHoldDecisionError(
        (key === "title" ? "Başlık" : "Açıklama") + " " + min + " ile " + max + " karakter arasında olmalı.", 400,
      );
      if (sanitizeCommercialText(text) !== text) throw new ReviewHoldDecisionError("Düzeltmeye iletişim bilgisi eklemeyin.", 400);
      result[key] = text;
    } else {
      throw new ReviewHoldDecisionError("Yalnız kategori, başlık ve açıklama düzenlenebilir.", 400);
    }
  }
  return result;
}

/** The case and its optional suggestion are committed together. An earlier
 * decision always wins. Never copy buyer text to the examples column. */
async function recordReviewCandidate(
  tx: Prisma.TransactionClient,
  input: { phrase: string; categoryId: string },
): Promise<Pick<LearnedRouteRow, "id" | "status">> {
  const [row] = await tx.$queryRaw<Pick<LearnedRouteRow, "id" | "status">[]>`
    INSERT INTO "LearnedRoute" ("id", "phrase", "categoryId", "status", "confirmations", "source")
    VALUES (${randomUUID()}::uuid, ${input.phrase}, ${input.categoryId}, 'PENDING', 1, 'review')
    ON CONFLICT ("phrase", "categoryId") DO UPDATE SET
      "confirmations" = "LearnedRoute"."confirmations" + 1,
      "source" = CASE WHEN "LearnedRoute"."source" = 'review' THEN 'review' ELSE 'mixed' END,
      "updatedAt" = now()
    RETURNING "id"::text, "status"`;
  if (!row) throw new Error("Missing learning decision");
  return row;
}

async function decideHeldRequest(input: DecisionInput, decision: "APPROVE" | "REJECT"): Promise<ReviewHoldOutcome> {
  const correction = checkedCorrection(input, decision);
  const suggest = input.learningPhrase !== undefined;
  if (suggest && (!input.actorRole || !hasAdminPermission(input.actorRole, "categories.manage"))) {
    throw new ReviewHoldDecisionError("Öğrenme önerisi için kategori yönetimi yetkisi gerekiyor.", 403);
  }
  if (suggest && (decision !== "APPROVE" || !correction?.categorySlug)) {
    throw new ReviewHoldDecisionError("Yalnızca kategori düzeltirken bir ürün adı önerebilirsiniz.", 400);
  }
  const reason = input.reason?.trim() || (decision === "APPROVE" && !correction ? "İnceleme sonucu yayınlanması uygun bulundu." : "");
  if (reason.length < REVIEW_LIMITS.reason[0] || reason.length > REVIEW_LIMITS.reason[1]) throw new ReviewHoldDecisionError("Karar gerekçesi 5 ile 2000 karakter arasında olmalı.", 400);
  const conflict = { requestId: input.requestId, applied: false, distribution: { matchedCompanyCount: 0, notifiedUserCount: 0 } };
  // Keep CPU-intensive language processing outside the interactive transaction.
  // The conditional write below must still claim the exact reviewed version.
  const current = await prisma.request.findFirst({
    where: { id: input.requestId, deletedAt: null, publishedAt: null },
    select: {
      id: true, title: true, createdById: true, status: true, moderationHiddenById: true, updatedAt: true,
      description: true, professionalDescription: true, rawInput: true,
      category: { select: { id: true, slug: true, isActive: true } },
      createdBy: suggest && { select: { name: true } },
      company: suggest && { select: { name: true } },
    },
  });
  // A previous rejection keeps the request hidden and is a completed decision.
  if (!current || current.status !== REVIEW_HOLD_STATUS || current.moderationHiddenById) return conflict;
  if (input.expectedUpdatedAt !== undefined && current.updatedAt.toISOString() !== input.expectedUpdatedAt) return conflict;
  const title = correction?.title ?? current.title;
  const description = correction?.description ?? current.description;
  const professionalDescription = correction?.description ?? current.professionalDescription;
  if ((correction?.title || correction?.description) && !acceptsPublicCopy(title + " " + (professionalDescription || description))) {
    throw new ReviewHoldDecisionError("Düzeltilen metin Talepo'nun yayın kapsamına uygun değil.", 400);
  }
  const reclassify = !!correction?.categorySlug && correction.categorySlug !== current.category.slug;
  const phrase = suggest ? reviewLearningTerm(input.learningPhrase, title, [current.createdBy?.name, current.company?.name]) : null;
  if (suggest && (!phrase || !acceptsPublicCopy(phrase))) {
    throw new ReviewHoldDecisionError("Başlıkta geçen, kişisel bilgi içermeyen kısa bir ürün adı yazın.", 400);
  }
  const answers = reclassify ? await prisma.requestFieldValue.findMany({
    where: { requestId: current.id },
    select: { field: { select: { key: true } }, textValue: true, numberValue: true, booleanValue: true, jsonValue: true },
  }) : [];
  const sourceText = current.rawInput || current.description;
  const discoveryProjection = reclassify && correction?.categorySlug
    ? reviewProjection(correction.categorySlug, sourceText, answers.map(row => ({ ...row, key: row.field.key })))
    : undefined;
  const now = new Date();
  let learningStatus: ReviewHoldOutcome["learningStatus"];
  const applied = await prisma.$transaction(async (tx) => {
    const moderationCase = input.caseId ? await tx.moderationCase.findUnique({ where: { id: input.caseId } }) : null;
    if (input.caseId && (!moderationCase || moderationCase.subjectType !== "REQUEST" || moderationCase.subjectId !== current.id ||
        moderationCase.category !== REQUEST_REVIEW_MODERATION_CATEGORY || moderationCase.isComplaint ||
        !activeCases.some(status => status === moderationCase.status))) return false;
    if (decision === "APPROVE" && !correction?.categorySlug && requiresCategoryChoice(moderationCase?.details ?? null, current.category)) {
      throw new ReviewHoldDecisionError("Yayınlamak için etkin bir kategori seçin.", 409);
    }
    const category = decision === "APPROVE"
      ? await tx.category.findUnique({ where: { slug: correction?.categorySlug ?? current.category.slug }, select: { id: true, slug: true, isActive: true } })
      : current.category;
    if (!category || (decision === "APPROVE" && !isReviewCategory(category))) {
      throw new ReviewHoldDecisionError("Seçilen kategori kullanılamıyor. Listeyi yenileyip etkin bir kategori seçin.", 409);
    }

    if (phrase && !reclassify && !requiresCategoryChoice(moderationCase?.details ?? null, current.category)) {
      throw new ReviewHoldDecisionError("Öneri için bir kategori değişikliği gerekiyor.", 400);
    }
    const changed = await tx.request.updateMany({
      where: { id: current.id, status: REVIEW_HOLD_STATUS, updatedAt: current.updatedAt, publishedAt: null, deletedAt: null, moderationHiddenById: null },
      data: decision === "APPROVE" ? {
        ...(correction ? { title, description, professionalDescription } : {}),
        ...(correction?.description && !current.rawInput ? { rawInput: sourceText } : {}),
        ...(correction?.title || correction?.description || reclassify ? { aiSummary: null, aiScore: null } : {}),
        // Keep the submitted field rows and their original labels. The old
        // category's form is not the form for the new publication.
        ...(reclassify ? {
          categoryId: category.id, formId: null,
          discoveryProjection,
        } : {}),
        categoryPausedAt: null,
        status: "PUBLISHED", publishedAt: now, visibleToSuppliersAt: now, expiresAt: addOneCalendarMonth(now),
        isModerationHidden: false, moderationHiddenAt: null, moderationHiddenById: null, moderationReason: null,
      } : {
        isModerationHidden: true, moderationHiddenAt: now, moderationHiddenById: input.adminUserId,
        moderationReason: reason, publishedAt: null, visibleToSuppliersAt: null, expiresAt: null,
      },
    });
    if (changed.count !== 1) return false;
    const closed = await tx.moderationCase.updateMany({
      where: {
        ...(input.caseId ? { id: input.caseId, updatedAt: moderationCase?.updatedAt } : { subjectType: "REQUEST", subjectId: current.id, category: REQUEST_REVIEW_MODERATION_CATEGORY }),
        status: { in: [...activeCases] },
      },
      data: { status: "RESOLVED", resolutionNote: reason, resolvedAt: now },
    });
    if (input.caseId && closed.count !== 1) throw new ReviewHoldDecisionError("Bu kayıt başka bir yönetici tarafından güncellendi. Listeyi yenileyin.", 409);
    await tx.notification.create({ data: {
      userId: current.createdById,
      type: decision === "APPROVE" ? "REQUEST_PUBLISHED" : "GENERAL",
      title: decision === "APPROVE" ? "Talebiniz yayınlandı" : "Talebiniz yayınlanamadı",
      message: decision === "APPROVE" ? `“${title}” başlıklı talebiniz ${correction ? "yönetici düzenlemesiyle yayınlandı. Güncel halini inceleyebilirsiniz." : "kontrolden geçti ve yayınlandı."}` : `“${current.title}” başlıklı talebiniz yayınlanamadı. Gerekçe: ${reason}`,
      actionUrl: `/panel/taleplerim/${current.id}`, requestId: current.id,
    } });
    const candidate = phrase ? await recordReviewCandidate(tx, { phrase, categoryId: category.slug }) : null;
    learningStatus = candidate?.status;
    await writeAdminAudit(tx, {
      actorId: input.adminUserId, targetUserId: current.createdById, action: "MODERATION_CASE_UPDATED", reason,
      before: {
        requestStatus: current.status, caseStatus: moderationCase?.status ?? null,
        ...(correction ? { categorySlug: current.category.slug, title: current.title, description: current.description, professionalDescription: current.professionalDescription } : {}),
      },
      after: {
        requestStatus: decision === "APPROVE" ? "PUBLISHED" : REVIEW_HOLD_STATUS, caseStatus: "RESOLVED", reviewDecision: decision,
        ...(correction ? { categorySlug: category.slug, title, description, professionalDescription } : {}),
      },
      metadata: { caseId: input.caseId ?? null, subjectType: "REQUEST", subjectId: current.id, reviewDecision: decision,
        ...(candidate ? { learningCandidateId: candidate.id, learningStatus: candidate.status } : {}) },
      request: input.request,
    });
    return true;
  });

  let distribution = { matchedCompanyCount: 0, notifiedUserCount: 0 };
  if (applied && decision === "APPROVE") {
    // Fanout stays outside the transaction; backfill can retry a failed delivery.
    try { distribution = await distributeRequestToCompanies(input.requestId); }
    catch (error) {
      log.warn("request.review_hold.distribute_failed", { outcome: "fallback", requestId: input.requestId, context: { errorName: error instanceof Error ? error.name : "unknown" } });
    }
  }
  if (applied) log.info(decision === "APPROVE" ? "request.review_hold.approved" : "request.review_hold.rejected", { outcome: "success", requestId: input.requestId, context: { adminUserId: input.adminUserId } });
  return { requestId: input.requestId, applied, distribution, ...(learningStatus ? { learningStatus } : {}) };
}

export function approveHeldRequest(input: DecisionInput): Promise<ReviewHoldOutcome> {
  return decideHeldRequest(input, "APPROVE");
}

export function rejectHeldRequest(input: DecisionInput & { reason: string }): Promise<ReviewHoldOutcome> {
  return decideHeldRequest(input, "REJECT");
}
