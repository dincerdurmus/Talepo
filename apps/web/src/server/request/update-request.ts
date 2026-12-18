import { isDeepStrictEqual } from "node:util";
import { updatedPrintJob } from "./printing-job";
import { parseDiscoveryProjection } from "@/lib/discovery";
import { assertCompanyWriteAccess, assertSelectedCompanyWriteAccess } from "@/server/company/company-write-access";
import { resolveUpdateProjection } from "@/lib/discovery";
import { createSubsystemLogger } from "@/lib/observability/logger";
import { prisma } from "@/lib/prisma";
import { addOneCalendarMonth } from "./public-visibility";
import { isProductChange, PRODUCT_CHANGE_NOT_ALLOWED_MESSAGE } from "@/lib/request/product-change";
import {
  isSystemCategorySlug,
  UNRESOLVED_CATEGORY_NAME,
} from "@/lib/request/raw-input";

import { notifyRequestChanges, requestChangeRows } from "@/server/monetization/request-changes";
import { expirePreviousOffers, RequestEditConflict, revisedTerms } from "./revise-request";
import { distributeRequestToCompanies } from "@/server/request/distribute-request";

import {
  buildAiSummary,
  mapFieldType,
  mapFieldValue,
  resolveDedicatedBudget,
  resolveDedicatedCity,
  resolveDedicatedDeadline,
} from "./mapper";
import {
  RequestValidationError,
  type CreateRequestInput,
} from "./request-schema";

const log = createSubsystemLogger("request.update");

const EDITABLE_STATUSES = new Set([
  "DRAFT",
  "PUBLISHED",
  "RECEIVING_OFFERS",
]);

export function canEditRequestStatus(status: string) {
  return EDITABLE_STATUSES.has(status);
}

/**
 * DAĞITILABİLİR DURUMLAR — DÜZENLENEBİLİR DURUMLARDAN AYRI.
 *
 * `DRAFT` düzenlenebilir ama dağıtılamaz. İki kümeyi tek yüklemle okumak,
 * taslağı tedarikçiye açma riskini davetiye çıkarır; bu yüzden ayrı tanımlıdır
 * ve `distributeRequestToCompanies`'in kendi `status` filtresiyle aynı gerçeği
 * söyler.
 */
const DISTRIBUTABLE_STATUSES = new Set(["PUBLISHED", "RECEIVING_OFFERS"]);

