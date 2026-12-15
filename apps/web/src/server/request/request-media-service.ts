/**
 * TALEP GÖRSELİ — GERÇEK BAĞLAMA.
 *
 * Kurallar request-media-core içindedir; bu dosya onları veritabanına,
 * denetime ve üyelik kilidine bağlar. Bayt veritabanında, satırın kendi
 * kolonunda saklanır (gerekçe aşağıda, `writeFile`).
 */
import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import { REQUEST_MEDIA_LIMIT_MESSAGE, REQUEST_MEDIA_MAX_COUNT } from "@/lib/request/request-media";
import { randomBytes } from "node:crypto";

import { hasAdminPermission, type PlatformRole } from "@/lib/auth/platform-admin";
import { canAccessRequest } from "@/lib/membership/assert-entitlement";
import { getCompanyContextOptions } from "@/lib/membership/company-context";
import { resolveEntitlements } from "@/lib/membership/resolve-entitlements";
import { prisma } from "@/lib/prisma";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { moderateMessageImage } from "@/server/message/moderate-message-image";
import {
  buildOfferMediaStorageKey,
  deleteOfferMediaFile,
  readOfferMediaFile,
} from "@/server/offer/offer-media-store";
import { publicRequestExpiryFilter } from "@/server/request/public-visibility";

import {
  createRequestMediaService,
  type RequestMediaDeps,
  type RequestMediaRow,
} from "./request-media-core";

/** Liste sorgusu baytı taşıyan `storageKey` kolonunu OKUMAZ. */
const MEDIA_SELECT = {
  id: true,
  requestId: true,
  mimeType: true,
  byteLength: true,
  sortOrder: true,
  isCover: true,
} as const;

const mimeForKey = (storageKey: string) =>
  storageKey.endsWith(".png") ? "image/png" : storageKey.endsWith(".webp") ? "image/webp" : "image/jpeg";

