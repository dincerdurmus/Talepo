import type { PrintJob } from "@/lib/printing/types";
import { printingAllowed, readPrintingJob } from "@/server/request/printing-job";
import { explicitQuantity, preferenceConflict, type QuantityField } from "@/lib/monetization/company-match-preference";
import { preferenceKey, readCompanyPreferences, type PreferenceReader } from "@/server/company/matching-preferences";
import { declinedMatchIds } from "./decline-feedback";
import { requestCityMatchesCompanyCity } from "@/lib/geo/location-match";
import { COMPANY_STORED_WRITE_ROLES } from "@/lib/membership/company-permissions";
import { payingWorkspaceWhere } from "@/lib/membership/paying-workspace";
import { getPlanDefinition } from "@/lib/membership/plans";
import { prisma } from "@/lib/prisma";
import { onPublishedDemand } from "@/server/monetization/stock-signals";
import { publicRequestWhere } from "./public-visibility";
import { isSystemCategorySlug } from "@/lib/request/raw-input";
import { runAutomaticOpportunityHunter } from "@/server/monetization/opportunity-hunter";
import { deliverAlertRuleNotifications } from "@/server/monetization/alert-notifications";
import { deliverMatchEmails } from "@/server/email/fanout-match-emails";
import { notifyZeroReach } from "@/server/request/zero-reach-rescue";
import { nudgeDormantWorkspaces } from "@/server/request/dormant-workspace-nudge";
import {
  notifyBuyerTentativeRouting,
  resolveTentativeRoot,
  TENTATIVE_MATCH_SCORE,
} from "@/server/request/tentative-routing";
import {
  deriveZeroMatchReason,
  executedScan,
  logBackfillCompleted,
  logBackfillFailed,
  logBackfillStarted,
  logFanoutCategoryScan,
  logFanoutCategorySkipped,
  logFanoutCityOnlyFallback,
  logFanoutCityScan,
  logFanoutCompleted,
  logFanoutEstimated,
  logFanoutFailed,
  logFanoutNotificationsWritten,
  logFanoutPreconditionSkipped,
  logFanoutStarted,
  logFanoutZeroMatch,
  notRunScan,
  safeErrorName,
  safeResolveLocation,
  type BackfillFailureStage,
  type EstimateFailureStage,
  type FanoutFailureStage,
  type ScanTelemetry,
} from "@/server/request/fanout-telemetry";

export type DistributeResult = {
  matchedCompanyCount: number;
  notifiedUserCount: number;
};

const quantityFields = {
  where: { field: { key: { in: ["quantity", "unit", "quantityUnit"] } } },
  select: { textValue: true, numberValue: true, field: { select: { key: true } } },
};

function normalizeCity(value: string | null | undefined) {
  if (!value?.trim()) return "";
  return value.trim().toLocaleLowerCase("tr-TR");
}

function citiesMatch(
  requestCity: string | null | undefined,
  companyCity: string | null | undefined,
) {
  /* Kural tek yerde: birden çok ilçe ve "Tümü" de orada okunur (2026-12-02). */
  return requestCityMatchesCompanyCity(requestCity, companyCity);
}

export type DistributeOptions = {
  alreadyNotifiedUserIds?: readonly string[];
  /**
   * Skip users who already have a NEW_REQUEST_MATCH for this request
   * (used when re-running match for brand-new companies only).
   */
  skipAlreadyNotifiedUsers?: boolean;
  /** Use “acil hatırlatma” copy for supplier notifications. */
  reminderCopy?: boolean;
  /**
   * When reminding, skip users who already received an urgent redistrib
   * notification for this request (idempotent “Gönder”).
   */
  skipAlreadyRemindedUsers?: boolean;
};

/**
 * Match published request to ACTIVE companies by category (preferred) and city,
 * persist RequestMatch rows, and notify the owner and operating members.
 *
 * Slice 2a note: the body is wrapped so that an unexpected error still closes
 * the telemetry span (`request.fanout.failed`) before the SAME error is
 * re-thrown. Nothing is swallowed and no failure is converted into a success —
 * callers see exactly the behaviour they saw before.
 */
