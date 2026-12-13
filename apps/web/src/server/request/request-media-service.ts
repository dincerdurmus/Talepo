/**
 * TALEP GÖRSELİ — GERÇEK BAĞLAMA.
 *
 * Kurallar request-media-core içindedir; bu dosya onları veritabanına, özel
 * depoya, denetime ve üyelik kilidine bağlar. Bayt, teklif fotoğraflarıyla
 * aynı depoda saklanır (offer-media-store): anahtar `<talepId>/<görselId>.<uzantı>`
 * biçimindedir ve kip (`fs` ya da `inline`) aynı ortam değişkeninden okunur.
 */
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
  writeOfferMediaFile,
} from "@/server/offer/offer-media-store";
import { publicRequestExpiryFilter } from "@/server/request/public-visibility";

import {
  createRequestMediaService,
  type RequestMediaDeps,
  type RequestMediaRow,
} from "./request-media-core";

const MEDIA_SELECT = {
  id: true,
  requestId: true,
  storageKey: true,
  mimeType: true,
  byteLength: true,
  sortOrder: true,
  isCover: true,
} as const;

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
    return prisma.requestMedia.findFirst({ where: { id: mediaId, requestId }, select: MEDIA_SELECT });
  },
  async createMedia(row) {
    await prisma.requestMedia.create({ data: row });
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
  writeFile: writeOfferMediaFile,
  readFile: readOfferMediaFile,
  deleteFile: deleteOfferMediaFile,
  async moderate(dataUrl, context) {
    const result = await moderateMessageImage(dataUrl, context);
    return result.ok ? { ok: true } : { ok: false, reason: result.reason, message: result.message };
  },
  newMediaId: () => `rm_${randomBytes(12).toString("hex")}`,
};

const service = createRequestMediaService(deps);

export const attachRequestMedia = service.attach;
export const listRequestMedia = service.list;
export const setRequestMediaCover = service.setCover;
export const removeRequestMedia = service.remove;
export const readRequestMediaBytes = service.read;

export type { RequestMediaRow };
