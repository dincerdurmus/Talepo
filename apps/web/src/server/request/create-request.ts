import { assertSelectedCompanyWriteAccess } from "@/server/company/company-write-access";
import {
  resolveCreateProjection,
  type RequestDiscoveryProjection,
} from "@/lib/discovery";
import { assertEntitlement } from "@/lib/membership/assert-entitlement";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { REQUEST_REVIEW_MODERATION_CATEGORY } from "@/lib/request-understanding/publish-disposition";
import { reviewHoldNotice } from "@/lib/request-composer/v2/publish-readiness";
import { FEATURE_BOOST_OPTIONS, getPlanDefinition } from "@/lib/membership/plans";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { EntitlementError } from "@/lib/membership/types";
import {
  findIdempotentResource,
  IdempotencyScope,
  normalizeIdempotencyKey,
  saveIdempotentResource,
} from "@/lib/observability/idempotency";
import { createSubsystemLogger } from "@/lib/observability/logger";
import { ProductEventName, trackProductEvent } from "@/lib/observability/product-events";
import { resolveProvinceTelemetry } from "@/lib/observability/province-allowlist";
import { prisma } from "@/lib/prisma";
import { addOneCalendarMonth } from "./public-visibility";

import { distributeRequestToCompanies } from "./distribute-request";
import { recordRequestPriceObservation } from "../price-intelligence/record-observation";
import {
  buildAiSummary,
  mapFieldType,
  mapFieldValue,
  resolveDedicatedBudget,
  resolveDedicatedCity,
  resolveDedicatedDeadline,
} from "./mapper";
import { RequestValidationError, type CreateRequestInput } from "./request-schema";
import {
  isSystemCategorySlug,
  UNRESOLVED_CATEGORY_NAME,
} from "@/lib/request/raw-input";

const log = createSubsystemLogger("request");

/**
 * CREATE YOLUNUN PROJECTION KARARI.
 *
 * Karar `lib/discovery/server-authority` içinde durur ve orada saf tutulur:
 * istemcinin `fieldAuthority` haritası atılıp sunucunun kendi metninden ve
 * süzülmüş cevap kanalından yeniden türetilir. Burada yalnız alt sistem
 * günlüğü eklenir — kararın kendisi Prisma'ya bağlanmadığı için veritabanı
 * yazmadan doğrulanabilir kalır.
 */
function resolveDiscoveryProjection(
  input: CreateRequestInput,
): RequestDiscoveryProjection | null {
  const decision = resolveCreateProjection(input);
  if (decision.rebuildFailed) {
    log.warn("request.projection.rebuild_failed", {
      outcome: "fallback",
      context: { errorName: "understanding_rebuild" },
    });
  }
  return decision.projection;
}