export async function distributeRequestToCompanies(
  requestId: string,
  options: DistributeOptions = {},
): Promise<DistributeResult> {
  // Slice 2a telemetry only — never read by any matching decision below.
  const startedAt = Date.now();
  let failureStage: FanoutFailureStage = "load_request";
  logFanoutStarted({
    requestId,
    reminderCopy: Boolean(options.reminderCopy),
    skipAlreadyNotifiedUsers: Boolean(options.skipAlreadyNotifiedUsers),
    skipAlreadyRemindedUsers: Boolean(options.skipAlreadyRemindedUsers),
  });

  try {
    const request = await prisma.request.findFirst({
      where: {
        id: requestId,
        deletedAt: null,
        status: { in: ["PUBLISHED", "RECEIVING_OFFERS"] },
        ...publicRequestWhere(),
      },
      select: {
        id: true,
        title: true,
        city: true,
        createdById: true,
        visibleToSuppliersAt: true,
        publishedAt: true,
        fieldValues: quantityFields,
        rawInput: true,
        description: true,
        discoveryProjection: true,
        deadlineAt: true,
        category: { select: { id: true, slug: true, name: true } },
      },
    });

    if (!request) {
      logFanoutPreconditionSkipped({
        requestId,
        reason: "request_not_found_or_not_distributable",
        durationMs: Date.now() - startedAt,
      });
      return { matchedCompanyCount: 0, notifiedUserCount: 0 };
    }

    failureStage = "load_creator_companies";
    const creatorCompanyIds = (
      await prisma.companyMember.findMany({
        where: {
          userId: request.createdById,
          status: "ACTIVE",
        },
        select: { companyId: true },
      })
    ).map((row) => row.companyId);

    // Soft system category must not behave like a product category for fanout.
    const skipCategoryFanout = isSystemCategorySlug(request.category.slug);

    // Telemetry only — derived once through the guarded boundary, never fed
    // back into matching. The raw city string stays inside the resolver; only
    // an allowlisted province code leaves.
    const location = safeResolveLocation(request.city);
    const hasCityInput = Boolean(normalizeCity(request.city));

    if (skipCategoryFanout) {
      logFanoutCategorySkipped({
        requestId: request.id,
        categorySlug: request.category.slug,
      });
    }

    const now = new Date();

    /**
     * OLASI KATEGORİ (2026-11-28). Talep kategori iddia etmiyorsa motorun
     * kesinleşmemiş kök önerisine bakılır. Öneri varsa dağıtım o kökün
     * firmalarına "olası" etiketiyle yapılır; talep yine kategorisiz kalır.
     * Ayrıntı ve gerekçe: tentative-routing.ts.
     */
    const printingJob = readPrintingJob(request, now);
    const tentativeRootSlug = printingJob === undefined && skipCategoryFanout
      ? resolveTentativeRoot({
          text: request.rawInput ?? request.description,
          discoveryProjection: request.discoveryProjection,
        })
      : null;
    const tentativeCategory = tentativeRootSlug
      ? await prisma.category.findUnique({
          where: { slug: tentativeRootSlug, isActive: true },
          select: { id: true, name: true },
        })
      : null;
    const scanCategory = skipCategoryFanout ? tentativeCategory : request.category;

    failureStage = "category_scan";
    /**
     * ÜCRETİ ÖDENEN ÇALIŞMA ALANI + ÜST SINIR (2026-11-28).
     *
     * Ölçülen iki kusur (popülasyon simülasyonu):
     *   1. `take: 200` sırasız ve sessizdi: 225 firmalı kategoride 25 firma,
     *      en son katılan ücretli firma dahil, talebi almadı.
     *   2. Üyeliği biten firmalar talep almaya devam ediyordu.
     * Üst sınır 5000'e çıktı ve sıra artık belirli (en eski firma önce); sınır
     * dolarsa tarama olayı `capSaturated` taşır, yani sessiz değildir.
     */
    const categoryLinked = !scanCategory
      ? []
      : await prisma.company.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
        id: creatorCompanyIds.length
          ? { notIn: creatorCompanyIds }
          : undefined,
        categories: { some: { categoryId: scanCategory.id } },
        ...payingWorkspaceWhere(now),
      },
      select: {
        id: true,
        name: true,
        city: true,
        requestMatches: { where: { requestId }, select: { id: true } },
        planTier: true,
      },
      orderBy: { createdAt: "asc" },
      take: 5000,
    });

    if (scanCategory && printingJob === undefined) {
      void nudgeDormantWorkspaces({
        categoryId: scanCategory.id,
        categoryName: scanCategory.name,
        excludeUserId: request.createdById,
      });
    }

    if (scanCategory) {
      logFanoutCategoryScan({
        requestId: request.id,
        found: categoryLinked.length,
        location,
      });
    }

    failureStage = "city_scan";
    /**
     * ŞEHİR YALNIZ KURTARMADIR (2026-11-28).
     *
     * Ölçülen kusur: her talep, kategorisi ne olursa olsun aynı şehirdeki 40
     * firmaya da "Size uygun yeni talep" diye gidiyordu. Simülasyonda firmalara
     * düşen eşleşmelerin yüzde 72'si böyleydi; doğru kategorili bir talep
     * ortalama 14 ilgili, 30 ilgisiz firmaya gitti.
     *
     * Şehir taraması artık yalnız GERÇEK bir kategoride hiç firma yoksa koşar
     * ve bildirimi bunu açıkça söyler. Kategorisi belirsiz talepte hiç koşmaz:
     * alanı bilinmeyen bir talebi şehirdeki herkese göstermek ulaşım değil
     * gürültüdür. Şehrindeki bütün talepleri isteyen firma bunu Radar kuralıyla
     * kendisi seçer.
     */
    const cityRescue =
      printingJob === undefined &&
      !skipCategoryFanout &&
      categoryLinked.length === 0 &&
      Boolean(normalizeCity(request.city));
    const cityLinked =
      cityRescue
        ? await prisma.company.findMany({
            where: {
              status: "ACTIVE",
              deletedAt: null,
              id: {
                notIn: [
                  ...creatorCompanyIds,
                  ...categoryLinked.map((c) => c.id),
                ],
              },
              city: { not: null },
              ...payingWorkspaceWhere(now),
            },
            select: {
              id: true,
              name: true,
              city: true,
              requestMatches: { where: { requestId }, select: { id: true } },
              planTier: true,
            },
            take: 300,
          })
        : [];

    if (cityRescue) {
      logFanoutCityScan({
        requestId: request.id,
        found: cityLinked.length,
        categoryLinkedCount: categoryLinked.length,
        location,
      });
    }

    // Apply preferences after the existing paid-workspace and rescue gates.
    // A supplier opt-out must never trigger a broader city-wide fallback.
    const candidates = [...categoryLinked, ...cityLinked];
    const [preferences, declined] = await Promise.all([
      readCompanyPreferences(prisma, candidates.map(c => c.id), scanCategory ? [scanCategory.id] : []),
      declinedMatchIds(prisma, request.id, request.publishedAt,
        candidates.flatMap(c => c.requestMatches?.map(match => match.id) ?? [])),
    ]);
    const eligible = (company: (typeof candidates)[number]) => {
      const preference = scanCategory && preferences.get(preferenceKey(company.id, scanCategory.id));
      return !company.requestMatches?.some(match => declined.has(match.id)) &&
        !preferenceConflict(preference, request.city, explicitQuantity(request.fieldValues)) &&
        printingAllowed(printingJob, preference);
    };

    const scored = new Map<
      string,
      {
        companyId: string;
        score: number;
        matchReason: string;
        planTier: "STANDARD" | "PREMIUM" | "PROFESSIONAL" | "CORPORATE";
      }
    >();

    for (const company of categoryLinked) {
      if (!eligible(company)) continue;
      if (tentativeCategory) {
        scored.set(company.id, {
          companyId: company.id,
          score: TENTATIVE_MATCH_SCORE,
          matchReason: `Olası kategori (${tentativeCategory.name})`,
          planTier: company.planTier,
        });
        continue;
      }
      const sameCity = citiesMatch(request.city, company.city);
      scored.set(company.id, {
        companyId: company.id,
        score: sameCity ? 100 : 80,
        matchReason: sameCity
          ? `Kategori (${request.category.name}) + şehir`
          : `Kategori (${request.category.name})`,
        planTier: company.planTier,
      });
    }

    let cityOnlyAdded = 0;
    for (const company of cityLinked) {
      if (cityOnlyAdded >= 40) break;
      if (!eligible(company)) continue;
      if (!citiesMatch(request.city, company.city)) continue;
      if (scored.has(company.id)) continue;
      scored.set(company.id, {
        companyId: company.id,
        score: 50,
        matchReason: `Şehir (${company.city})`,
        planTier: company.planTier,
      });
      cityOnlyAdded += 1;
    }

    if (cityLinked.length > 0) {
      logFanoutCityOnlyFallback({
        requestId: request.id,
        scanned: cityLinked.length,
        added: cityOnlyAdded,
        categoryLinkedCount: categoryLinked.length,
        location,
      });
    }

    const matches = [...scored.values()].sort((a, b) => b.score - a.score);
    // Side channels may narrow this set, never widen it to unrelated companies.
    const allowedCompanies = printingJob === undefined ? undefined : new Set(scored.keys());
    if (matches.length === 0) {
      const zeroReason = deriveZeroMatchReason({
        categorySkipped: skipCategoryFanout,
        hasCityInput,
      });

      logFanoutZeroMatch({
        requestId: request.id,
        reason: zeroReason,
        categorySkipped: skipCategoryFanout,
        categoryLinkedCount: categoryLinked.length,
        cityCandidateCount: cityLinked.length,
        hasCityInput,
        durationMs: Date.now() - startedAt,
        location,
      });
      /**
       * ALARM TESLİMİ FANOUT'TAN BAĞIMSIZDIR (Wave J, 2026-08-31).
       *
       * Ölçülen kusur: bu erken dönüş `deliverAlertRuleNotifications`
       * çağrısından ÖNCE çıkıyordu; kullanıcı/firma alarm kuralları, firma
       * fanout'unun BOŞ kaldığı — alarmın tam da fark yarattığı — durumda
       * hiç teslim edilmiyordu (canlı alarm E2E'de yakalandı). Teslim
       * non-blocking'dir ve kendi dedupe'unu taşır.
       */
      void deliverAlertRuleNotifications(request.id, allowedCompanies).catch((error) => {
        console.error("[distribute] alert notifications failed:", error);
      });

      /**
       * SIFIR ULAŞIM ALICIYA SÖYLENİR (2026-09-15).
       *
       * Bu dal, sistemin "bu talep kimseye gitmedi" bilgisini TAM OLARAK
       * bildiği yer. Eskiden yalnız loglanıyor ve alıcı hiçbir şey
       * bilmeden teklif bekliyordu. Teslim non-blocking'dir ve kendi
       * hatasını yutar; bir bildirim yazılamadı diye yayımlama düşmez.
       */
      const reachedStock = await onPublishedDemand(request.id).catch(() => console.warn("[stock] match unavailable"));
      if (!reachedStock) void notifyZeroReach({
        requestId: request.id,
        buyerUserId: request.createdById,
        requestTitle: request.title,
        reason: zeroReason,
        printing: printingJob !== undefined,
      });

      return { matchedCompanyCount: 0, notifiedUserCount: 0 };
    }

    failureStage = "persist_matches";
    await prisma.requestMatch.createMany({
      data: matches.map((match) => ({
        requestId: request.id,
        companyId: match.companyId,
        score: match.score,
        matchReason: match.matchReason,
        notifiedAt: now,
      })),
      skipDuplicates: true,
    });

    /**
     * KESİNLEŞEN KATEGORİ ESKİ ETİKETİ YÜKSELTİR (2026-11-28). Talep önce
     * "olası" ya da kurtarma diye dağıtıldıysa ve alıcı sonradan kategoriyi
     * seçtiyse, `skipDuplicates` eski satırı düşük puanıyla bırakırdı. Kesin
     * kategori dağıtımında aynı firmanın satırı kesin puanına çıkarılır.
     */
    if (!tentativeCategory && categoryLinked.length > 0) {
      for (const tier of [100, 80] as const) {
        const tierMatches = matches.filter((match) => match.score === tier);
        if (tierMatches.length === 0) continue;
        await prisma.requestMatch.updateMany({
          where: {
            requestId: request.id,
            companyId: { in: tierMatches.map((match) => match.companyId) },
            score: { lt: tier },
          },
          data: { score: tier, matchReason: tierMatches[0].matchReason },
        });
      }
    }

    failureStage = "load_members";
    const members = await prisma.companyMember.findMany({
      where: {
        companyId: { in: matches.map((m) => m.companyId) },
        status: "ACTIVE",
        role: { in: [...COMPANY_STORED_WRITE_ROLES] },
        userId: { not: request.createdById },
      },
      select: {
        userId: true,
        companyId: true,
        company: { select: { name: true, planTier: true } },
      },
    });

    failureStage = "load_notified_users";
    let recipients = members;
    if (members.length > 0 && options.skipAlreadyRemindedUsers) {
      const alreadyReminded = await prisma.notification.findMany({
        where: {
          requestId: request.id,
          type: "NEW_REQUEST_MATCH",
          title: {
            in: [
              "Acil talep — yeniden iletildi",
              "Acil talep hatırlatması (yakında açılır)",
            ],
          },
          userId: { in: members.map((m) => m.userId) },
        },
        select: { userId: true },
      });
      const remindedIds = new Set(alreadyReminded.map((row) => row.userId));
      recipients = members.filter((member) => !remindedIds.has(member.userId));
    } else if (members.length > 0 && (options.skipAlreadyNotifiedUsers ||
        (printingJob !== undefined && !options.reminderCopy))) {
      const alreadyNotified = await prisma.notification.findMany({
        where: {
          requestId: request.id,
          type: "NEW_REQUEST_MATCH",
          userId: { in: members.map((m) => m.userId) },
        },
        select: { userId: true },
      });
      const alreadyIds = new Set([
        ...alreadyNotified.map((row) => row.userId), ...(options.alreadyNotifiedUserIds ?? []),
      ]);
      recipients = members.filter((member) => {
        if (alreadyIds.has(member.userId)) return false;
        alreadyIds.add(member.userId);
        return true;
      });
    }

    const notifications = recipients.map((member) => {
      const plan = getPlanDefinition(member.company.planTier);
      const delayed =
        !plan.instantRequestAccess &&
        request.visibleToSuppliersAt &&
        request.visibleToSuppliersAt > now;

      if (options.reminderCopy) {
        return {
          userId: member.userId,
          type: "NEW_REQUEST_MATCH" as const,
          title: delayed
            ? "Acil talep hatırlatması (yakında açılır)"
            : "Acil talep — yeniden iletildi",
          message: delayed
            ? `Acil “${request.title}” talebi firmanızla eşleşti. Bireysel üyelikte ${request.visibleToSuppliersAt!.toLocaleString("tr-TR")} itibarıyla görüntüleyebilirsiniz.`
            : `Acil “${request.title}” talebi (${request.category.name}${
                request.city ? ` · ${request.city}` : ""
              }) firmanızla eşleşti. Henüz teklif bekleniyor — inceleyip teklif verebilirsiniz.`,
          actionUrl: `/panel/talepler/${request.id}`,
          requestId: request.id,
          companyId: member.companyId,
        };
      }

      /**
       * DÜRÜST ETİKET (2026-11-28). "Size uygun" yalnız firmanın kendi
       * kategorisinden gelen talebe söylenir. Olası kategori ve şehir
       * kurtarması kendi adıyla gider; firma neden gördüğünü bilir.
       */
      const matchScore = scored.get(member.companyId)?.score ?? 0;
      if (!delayed && tentativeCategory) {
        return {
          userId: member.userId,
          type: "NEW_REQUEST_MATCH" as const,
          title: "Alanınıza uygun olabilecek yeni talep",
          message: `“${request.title}” talebinin kategorisi kesinleşmedi; ${tentativeCategory.name} alanında olabilir${
            request.city ? ` (${request.city})` : ""
          }. Alanınızdaysa inceleyip teklif verebilirsiniz.`,
          actionUrl: `/panel/talepler/${request.id}`,
          requestId: request.id,
          companyId: member.companyId,
        };
      }
      if (!delayed && matchScore < TENTATIVE_MATCH_SCORE) {
        return {
          userId: member.userId,
          type: "NEW_REQUEST_MATCH" as const,
          title: "Şehrinizde yeni talep",
          message: `“${request.title}” talebi (${request.category.name}${
            request.city ? ` · ${request.city}` : ""
          }) için bu alanda henüz kayıtlı firma yok. Aynı şehirde olduğunuz için gösteriyoruz; ilgi alanınızdaysa inceleyin.`,
          actionUrl: `/panel/talepler/${request.id}`,
          requestId: request.id,
          companyId: member.companyId,
        };
      }
      return {
        userId: member.userId,
        type: "NEW_REQUEST_MATCH" as const,
        title: delayed
          ? "Yeni talep eşleşmesi (yakında açılır)"
          : "Size uygun yeni talep",
        message: delayed
          ? `“${request.title}” talebi firmanızla eşleşti. Bireysel üyelikte ${request.visibleToSuppliersAt!.toLocaleString("tr-TR")} itibarıyla görüntüleyebilirsiniz.`
          : `“${request.title}” talebi (${request.category.name}${
              request.city ? ` · ${request.city}` : ""
            }) firmanızla eşleşti. Teklif vermek için inceleyin.`,
        actionUrl: `/panel/talepler/${request.id}`,
        requestId: request.id,
        companyId: member.companyId,
      };
    });

    failureStage = "write_notifications";
    if (notifications.length > 0) {
      await prisma.notification.createMany({ data: notifications });
    }

    // Talepo currently delivers matches only in the application. Even if a
    // provider is configured independently, no recipient may be contacted.
    const matchEmailDeliveryEnabled = false;
    if (matchEmailDeliveryEnabled && notifications.length > 0) {
      void deliverMatchEmails({
        requestId: request.id,
        notifications,
      });
    }

    logFanoutNotificationsWritten({
      requestId: request.id,
      matchedCompanyCount: matches.length,
      memberCount: members.length,
      recipientCount: recipients.length,
      notificationCount: notifications.length,
      reminderCopy: Boolean(options.reminderCopy),
    });

    if (tentativeCategory) {
      void notifyBuyerTentativeRouting({
        requestId: request.id,
        buyerUserId: request.createdById,
        requestTitle: request.title,
        categoryName: tentativeCategory.name,
        reachedCompanyCount: matches.length,
      });
    }

    await onPublishedDemand(request.id).catch(() => console.warn("[stock] match unavailable"));
    // V2: background opportunity hunter (alert rules, inventory, profile).
    // Non-blocking — queue-ready service boundary.
    void runAutomaticOpportunityHunter(request.id, allowedCompanies).catch((error) => {
      console.error("[distribute] opportunity hunter failed:", error);
    });

    void deliverAlertRuleNotifications(request.id, allowedCompanies).catch((error) => {
      console.error("[distribute] alert notifications failed:", error);
    });

    logFanoutCompleted({
      requestId: request.id,
      matchedCompanyCount: matches.length,
      notifiedUserCount: notifications.length,
      categoryLinkedCount: categoryLinked.length,
      cityOnlyAdded,
      categorySkipped: skipCategoryFanout,
      hasCityInput,
      durationMs: Date.now() - startedAt,
      location,
    });

    return {
      matchedCompanyCount: matches.length,
      notifiedUserCount: notifications.length,
    };
  } catch (error) {
    logFanoutFailed({
      requestId,
      failureStage,
      errorName: safeErrorName(error),
      durationMs: Date.now() - startedAt,
    });
    throw error;
  }
}