const deps: RequestMediaDeps = {
  async loadRequest(requestId) {
    const request = await prisma.request.findFirst({
      where: { id: requestId, deletedAt: null },
      select: {
        id: true,
        createdById: true,
        status: true,
        title: true,
        city: true,
        coverImageUrl: true,
        visibleToSuppliersAt: true,
        category: { select: { name: true } },
      },
    });
    if (!request) return null;
    /* panel/talepler/[id] sayfasının önizleme süzgeciyle birebir aynı koşul. */
    const listed = await prisma.request.count({
      where: {
        id: request.id,
        deletedAt: null,
        isModerationHidden: false,
        categoryPausedAt: null,
        category: { isActive: true },
        AND: [publicRequestExpiryFilter()],
        /* REQUEST_MEDIA_LISTED_STATUSES ile aynı liste; Prisma enum tipi için yazıyla durur. */
        status: { in: ["PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED", "IN_PROGRESS"] },
      },
    });
    return {
      id: request.id,
      createdById: request.createdById,
      status: request.status,
      title: request.title,
      categoryName: request.category.name,
      city: request.city ?? null,
      coverImageUrl: request.coverImageUrl,
      visibleToSuppliersAt: request.visibleToSuppliersAt,
      listed: listed > 0,
    };
  },
  assertUserCanAct,
  async isAdmin(userId) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { platformRole: true } });
    return Boolean(user && hasAdminPermission(user.platformRole as PlatformRole, "requests.view"));
  },
  async canAccessDetails(userId, request) {
    const entitlements = await resolveEntitlements(userId, await getCompanyContextOptions());
    return canAccessRequest(entitlements, { visibleToSuppliersAt: request.visibleToSuppliersAt });
  },
  async listMedia(requestId) {
    return prisma.requestMedia.findMany({
      where: { requestId },
      orderBy: { sortOrder: "asc" },
      select: MEDIA_SELECT,
    });
  },
  async findMedia(requestId, mediaId) {
    return prisma.requestMedia.findFirst({
      where: { id: mediaId, requestId },
      select: { ...MEDIA_SELECT, storageKey: true },
    });
  },
  async createMedia(row) {
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "Request" WHERE "id" = ${row.requestId} FOR UPDATE`;
      if (await tx.requestMedia.count({ where: { requestId: row.requestId } }) >= REQUEST_MEDIA_MAX_COUNT) {
        throw new DomainError({ code: DomainErrorCode.VALIDATION_FAILED, userMessage: REQUEST_MEDIA_LIMIT_MESSAGE });
      }
      await tx.requestMedia.create({ data: row });
    });
  },
  async deleteMedia(mediaId) {
    await prisma.requestMedia.delete({ where: { id: mediaId } });
  },
  async writeCover(requestId, mediaId, coverImageUrl) {
    await prisma.$transaction([
      prisma.requestMedia.updateMany({ where: { requestId, isCover: true }, data: { isCover: false } }),
      ...(mediaId
        ? [prisma.requestMedia.updateMany({ where: { id: mediaId, requestId }, data: { isCover: true } })]
        : []),
      prisma.request.update({ where: { id: requestId }, data: { coverImageUrl } }),
    ]);
  },
  buildStorageKey: buildOfferMediaStorageKey,
  /**
   * TALEP GÖRSELİ VERİTABANINDA SAKLANIR. Teklif fotoğrafları canlıda sunucu
   * diskinde duruyor (ölçüldü, 2026-12-13: OfferMedia satırlarının hepsi dosya
   * anahtarı). Barındırmanın her yayında o klasörü koruduğu doğrulanamadı;
   * talep görseli firmaların önüne çıkan içeriktir ve bir yayında sessizce
   * kaybolması kabul edilemez. Bu yüzden ortam kipine bakılmaz: bayt, mesaj
   * görsellerinde olduğu gibi `data:` adresi olarak satırın kendi kolonunda
   * taşınır. Okuma ve silme ortak depodan geçer; o depo `data:` anahtarını
   * zaten çözer. Anahtar biçimi yine doğrulanır.
   */
  async writeFile(storageKey, bytes) {
    return `data:${mimeForKey(storageKey)};base64,${bytes.toString("base64")}`;
  },
  readFile: readOfferMediaFile,
  deleteFile: deleteOfferMediaFile,
  async moderate(dataUrl, context) {
    /* Talep görseli firmaların önüne çıkar: iletişim bilgisi de sorulur. */
    const result = await moderateMessageImage(dataUrl, {
      ...context,
      screenContactInfo: true,
      usageFeature: "request_image_check",
    });
    if (result.ok) return { ok: true };
    /* Denetimin hazır cümleleri mesaj içindir ("mesaj olarak iletilmedi"); talep görseli kendi cümlesini taşır. */
    const message =
      result.reason === "obscene"
        ? "Görsel uygun bulunmadı (müstehcen veya sakıncalı içerik). Talebe eklenmedi."
        : result.reason === "irrelevant"
          ? "Görsel taleple ilgili görünmüyor. Lütfen aradığınız ürüne benzeyen bir görsel ekleyin."
          : result.message;
    return { ok: false, reason: result.reason, message };
  },
  newMediaId: () => `rm_${randomBytes(12).toString("hex")}`,
};

const service = createRequestMediaService(deps);

export const attachRequestMedia = service.attach;
export const listRequestMedia = service.list;
export const setRequestMediaCover = service.setCover;
export const removeRequestMedia = service.remove;
export const readRequestMediaBytes = service.read;

/**
 * SAYFA İÇİN GÖRSEL LİSTESİ. Yetkiyi ÇAĞIRAN sayfa verir: talep detayını zaten
 * yetki süzgecinden geçirmiş olan sunucu bileşenleri kullanır; bir rota
 * doğrudan çağırmaz.
 *
 * Okuma hatası sayfayı düşürmez. RequestMedia tablosu yeni bir tablodur; kod
 * migration'dan önce yayına çıkarsa sorgu hata verir. O durumda talep sayfası
 * görselsiz açılır, kapanmaz.
 */
export async function listRequestMediaForDisplay(requestId: string): Promise<Array<{ id: string; isCover: boolean }>> {
  try {
    return await prisma.requestMedia.findMany({
      where: { requestId },
      orderBy: { sortOrder: "asc" },
      select: { id: true, isCover: true },
    });
  } catch (error) {
    console.warn(`[request-media] görsel listesi okunamadı (${error instanceof Error ? error.name : "bilinmeyen hata"})`);
    return [];
  }
}

export type { RequestMediaRow };