export async function createRequest(userId: string, input: CreateRequestInput) {
  const companyId = await assertSelectedCompanyWriteAccess(userId);
  const started = Date.now();
  /**
   * Hüküm SUNUCUDA türetilmiştir (`parseCreateRequestInput`). Burada yeniden
   * hesaplanmaz ve istemci gövdesinden okunmaz; tek bir yerde verilen karar
   * burada yalnız UYGULANIR.
   */
  const holdForReview = Boolean(input.publishHold);
  const idempotencyKey = normalizeIdempotencyKey(input.idempotencyKey);

  if (idempotencyKey) {
    const existing = await findIdempotentResource({
      userId,
      scope: IdempotencyScope.REQUEST_PUBLISH,
      key: idempotencyKey,
    });
    if (existing) {
      const prior = await prisma.request.findFirst({
        where: {
          id: existing.resourceId,
          createdById: userId,
          deletedAt: null,
        },
        select: {
          id: true,
          title: true,
          status: true,
          publishedAt: true,
        },
      });
      if (prior) {
        log.info("request.publish.idempotent_replay", {
          outcome: "success",
          requestId: prior.id,
          userId,
        });
        return {
          ...prior,
          distribution: { matchedCompanyCount: 0, notifiedUserCount: 0 },
        };
      }
    }
  }

  log.info("request.publish.started", {
    outcome: "success",
    context: { categorySlug: input.category.slug },
  });
  /**
   * feature_request_boost is entitlement-gated.
   * Payment collection is FAZ 3 — for now entitled users (all plans) may boost
   * without charge when the feature key is true.
   */
  if (input.featureBoost) {
    const entitlements = await resolveEntitlements(
      userId,
      await getCompanyContextOptions(),
    );
    try {
      assertEntitlement(
        entitlements,
        "feature_request_boost",
        "Talep öne çıkarma için yetkiniz yok.",
      );
    } catch (error) {
      if (error instanceof EntitlementError) {
        throw error;
      }
      throw error;
    }
  }

  // Build the text projection before reserving a connection and locking the
  // category. A cold parser should not consume the transaction timeout.
  const projection = resolveDiscoveryProjection(input);
  if (input.printingJob && !projection) {
    throw new RequestValidationError(["Matbaa bilgileri kaydedilemedi. Lütfen talebi tekrar kontrol edin."]);
  }
  const discoveryProjection = input.printingJob && projection
    ? { ...projection, printingJob: input.printingJob } : projection;
  return prisma.$transaction(async (tx) => {
    const categoryName = isSystemCategorySlug(input.category.slug)
      ? UNRESOLVED_CATEGORY_NAME
      : input.category.name;
    const category = await tx.category.upsert({
      where: { slug: input.category.slug },
      update: {
        name: categoryName,
        description: input.category.description,
      },
      create: {
        slug: input.category.slug,
        name: categoryName,
        description: input.category.description,
        isActive: true,
      },
      select: { id: true, isActive: true },
    });
    if (!category.isActive) {
      throw new RequestValidationError(["Bu kategori şu anda arşivlenmiş. Lütfen aktif bir kategori seçin."]);
    }

    const form = await tx.requestForm.upsert({
      where: {
        categoryId_version: {
          categoryId: category.id,
          version: 1,
        },
      },
      update: {
        name: `${categoryName} Talep Formu`,
        description: `${categoryName} kategorisi için dinamik talep formu`,
        isActive: true,
      },
      create: {
        categoryId: category.id,
        name: `${categoryName} Talep Formu`,
        description: `${categoryName} kategorisi için dinamik talep formu`,
        version: 1,
        isActive: true,
      },
      select: { id: true },
    });

    const formFields = new Map<string, string>();

    for (const [index, field] of input.fields.entries()) {
      const savedField = await tx.formField.upsert({
        where: {
          formId_key: {
            formId: form.id,
            key: field.key,
          },
        },
        update: {
          label: field.label,
          placeholder: field.placeholder,
          type: mapFieldType(field),
          isRequired: field.required ?? false,
          isActive: true,
          sortOrder: index,
          options: field.options ?? undefined,
        },
        create: {
          formId: form.id,
          key: field.key,
          label: field.label,
          placeholder: field.placeholder,
          type: mapFieldType(field),
          isRequired: field.required ?? false,
          isActive: true,
          sortOrder: index,
          options: field.options ?? undefined,
        },
        select: { id: true },
      });

      formFields.set(field.key, savedField.id);
    }

    /* Dedicated kolon kararı structured cevaptan gelir (D3f Dilim 3a):
     * bilinçli değer taşımayan cevap sahte bir tutar/şehir/tarih yazdıramaz. */
    const budget = resolveDedicatedBudget(input);
    const now = new Date();
    const standardDelayHours = getPlanDefinition("STANDARD").requestAccessDelayHours;
    const visibleToSuppliersAt = new Date(
      now.getTime() + standardDelayHours * 60 * 60 * 1000,
    );

    let featuredUntil: Date | undefined;
    let isFeatured = false;

    if (input.featureBoost) {
      const boost = FEATURE_BOOST_OPTIONS[input.featureBoost];
      isFeatured = true;
      featuredUntil = new Date(now.getTime() + boost.hours * 60 * 60 * 1000);
    }

    // Create always stores a rawInput: explicit client value, else description fallback
    // (legacy clients). Never use professionalDescription as rawInput.
    const rawInputToStore =
      input.rawInput?.trim() ||
      input.description?.trim() ||
      "";

    const request = await tx.request.create({
      data: {
        createdById: userId,
        companyId,
        categoryId: category.id,
        formId: form.id,
        title: input.title,
        description: input.description,
        rawInput: rawInputToStore || null,
        professionalDescription:
          input.professionalDescription || input.description,
        aiScore: input.aiScore,
        aiSummary: buildAiSummary(input),
        discoveryProjection: discoveryProjection ?? undefined,
        status: holdForReview ? "PENDING_REVIEW" : "PUBLISHED",
        city: resolveDedicatedCity(input),
        district: input.district,
        budgetMin: budget.min,
        budgetMax: budget.max,
        deadlineAt: resolveDedicatedDeadline(input),
        /**
         * D-0032 — GÖRÜNMEZLİĞİN ÜÇ AYAĞI.
         *
         * İnceleme bekleyen talep hiçbir okuma yüzeyine sızmamalı. Tek bir
         * bayrağa güvenmiyoruz, çünkü yüzeylerin bir kısmı `publishedAt`e,
         * bir kısmı `status`a, bir kısmı `isModerationHidden`a bakıyor:
         * üçü birden kapatılır. `audit-review-hold-v1` hangi yüzeyin hangisini
         * okuduğunu sayar; biri açık kalırsa kırmızı verir.
         */
        publishedAt: holdForReview ? null : now,
        expiresAt: holdForReview ? null : addOneCalendarMonth(now),
        isModerationHidden: holdForReview,
        isUrgent: input.isUrgent ?? false,
        isFeatured,
        featuredUntil,
        visibleToSuppliersAt: holdForReview ? null : visibleToSuppliersAt,
        coverImageUrl: input.coverImageUrl ?? null,
        fieldValues: {
          create: input.fields.flatMap((field) => {
            const fieldId = formFields.get(field.key);
            const value = mapFieldValue(field);
            if (!fieldId || !value) return [];

            return [{ fieldId, ...value }];
          }),
        },
      },
      select: {
        id: true,
        title: true,
        status: true,
        publishedAt: true,
      },
    });

    if (holdForReview) {
      /**
       * Kuyruk kaydı MEVCUT moderasyon modeline yazılır; ikinci bir model
       * kurulmaz. Kanıt etiketleri `details` alanında durur, çünkü moderatör
       * "neden kuyrukta" sorusunun cevabını göremezse kuyruk bir kara kutudur.
       */
      await tx.moderationCase.create({
        data: {
          subjectType: "REQUEST",
          subjectId: request.id,
          category: REQUEST_REVIEW_MODERATION_CATEGORY,
          summary: `İnceleme bekleyen talep: ${request.title}`,
          details: `Şüphe kanıtları: ${input.publishHold?.evidence.join(", ") || "belirtilmedi"}`,
          priority: "HIGH",
          targetUserId: userId,
        },
      });
      await tx.notification.create({
        data: {
          userId,
          type: "REQUEST_PUBLISHED",
          title: "Talebiniz kontrol ediliyor",
          message: reviewHoldNotice(),
          actionUrl: `/panel/taleplerim/${request.id}`,
          requestId: request.id,
        },
      });
      return request;
    }

    await tx.notification.create({
      data: {
        userId,
        type: "REQUEST_PUBLISHED",
        title: "Talebiniz yayınlandı",
        message: `“${request.title}” başlıklı talebiniz başarıyla yayınlandı.`,
        actionUrl: `/panel/taleplerim/${request.id}`,
        requestId: request.id,
      },
    });

    return request;
  }).then(async (request) => {
    if (idempotencyKey) {
      await saveIdempotentResource({
        userId,
        scope: IdempotencyScope.REQUEST_PUBLISH,
        key: idempotencyKey,
        resourceId: request.id,
      });
    }

    trackProductEvent({
      eventName: ProductEventName.REQUEST_PUBLISHED,
      actorType: "buyer",
      surface: "api.requests",
      requestId: request.id,
      metadata: {
        status: request.status,
        /**
         * DW-2 köprü alanları (2026-08-31): kategori + il. İl yalnız
         * kanonik çözümleyiciden geçer; ham şehir metni TAŞINMAZ.
         */
        categoryId: input.category.slug,
        provinceCode: resolveProvinceTelemetry(resolveDedicatedCity(input))
          .provinceCode,
      },
    });
    log.info("request.publish.completed", {
      outcome: "success",
      durationMs: Date.now() - started,
      requestId: request.id,
      userId,
    });

    /*
      ÖĞRENME ADAYI (kurucu, 2026-12-03). Aday sunucuda, imzalı okumadan
      türetildi (`parseCreateRequestInput`). Yazma beklenir ama hatası yayını
      etkilemez; aday admin onaylamadan hiçbir şeyi değiştirmez.
    */
    if (input.aiLearning) {
      try {
        const { recordLearningCandidate } = await import("@/server/request-understanding/learned-routes-store");
        await recordLearningCandidate(input.aiLearning);
      } catch (learningError) {
        log.warn("request.learning.failed", {
          outcome: "fallback",
          requestId: request.id,
          context: { errorName: learningError instanceof Error ? learningError.name : "unknown" },
        });
      }
    }

    /**
     * İNCELEME BEKLEYEN TALEP DAĞITILMAZ (D-0032).
     *
     * `distributeRequestToCompanies` kendi durum beyaz listesiyle de onu
     * atlardı; ama o koruma ÇAĞRI SIRASINA bağlıdır. Yayınlanmamış bir
     * talebin fanout'a hiç GİRMEMESİ gerekir — kapı burada, kararın verildiği
     * yerde kurulur. Fiyat gözlemi de aynı sebeple ertelenir: henüz yayında
     * olmayan bir talep piyasa verisi üretemez.
     */
    if (holdForReview) {
      log.info("request.publish.held_for_review", {
        outcome: "success",
        requestId: request.id,
        userId,
        context: { evidence: input.publishHold?.evidence.join(",") ?? "" },
      });
      return {
        ...request,
        distribution: { matchedCompanyCount: 0, notifiedUserCount: 0 },
      };
    }

    // Match + notify suppliers outside the create transaction so publish
    // still succeeds if distribution has a soft failure.
    try {
      const distribution = await distributeRequestToCompanies(request.id);
      try {
        await recordRequestPriceObservation(request.id);
      } catch (observationError) {
        log.warn("provider.price.failed", {
          outcome: "failure",
          requestId: request.id,
          context: {
            operation: "recordRequestPriceObservation",
            errorName:
              observationError instanceof Error
                ? observationError.name
                : "unknown",
          },
        });
      }
      return { ...request, distribution };
    } catch (error) {
      log.warn("request.distribute.failed", {
        outcome: "fallback",
        requestId: request.id,
        context: {
          errorName: error instanceof Error ? error.name : "unknown",
        },
      });
      return {
        ...request,
        distribution: { matchedCompanyCount: 0, notifiedUserCount: 0 },
      };
    }
  });
}