/**
 * Silent backfill: score open requests against one company and create missing
 * RequestMatch rows (no notifications — safe to run on explore page load).
 *
 * Slice 2a note: as with the fanout, an unexpected error closes the span with
 * `request.backfill.failed` and the SAME error is re-thrown unchanged.
 */
/**
 * BACKFILL İÇİN DAĞITILABİLİR ŞİRKET DURUMLARI — TEK TANIM (KB-22 Dilim 2).
 *
 * Hem şirket sorgusu hem de olay tetikleyicileri (admin durum değişikliği)
 * bu kümeyi okur; ikinci bir liste tutulmaz. `SUSPENDED`, `DRAFT` ve silinmiş
 * şirketler dışarıdadır ve fail-closed davranır.
 */
export const BACKFILL_ELIGIBLE_COMPANY_STATUSES = [
  "ACTIVE",
  "PENDING_VERIFICATION",
] as const;

/** Backfill'in ihtiyaç duyduğu en dar istemci yüzeyi (KB-22 Dilim 2). */
export type BackfillClient = {
  idempotencyRecord?: PreferenceReader["idempotencyRecord"];
  company: {
    findFirst: (args: unknown) => Promise<{
      id: string;
      city: string | null;
      categories: { categoryId: string }[];
    } | null>;
    findMany: (args: unknown) => Promise<{ id: string }[]>;
  };
  companyMember: { findMany: (args: unknown) => Promise<{ userId: string }[]> };
  request: {
    findMany: (args: unknown) => Promise<
      {
        id: string;
        city: string | null;
        categoryId: string;
        category: { name: string; slug?: string };
        discoveryProjection?: unknown;
        deadlineAt?: Date | null;
        fieldValues?: QuantityField[];
      }[]
    >;
  };
  requestMatch: {
    createMany: (args: unknown) => Promise<{ count: number }>;
  };
};

