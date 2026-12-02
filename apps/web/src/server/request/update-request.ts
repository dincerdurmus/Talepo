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

import { recordRequestChanges } from "@/server/monetization/request-changes";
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
) {
  await assertSelectedCompanyWriteAccess(userId);
  const { updated, shouldDistribute } = await prisma.$transaction(async (tx) => {
    const existing = await tx.request.findFirst({
      where: {
        id: requestId,
        createdById: userId,
        deletedAt: null,
      },
      select: {
        id: true,
        status: true,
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
      },
    });

    if (!existing) {
      throw new RequestValidationError(["Talep bulunamadı."]);
    }

    await assertCompanyWriteAccess(userId, existing.companyId);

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
    const budget = resolveDedicatedBudget(input);
    const deadlineAt = resolveDedicatedDeadline(input);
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

    const draftPublishedAt = existing.status === "DRAFT" ? new Date() : null;
    const updated = await tx.request.update({
      where: { id: existing.id },
      data: {
        categoryId: category.id,
        formId: form.id,
        title: input.title,
        description: input.description,
        ...(input.rawInput !== undefined
          ? { rawInput: input.rawInput }
          : {}),
        professionalDescription:
          input.professionalDescription || input.description,
        aiScore: input.aiScore,
        aiSummary: buildAiSummary(input),
        ...(serverNormalizedProjection
          ? { discoveryProjection: serverNormalizedProjection }
          : {}),
        city: nextCity,
        district: nextDistrict,
        budgetMin: budget.min,
        budgetMax: budget.max,
        deadlineAt,
        isUrgent: input.isUrgent ?? false,
        status:
          existing.status === "DRAFT" ? "PUBLISHED" : existing.status,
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

    await recordRequestChanges(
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
        status: existing.status === "DRAFT" ? "PUBLISHED" : existing.status,
      },
    );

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

    /**
     * DAĞITIM KARARI İŞLEMİN İÇİNDE ALINIR, DIŞINDA KOŞAR (2026-09-15).
     *
     * Karar girdileri (`existing.status`, `existing.categoryId`) yalnız burada
     * elde; dağıtımın KENDİSİ kendi yazımlarını yapar ve bu işlemi açık
     * tutmamalıdır — `create-request` de aynı ayrımı kullanır.
     */
    const publishedNow = existing.status === "DRAFT";
    const categoryChanged = existing.categoryId !== category.id;
    /**
     * KONUM DEĞİŞİMİ DE DAĞITIMI TETİKLER (2026-09-15).
     *
     * Ölçülen kusur: sıfır-ulaşım kurtarma bildirimi alıcıya "talebe şehir
     * ekleyin, yakınınızdaki firmalara ulaştıralım" diyor. Alıcı tam olarak
     * bunu yapıyordu ve HİÇBİR ŞEY OLMUYORDU: talep zaten PUBLISHED olduğu
     * ve kategori değişmediği için dağıtım yeniden koşmuyordu. Şehir ise
     * dağıtımın ikinci kanalının tek girdisidir. Yani sistem alıcıya
     * tutulmayan bir söz veriyordu — kurtarmanın kapatmak istediği kusurun
     * ta kendisi, başka kapıdan.
     *
     * Tedarikçiye tekrar bildirim riski yok: çağrı `skipAlreadyNotifiedUsers`
     * ile koşuyor ve eşleşme yazımı `skipDuplicates` taşıyor.
     */
    /* `undefined` Prisma'da "dokunma" demektir; o alan değişmemiş sayılır. */
    const effectiveCity = nextCity === undefined ? existing.city : nextCity;
    const effectiveDistrict =
      nextDistrict === undefined ? existing.district : nextDistrict;
    const locationChanged =
      (existing.city ?? null) !== (effectiveCity ?? null) ||
      (existing.district ?? null) !== (effectiveDistrict ?? null);

    return {
      updated,
      shouldDistribute: publishedNow || categoryChanged || locationChanged,
    };
  });

  /**
   * DÜZENLEME YOLUNDA FİRMA DAĞITIMI (ölçüldü 2026-09-15, sonda:
   * `probe-update-fanout-v1`).
   *
   * Ölçülen kusur: `distributeRequestToCompanies` yalnız OLUŞTURMA yolundan ve
   * acil hatırlatmadan çağrılıyordu. Düzenleme yolunda hiç koşmuyordu, bu
   * yüzden iki durum sessizce kimseye ulaşmıyordu:
   *
   *   1. DRAFT bir talep DÜZENLEMEYLE yayınlanınca (`status` burada
   *      `PUBLISHED` oluyor) hiçbir `RequestMatch` yazılmıyor, hiçbir
   *      tedarikçi bildirimi çıkmıyordu. Talep canlıydı ve görünmezdi.
   *   2. Kategorisi düzeltilen talep — özellikle motorun çözemeyip
   *      `unresolved` bıraktığı ve şehir de girilmemiş talep — doğru
   *      kategorideki tedarikçilere HİÇ ulaşmıyordu. Ölçümde ikisi de
   *      0 eşleşme / 0 bildirim veriyordu.
   *
   * KAPSAM DAR TUTULUR: her düzenlemede değil, yalnız yayına geçişte ya da
   * kategori gerçekten değiştiğinde koşar; başlık düzeltmesi tedarikçiye
   * ikinci bir dalga göndermez.
   *
   * TEKRAR BİLDİRİM YOK: `skipAlreadyNotifiedUsers` sayesinde bu talep için
   * zaten haber almış kullanıcı yeniden bildirilmez; `RequestMatch` yazımı
   * `skipDuplicates` ile idempotenttir. Aynı düzenleme iki kez koşarsa ikinci
   * tur yeni bildirim üretmez.
   *
   * DÜZENLEMEYİ DÜŞÜRMEZ: dağıtım yumuşak başarısız olur — kullanıcının
   * kaydettiği değişiklik zaten işlenmiştir ve geri alınamaz.
   */
  if (shouldDistribute && DISTRIBUTABLE_STATUSES.has(updated.status)) {
    try {
      await distributeRequestToCompanies(updated.id, {
        skipAlreadyNotifiedUsers: true,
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