export async function updateRequest(
  userId: string,
  requestId: string,
  input: CreateRequestInput,
  options: { expectedUpdatedAt: string; offerVersion?: string; clearUserNote?: boolean },
) {
  await assertSelectedCompanyWriteAccess(userId);
  const target = await prisma.request.findFirst({
    where: { id: requestId, createdById: userId, deletedAt: null }, select: { companyId: true },
  });
  if (!target) throw new RequestValidationError(["Talep bulunamadı."]);
  await assertCompanyWriteAccess(userId, target.companyId);
  const { updated, shouldDistribute, changes, notifiedSellers } = await prisma.$transaction(async (tx) => {
    // Match offer submission/acceptance lock order. Read all decision inputs after locking.
    await tx.$queryRaw`SELECT id FROM "Request" WHERE id = ${requestId} AND "createdById" = ${userId} FOR UPDATE`;
    const existing = await tx.request.findFirst({
      where: {
        id: requestId,
        createdById: userId,
        companyId: target.companyId,
        deletedAt: null,
      },
      select: {
        id: true,
        status: true,
        updatedAt: true,
        description: true,
        professionalDescription: true,
        isModerationHidden: true,
        categoryPausedAt: true,
        fieldValues: {
          select: { field: { select: { key: true } }, textValue: true, numberValue: true, booleanValue: true, jsonValue: true },
        },
        /* Ürün DEĞİŞTİ Mİ — yayındaki talepte ürün değiştirilmez (aşağıya bak). */
        title: true,
        formId: true,
        /* Kategori DEĞİŞTİ Mİ — dağıtım kararının girdisi (aşağıya bak). */
        categoryId: true,
        /* Şehir/ilçe DEĞİŞTİ Mİ — dağıtımın ikinci kanalı bunlara dayanır. */
        city: true,
        district: true,
        companyId: true,
        budgetMin: true,
        budgetMax: true,
        isUrgent: true,
        deadlineAt: true,
        publishedAt: true,
        expiresAt: true,
        createdAt: true,
        /* Otorite türetimi sunucunun KENDİ metnini okur — payload'da
         * `rawInput` yoksa (D3d) buradan gelir. */
        rawInput: true,
        discoveryProjection: true,
      },
    });

    if (!existing) {
      throw new RequestValidationError(["Talep bulunamadı."]);
    }

    if (options?.expectedUpdatedAt !== existing.updatedAt.toISOString()) {
      throw new RequestEditConflict("STALE_REQUEST",
        "Talep siz düzenlerken güncellendi. Değişiklikleriniz kaydedilmedi. Güncel talebi yükleyip tekrar deneyin.");
    }
    if (existing.isModerationHidden || existing.categoryPausedAt) {
      throw new RequestValidationError(["Yayını duraklatılan talep düzenlenemez."]);
    }

    if (!canEditRequestStatus(existing.status)) {
      throw new RequestValidationError([
        "Bu talep artık düzenlenemez. Tamamlanan veya iptal edilen talepler kilitlenir.",
      ]);
    }

    /* product-change: yayındaki talepte ürün değiştirilmez (kurucu, 2026-12-02).
       Taslak yayınlanmadığı için serbesttir. */
    if (
      existing.status !== "DRAFT" &&
      isProductChange(
        { title: existing.title, rawInput: existing.rawInput },
        { title: input.title, rawInput: input.rawInput },
        `${existing.city ?? ""} ${existing.district ?? ""}`,
      )
    ) {
      throw new RequestValidationError([PRODUCT_CHANGE_NOT_ALLOWED_MESSAGE]);
    }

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
    const effectiveExpiry = existing.expiresAt ?? addOneCalendarMonth(existing.publishedAt ?? existing.createdAt);
    if (existing.status !== "DRAFT" && effectiveExpiry <= new Date()) {
      throw new RequestValidationError(["Bu talebin yayın süresi doldu. Yeni bir talep oluşturabilirsiniz."]);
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

    await tx.requestFieldValue.deleteMany({
      where: { requestId: existing.id },
    });

    /* Dedicated kolon kararı structured cevaptan gelir (D3f Dilim 3a). */
    const terms = revisedTerms(existing, input, options.clearUserNote === true);
    const parsedBudget = resolveDedicatedBudget(input);
    const budget = { min: parsedBudget.min ?? null, max: parsedBudget.max ?? null };
    const deadlineAt = existing.status === "DRAFT" || terms.deliveryChanged
      ? resolveDedicatedDeadline(input) ?? null : existing.deadlineAt;
    /* Güven sınırı: istemcinin `fieldAuthority` haritası atılır, otorite
     * sunucunun metninden ve süzülmüş cevap kanalından yeniden türetilir. */
    const serverNormalizedProjection = resolveUpdateProjection(
      input,
      existing.rawInput,
    );

    /* Yazılan konum değerleri dağıtım kararında da okunuyor (aşağıya bak),
       bu yüzden bir kez hesaplanır. */
    const nextCity = resolveDedicatedCity(input);
    const nextDistrict = input.district;

    const publishedNow = existing.status === "DRAFT";
    const categoryChanged = existing.categoryId !== category.id;
    const effectiveCity = nextCity === undefined ? existing.city : nextCity;
    const effectiveDistrict = nextDistrict === undefined ? existing.district : nextDistrict;
    const locationChanged =
      (existing.city ?? null) !== (effectiveCity ?? null) ||
      (existing.district ?? null) !== (effectiveDistrict ?? null);
    const budgetChanged = (existing.budgetMin?.toString() ?? null) !== (budget.min?.toString() ?? null) ||
      (existing.budgetMax?.toString() ?? null) !== (budget.max?.toString() ?? null);
    if (categoryChanged) terms.changes.add("Kategori");
    if (locationChanged) terms.changes.add("Konum");
    if (budgetChanged) terms.changes.add("Bütçe");
    const printingJob = updatedPrintJob(
      existing.discoveryProjection, input.printingJob, input.category.slug, effectiveCity, terms.changes,
    );
    const previousPrint = existing.discoveryProjection && typeof existing.discoveryProjection === "object"
      ? (existing.discoveryProjection as Record<string, unknown>).printingJob : undefined;
    if (input.printingJob && !isDeepStrictEqual(printingJob, previousPrint)) terms.changes.add("Üretim koşulları");
    let nextProjection = serverNormalizedProjection;
    if (printingJob !== undefined) {
      const base = serverNormalizedProjection ?? parseDiscoveryProjection(existing.discoveryProjection);
      if (!base) throw new RequestValidationError(["Matbaa bilgilerini yeniden doğrulayın."]);
      nextProjection = Object.assign({ ...base }, { printingJob });
    }
    const scopeChanged = terms.changes.size > 0;
    const notifiedSellers = !publishedNow && scopeChanged
      ? await expirePreviousOffers(tx, requestId, input.title, options.offerVersion, [...terms.changes].sort())
      : [];
    const draftPublishedAt = publishedNow ? new Date() : null;
    const updated = await tx.request.update({
      where: { id: existing.id },
      data: {
        categoryId: category.id,
        formId: form.id,
        title: input.title,
        description: terms.description,
        ...(input.rawInput !== undefined
          ? { rawInput: input.rawInput }
          : {}),
        professionalDescription: terms.professionalDescription,
        aiScore: input.aiScore,
        aiSummary: buildAiSummary(input),
        ...(nextProjection
          ? { discoveryProjection: nextProjection }
          : {}),
        city: nextCity,
        district: nextDistrict,
        budgetMin: budget.min,
        budgetMax: budget.max,
        deadlineAt,
        isUrgent: input.isUrgent ?? false,
        status: publishedNow || scopeChanged ? "PUBLISHED" : existing.status,
        updatedAt: new Date(Math.max(Date.now(), existing.updatedAt.getTime() + 1)),
        offerCount: scopeChanged ? 0 : undefined,
        publishedAt:
          draftPublishedAt ?? undefined,
        expiresAt: draftPublishedAt ? addOneCalendarMonth(draftPublishedAt) : undefined,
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
      },
    });

    const changes = requestChangeRows(
      existing.id,
      {
        budgetMin: existing.budgetMin,
        budgetMax: existing.budgetMax,
        isUrgent: existing.isUrgent,
        deadlineAt: existing.deadlineAt,
        status: existing.status,
      },
      {
        budgetMin: budget.min,
        budgetMax: budget.max,
        isUrgent: input.isUrgent ?? false,
        deadlineAt,
        status: updated.status,
      },
    );

    if (changes.length) await tx.requestChange.createMany({ data: changes });
    await tx.notification.create({
      data: {
        userId,
        type: "GENERAL",
        title: "Talebiniz güncellendi",
        message: `“${updated.title}” başlıklı talebiniz güncellendi.`,
        actionUrl: `/panel/taleplerim/${updated.id}`,
        requestId: updated.id,
      },
    });

    return {
      updated, changes, notifiedSellers,
      shouldDistribute: publishedNow || scopeChanged,
    };
  });

  await notifyRequestChanges(requestId, changes, notifiedSellers);
  // Re-evaluate minimum quantities and matching terms after committing. A seller
  // receiving a revision notice must not also receive a second new-match alert.
  if (shouldDistribute && DISTRIBUTABLE_STATUSES.has(updated.status)) {
    try {
      await distributeRequestToCompanies(updated.id, {
        skipAlreadyNotifiedUsers: true,
        alreadyNotifiedUserIds: notifiedSellers,
      });
    } catch (error) {
      /**
       * KANONİK KANALA YAZILIR (2026-09-15, kod incelemesinde düzeltildi).
       *
       * İlk yazım `console.error` kullanıyordu; oluşturma yolu ise aynı hatayı
       * `log.warn("request.distribute.failed", …)` ile yapılandırılmış
       * operasyonel kanala yazıyor. İki yol aynı olayı iki ayrı yere yazınca,
       * "yayına geçti ama tek tedarikçiye ulaşmadı" durumu sorgulanabilir
       * kanalda görünmez oluyordu — telemetrinin tam da yakalaması gereken şey.
       */
      log.warn("request.distribute.failed", {
        outcome: "failure",
        requestId: updated.id,
        context: {
          stage: "update",
          errorName: error instanceof Error ? error.name : "unknown",
        },
      });
    }
  }

  return updated;
}