export type BackfillOptions = {
  /**
   * Yazımı yapacak istemci. Varsayılan tekil Prisma istemcisidir; enjekte
   * edilebilir olması starvation, duplicate ve sızıntı sözleşmesinin GERÇEK
   * BİR VERİTABANI OLMADAN ölçülebilmesi içindir.
   */
  db?: BackfillClient;
};

export async function backfillMatchesForCompany(
  companyId: string,
  options: BackfillOptions = {},
) {
  const db = options.db ?? (prisma as unknown as BackfillClient);
  // Slice 2a telemetry only — this writer was previously invisible.
  const startedAt = Date.now();
  let failureStage: BackfillFailureStage = "load_company";
  logBackfillStarted({ companyId });

  try {
    const company = await db.company.findFirst({
      where: {
        id: companyId,
        deletedAt: null,
        status: { in: [...BACKFILL_ELIGIBLE_COMPANY_STATUSES] },
        ...payingWorkspaceWhere(new Date()),
      },
      select: {
        id: true,
        city: true,
        categories: { select: { categoryId: true } },
      },
    });

    if (!company) {
      logBackfillCompleted({
        companyId,
        outcome: "skipped",
        reason: "company_not_found_or_not_distributable",
        // The candidate query never ran — reported as such, not as "found 0".
        scan: notRunScan("backfill_scan"),
        scoredRowCount: 0,
        createdCount: 0,
        durationMs: Date.now() - startedAt,
      });
      return { created: 0 };
    }

    // Telemetry only — supplier-side province through the guarded boundary.
    const location = safeResolveLocation(company.city);

    const categoryIds = company.categories.map((row) => row.categoryId);
    /* 2026-11-28: geriye dönük eşleştirme de yalnız kategoriyle çalışır; şehir
       tek başına eşleşme sebebi değildir. Sebep adı kapalı listede olduğu için
       korunur, "kategorisi yok" durumunu da kapsar. */
    if (categoryIds.length === 0) {
      logBackfillCompleted({
        companyId,
        outcome: "skipped",
        reason: "company_has_no_category_and_no_city",
        scan: notRunScan("backfill_scan"),
        scoredRowCount: 0,
        createdCount: 0,
        durationMs: Date.now() - startedAt,
        location,
      });
      return { created: 0 };
    }

    failureStage = "load_members";
    const memberUserIds = (
      await db.companyMember.findMany({
        where: { companyId, status: "ACTIVE" },
        select: { userId: true },
      })
    ).map((row) => row.userId);

    /**
     * EKSİK EŞLEŞME YÜKLEMİ — SINIRSIZ `notIn` LİSTESİ YERİNE (KB-22 Dilim 2).
     *
     * Eskiden şirketin BÜTÜN eşleşmeleri ayrı bir sorguyla çekilip
     * `id: { notIn: matchedIds }` olarak geçiriliyordu. Semantik doğruydu ama
     * liste sınırsızdı: çok eşleşmeli bir şirkette sorgu şişerdi. Aynı sonuç
     * ilişki yüklemiyle tek sorguda ve sınırsız liste olmadan elde edilir.
     * Yüklem FAIL-CLOSED'dır: yalnız bu şirket için eşleşmesi OLMAYAN talepler
     * aday olur, böylece her tur kalan gerçekten azalır.
     */
    failureStage = "scan_candidates";
    const loadCandidates = (after?: string) => db.request.findMany({
      ...(after ? { cursor: { id: after }, skip: 1 } : {}),
      where: {
        deletedAt: null,
        status: { in: ["PUBLISHED", "RECEIVING_OFFERS"] },
        ...publicRequestWhere(),
        matches: { none: { companyId } },
        ...(memberUserIds.length
          ? { createdById: { notIn: memberUserIds } }
          : {}),
        categoryId: { in: categoryIds },
      },
      select: {
        id: true,
        city: true,
        categoryId: true,
        category: { select: { name: true, slug: true } },
        deadlineAt: true, discoveryProjection: true,
        fieldValues: quantityFields,
      },
      take: 100,
      /* Deterministik sıra: eşitlikte `id` tamamlayıcıdır (KB-22 Dilim 2). */
      orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
    });

    let candidates = await loadCandidates();
    const candidateScan = executedScan("backfill_scan", candidates.length);
    const preferences = candidates.length && db.idempotencyRecord
      ? await readCompanyPreferences({ idempotencyRecord: db.idempotencyRecord }, [companyId], categoryIds)
      : new Map();

    const rows: {
      requestId: string;
      companyId: string;
      score: number;
      matchReason: string;
    }[] = [];

    // Filtered rows stay unmatched. Page past them so 100 declined jobs
    // cannot permanently starve every older eligible request.
    let cursor: string | undefined;
    while (candidates.length) {
      for (const request of candidates) {
        if (rows.length === 100) break;
        if (!categoryIds.includes(request.categoryId)) continue;
        const preference = preferences.get(preferenceKey(companyId, request.categoryId));
        if (preferenceConflict(preference, request.city, explicitQuantity(request.fieldValues)) ||
            !printingAllowed(readPrintingJob(request), preference)) continue;
        const cityHit = citiesMatch(request.city, company.city);
        const score = cityHit ? 100 : 80;
        const matchReason = cityHit
          ? `Kategori (${request.category.name}) + şehir`
          : `Kategori (${request.category.name})`;

        rows.push({
          requestId: request.id,
          companyId,
          score,
          matchReason,
        });
      }
      const last = candidates.at(-1)?.id;
      if (rows.length === 100 || candidates.length < 100 || !last || last === cursor) break;
      cursor = last;
      candidates = await loadCandidates(cursor);
    }

    if (rows.length === 0) {
      logBackfillCompleted({
        companyId,
        outcome: "skipped",
        reason: "no_backfill_rows",
        scan: candidateScan,
        scoredRowCount: 0,
        createdCount: 0,
        durationMs: Date.now() - startedAt,
        location,
      });
      return { created: 0 };
    }

    failureStage = "write_matches";
    const result = await db.requestMatch.createMany({
      data: rows,
      skipDuplicates: true,
    });

    logBackfillCompleted({
      companyId,
      outcome: "success",
      reason: "rows_written",
      scan: candidateScan,
      scoredRowCount: rows.length,
      createdCount: result.count,
      durationMs: Date.now() - startedAt,
      location,
    });

    return { created: result.count };
  } catch (error) {
    logBackfillFailed({
      companyId,
      failureStage,
      errorName: safeErrorName(error),
      durationMs: Date.now() - startedAt,
    });
    throw error;
  }
}

/**
 * BÜTÜN AKTİF ŞİRKETLER İÇİN RECONCILIATION (KB-22 Dilim 2, 2026-08-28).
 *
 * Backfill eskiden YALNIZ kurumsal kullanıcı `panel/talepler` sayfasını
 * açtığında koşuyordu: paneli hiç açmayan bir şirket eski uygun talepler için
 * hiçbir zaman eşleşme almıyordu. Zamanlanmış tur bu boşluğu kapatır.
 *
 * SIRA DETERMİNİSTİKTİR (`id` artan) ve HER şirket taranır — ilk şirketin
 * batch'i sonrakileri aç bırakmaz. Şirket başına iş zaten "yalnız eksik
 * eşleşme" yüklemiyle sınırlıdır, bu yüzden eşleşmesi tam olan bir şirket tek
 * ucuz sorguya mal olur.
 *
 * Bir şirketin hatası TURU DÜŞÜRMEZ: hatanın kanonik kaydını şirket span'i
 * kendi `catch` bloğunda yazar (`request.backfill.failed`, gerçek aşamasıyla),
 * tarama sonraki şirketle devam eder ve tur düşen şirket sayısını döndürür.
 */
export async function backfillMatchesForAllCompanies(
  options: BackfillOptions = {},
): Promise<{ companies: number; created: number; failed: number }> {
  const db = options.db ?? (prisma as unknown as BackfillClient);

  const companies = await db.company.findMany({
    where: {
      deletedAt: null,
      status: { in: [...BACKFILL_ELIGIBLE_COMPANY_STATUSES] },
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });

  let created = 0;
  let failed = 0;
  for (const company of companies) {
    try {
      const result = await backfillMatchesForCompany(company.id, { db });
      created += result.created;
    } catch {
      /**
       * AYNI HATA İKİNCİ KEZ KAYDEDİLMEZ (2026-09-15).
       *
       * Olculen kusur: `backfillMatchesForCompany` kendi `catch` blogunda
       * `request.backfill.failed` olayini GERCEK asamasiyla zaten yaziyor ve
       * hatayi yeniden firlatiyor. Bu dongu ayni hatayi bir kez daha yaziyordu
       * ve `failureStage` degerini sabit `"scan_candidates"` diye TAHMIN
       * ediyordu: `load_company` asamasinda dusen bir sirket ikinci kayitta
       * taramada dusmus gibi gorunuyordu. Iki sonuc birden bozuluyordu — span
       * sozlesmesi (`started` = `completed` + `failed`) tek sirket icin 1'e 2
       * kiriliyordu, ve hata asamasi dagilimi yanlis sayiliyordu.
       *
       * SIRKET BASINA OLAY YAZILMAZ. Tur, kendi sayisini dondurur; hatanin
       * kanonik kaydi sirket span'inin icindedir.
       */
      failed += 1;
    }
  }

  return { companies: companies.length, created, failed };
}

/**
 * Live count for AI panel — category companies + same-city fallback.
 *
 * Slice 2a note: failure reuses the canonical `request.fanout.estimated` event
 * with `outcome: "failure"` rather than introducing a new event name, and the
 * SAME error is re-thrown.
 */
export async function countMatchingCompanies(input: {
  categorySlug: string;
  printingJob?: PrintJob;
  city?: string | null;
  quantity?: string | null;
  excludeUserId?: string | null;
}) {
  // Slice 2a telemetry only — never read by the estimate below.
  const startedAt = Date.now();
  let failureStage: EstimateFailureStage = "load_category";
  let categoryResolved = false;
  let cityScan: ScanTelemetry = notRunScan("estimate_city_scan");
  const location = safeResolveLocation(input.city);

  try {
    const category = await prisma.category.findUnique({
      where: { slug: input.categorySlug, isActive: true },
      select: { id: true },
    });

    failureStage = "load_exclusions";
    const excludeCompanyIds = input.excludeUserId
      ? (
          await prisma.companyMember.findMany({
            where: { userId: input.excludeUserId, status: "ACTIVE" },
            select: { companyId: true },
          })
        ).map((row) => row.companyId)
      : [];

    if (!category) {
      logFanoutEstimated({
        outcome: "success",
        categoryResolved: false,
        byCategory: 0,
        byCity: 0,
        estimatedCompanyCount: 0,
        // The city query is unreachable without a category — never ran.
        scan: cityScan,
        durationMs: Date.now() - startedAt,
        location,
      });
      return { estimatedCompanyCount: 0, byCategory: 0, byCity: 0 };
    }

    categoryResolved = true;

    failureStage = "count_category";
    const now = new Date();
    const linked = await prisma.company.findMany({
      where: {
        status: "ACTIVE",
        deletedAt: null,
        id: excludeCompanyIds.length ? { notIn: excludeCompanyIds } : undefined,
        categories: { some: { categoryId: category.id } },
        ...payingWorkspaceWhere(now),
      },
      orderBy: { createdAt: "asc" },
      take: 5000,
      select: { id: true },
    });
    const preferences = await readCompanyPreferences(prisma, linked.map(c => c.id), [category.id]);
    const byCategory = linked.filter(company => {
      const preference = preferences.get(preferenceKey(company.id, category.id));
      return !preferenceConflict(preference, input.city ?? null, input.quantity ?? null) &&
        printingAllowed(input.printingJob, preference);
    }).length;

    let byCity = 0;
    const city = normalizeCity(input.city);
    /* Şehir yalnız kurtarmadır: kategoride firma varsa şehir sayılmaz. */
    // An opt-out is not a trigger for a wider city fallback.
    if (!input.printingJob && city && linked.length === 0 && !isSystemCategorySlug(input.categorySlug)) {
      failureStage = "scan_city";
      const cityCandidates = await prisma.company.findMany({
        where: {
          status: "ACTIVE",
          deletedAt: null,
          city: { not: null },
          id: excludeCompanyIds.length ? { notIn: excludeCompanyIds } : undefined,
          categories: { none: { categoryId: category.id } },
          ...payingWorkspaceWhere(now),
        },
        select: { city: true },
        take: 300,
      });

      cityScan = executedScan("estimate_city_scan", cityCandidates.length);

      byCity = Math.min(40, cityCandidates.filter((c) => citiesMatch(input.city, c.city)).length);
    }

    logFanoutEstimated({
      outcome: "success",
      categoryResolved: true,
      categorySlug: input.categorySlug,
      byCategory,
      byCity,
      estimatedCompanyCount: byCategory + byCity,
      scan: cityScan,
      durationMs: Date.now() - startedAt,
      location,
    });

    return {
      estimatedCompanyCount: byCategory + byCity,
      byCategory,
      byCity,
    };
  } catch (error) {
    logFanoutEstimated({
      outcome: "failure",
      categoryResolved,
      categorySlug: input.categorySlug,
      byCategory: 0,
      byCity: 0,
      estimatedCompanyCount: 0,
      scan: cityScan,
      durationMs: Date.now() - startedAt,
      location,
      failureStage,
      errorName: safeErrorName(error),
    });
    throw error;
  }
}
