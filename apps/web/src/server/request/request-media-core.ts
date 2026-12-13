/**
 * TALEP GÖRSELİ — KURALLAR (kurucu, 2026-12-13).
 *
 * Bu dosya veritabanını, diski ve denetim sağlayıcısını tanımaz; hepsi
 * bağımlılık olarak verilir. Böylece yetki, sınır, kapak ve denetim kuralları
 * gerçek veritabanı ve ücretli model çağrısı olmadan sınanır
 * (verify-request-media-v1). Gerçek bağlama request-media-service içindedir.
 *
 * YETKİ SÖZLEŞMESİ
 *  Yazma (ekle, sil, kapak yap): yalnız talebin sahibi; talep hâlâ
 *  değiştirilebilir durumdayken; hesabı kısıtlı olmayan kullanıcı.
 *  Okuma:
 *   - sahibi kendi görsellerini her zaman görür;
 *   - yönetici denetim için görür;
 *   - başkası yalnız talep başkalarına açıkken görür (detay sayfasıyla aynı
 *     süzgeç: silinmemiş, gizlenmemiş, kategorisi açık, süresi dolmamış,
 *     yayında). KAPAK bu kadarla açılır, çünkü kilitli önizleme bugün de
 *     başlığı ve kapağı gösteriyor. Kapak olmayan örnek görsel talebin
 *     DETAYIDIR: erken erişim kilidi (canAccessRequest) kapalıysa açılmaz.
 *  Görsel erişimi talep detayının görünürlüğünden geniş olamaz.
 *
 * DENETİM fail-closed'dur: karar alınamazsa görsel kaydedilmez.
 */
import { validateImageBuffer, type AllowedImageMime } from "@/lib/media/image-validation";
import { DomainError, DomainErrorCode } from "@/lib/observability/errors";
import {
  REQUEST_MEDIA_FORBIDDEN_READ_MESSAGE,
  REQUEST_MEDIA_FORBIDDEN_WRITE_MESSAGE,
  REQUEST_MEDIA_LIMIT_MESSAGE,
  REQUEST_MEDIA_LOCKED_MESSAGE,
  REQUEST_MEDIA_MAX_BYTES,
  REQUEST_MEDIA_MAX_COUNT,
  REQUEST_MEDIA_NOT_FOUND_MESSAGE,
  REQUEST_MEDIA_SIZE_MESSAGE,
  REQUEST_MEDIA_WRITABLE_STATUSES,
  requestMediaSrc,
} from "@/lib/request/request-media";

export type RequestMediaRequestRow = {
  id: string;
  createdById: string;
  status: string;
  title: string;
  categoryName: string | null;
  city: string | null;
  coverImageUrl: string | null;
  visibleToSuppliersAt: Date | null;
  /** Detay sayfasının başkalarına açık saydığı talep mi (depo aynı süzgeçle hesaplar). */
  listed: boolean;
};

/** Liste satırı. Baytı taşıyan `storageKey` listede OKUNMAZ: görsel veritabanında durur ve satır büyüktür. */
export type RequestMediaRow = {
  id: string;
  requestId: string;
  mimeType: string;
  byteLength: number;
  sortOrder: number;
  isCover: boolean;
};

/** Tek görsel; baytın anahtarıyla birlikte. */
export type RequestMediaStoredRow = RequestMediaRow & { storageKey: string };

export type RequestMediaModeration =
  | { ok: true }
  | { ok: false; reason: "invalid" | "obscene" | "irrelevant" | "contact" | "unavailable"; message: string };

export type RequestMediaDeps = {
  /** Silinmiş talep için null döner. */
  loadRequest(requestId: string): Promise<RequestMediaRequestRow | null>;
  /** Kısıtlı hesapta hata fırlatır. */
  assertUserCanAct(userId: string): Promise<void>;
  isAdmin(userId: string): Promise<boolean>;
  /** Erken erişim kilidi: bu kullanıcı talebin detayını görebilir mi. */
  canAccessDetails(userId: string, request: RequestMediaRequestRow): Promise<boolean>;
  listMedia(requestId: string): Promise<RequestMediaRow[]>;
  findMedia(requestId: string, mediaId: string): Promise<RequestMediaStoredRow | null>;
  createMedia(row: RequestMediaStoredRow & { originalName: string | null }): Promise<void>;
  deleteMedia(mediaId: string): Promise<void>;
  /**
   * Tek işlemde: talebin bütün görsellerinde kapak işaretini kaldırır,
   * `mediaId` verilmişse yalnız onu işaretler ve talebin kapak adresini yazar.
   */
  writeCover(requestId: string, mediaId: string | null, coverImageUrl: string | null): Promise<void>;
  buildStorageKey(requestId: string, mediaId: string, mime: AllowedImageMime): string;
  writeFile(storageKey: string, bytes: Buffer): Promise<string>;
  readFile(storageKey: string): Promise<Buffer>;
  deleteFile(storageKey: string): Promise<void>;
  moderate(
    dataUrl: string,
    context: { requestTitle: string; categoryName: string | null; city: string | null; fileName: string | null },
  ): Promise<RequestMediaModeration>;
  newMediaId(): string;
};

export type RequestMediaView = {
  id: string;
  mimeType: string;
  byteLength: number;
  sortOrder: number;
  isCover: boolean;
  src: string;
};

function notFound(): DomainError {
  return new DomainError({ code: DomainErrorCode.REQUEST_NOT_FOUND, userMessage: REQUEST_MEDIA_NOT_FOUND_MESSAGE });
}

function invalid(userMessage: string): DomainError {
  return new DomainError({ code: DomainErrorCode.VALIDATION_FAILED, userMessage });
}

function sanitizeOriginalName(name: string | null | undefined): string | null {
  if (!name) return null;
  const base = name.split(/[/\\]/).pop()?.trim() ?? "";
  return base ? base.slice(0, 120) : null;
}

const toView = (row: RequestMediaRow): RequestMediaView => ({
  id: row.id,
  mimeType: row.mimeType,
  byteLength: row.byteLength,
  sortOrder: row.sortOrder,
  isCover: row.isCover,
  src: requestMediaSrc(row.requestId, row.id),
});

export function createRequestMediaService(deps: RequestMediaDeps) {
  /** Yazma kapısı: sahiplik, hesap kısıtı ve talebin durumu. */
  async function loadForWrite(userId: string, requestId: string): Promise<RequestMediaRequestRow> {
    const request = await deps.loadRequest(requestId);
    /* Başkasının talebi ile olmayan talep aynı cevabı alır: varlık sızdırılmaz. */
    if (!request || request.createdById !== userId) {
      throw new DomainError({ code: DomainErrorCode.FORBIDDEN, userMessage: REQUEST_MEDIA_FORBIDDEN_WRITE_MESSAGE });
    }
    await deps.assertUserCanAct(userId);
    if (!REQUEST_MEDIA_WRITABLE_STATUSES.includes(request.status)) {
      throw invalid(REQUEST_MEDIA_LOCKED_MESSAGE);
    }
    return request;
  }

  async function attach(
    userId: string,
    requestId: string,
    input: { bytes: Buffer; claimedMime?: string | null; originalName?: string | null },
  ): Promise<RequestMediaView> {
    const request = await loadForWrite(userId, requestId);

    if (input.bytes.byteLength > REQUEST_MEDIA_MAX_BYTES) throw invalid(REQUEST_MEDIA_SIZE_MESSAGE);
    let validated: { mimeType: AllowedImageMime; byteLength: number };
    try {
      validated = validateImageBuffer(input.bytes, {
        claimedMime: input.claimedMime,
        originalName: input.originalName,
        maxBytes: REQUEST_MEDIA_MAX_BYTES,
      });
    } catch (error) {
      throw invalid(error instanceof Error ? error.message : "Görsel geçersiz.");
    }

    const existing = await deps.listMedia(request.id);
    if (existing.length >= REQUEST_MEDIA_MAX_COUNT) throw invalid(REQUEST_MEDIA_LIMIT_MESSAGE);

    const originalName = sanitizeOriginalName(input.originalName);
    /* Denetim kayıttan ÖNCE koşar; karar alınamazsa hiçbir şey saklanmaz. */
    const moderation = await deps.moderate(
      `data:${validated.mimeType};base64,${input.bytes.toString("base64")}`,
      { requestTitle: request.title, categoryName: request.categoryName, city: request.city, fileName: originalName },
    );
    if (!moderation.ok) {
      if (moderation.reason === "unavailable") {
        throw new DomainError({ code: DomainErrorCode.PROVIDER_UNAVAILABLE, userMessage: moderation.message });
      }
      throw invalid(moderation.message);
    }

    const mediaId = deps.newMediaId();
    const storageKey = await deps.writeFile(
      deps.buildStorageKey(request.id, mediaId, validated.mimeType),
      input.bytes,
    );
    const row: RequestMediaStoredRow = {
      id: mediaId,
      requestId: request.id,
      storageKey,
      mimeType: validated.mimeType,
      byteLength: validated.byteLength,
      sortOrder: existing.reduce((max, item) => Math.max(max, item.sortOrder + 1), 0),
      isCover: false,
    };
    try {
      await deps.createMedia({ ...row, originalName });
    } catch (error) {
      await deps.deleteFile(storageKey);
      throw error;
    }
    return toView(row);
  }

  /** Sahibin kendi görsel listesi. */
  async function list(userId: string, requestId: string): Promise<RequestMediaView[]> {
    const request = await deps.loadRequest(requestId);
    if (!request || request.createdById !== userId) {
      throw new DomainError({ code: DomainErrorCode.FORBIDDEN, userMessage: REQUEST_MEDIA_FORBIDDEN_READ_MESSAGE });
    }
    return (await deps.listMedia(request.id)).map(toView);
  }

  /** `mediaId` kapak olur; `null` kapağı kaldırır ve kategori görseline döner. */
  async function setCover(userId: string, requestId: string, mediaId: string | null): Promise<{ coverImageUrl: string | null }> {
    const request = await loadForWrite(userId, requestId);
    if (mediaId === null) {
      await deps.writeCover(request.id, null, null);
      return { coverImageUrl: null };
    }
    const media = await deps.findMedia(request.id, mediaId);
    if (!media) throw notFound();
    const coverImageUrl = requestMediaSrc(request.id, media.id);
    await deps.writeCover(request.id, media.id, coverImageUrl);
    return { coverImageUrl };
  }

  async function remove(userId: string, requestId: string, mediaId: string): Promise<void> {
    const request = await loadForWrite(userId, requestId);
    const media = await deps.findMedia(request.id, mediaId);
    if (!media) throw notFound();
    /* Silinen görsel kapaksa talep kapaksız kalır; ölü adres bırakılmaz. */
    if (media.isCover) await deps.writeCover(request.id, null, null);
    await deps.deleteMedia(media.id);
    await deps.deleteFile(media.storageKey);
  }

  async function read(
    userId: string,
    requestId: string,
    mediaId: string,
  ): Promise<{ bytes: Buffer; mimeType: AllowedImageMime; byteLength: number }> {
    const request = await deps.loadRequest(requestId);
    const denied = () =>
      new DomainError({ code: DomainErrorCode.FORBIDDEN, userMessage: REQUEST_MEDIA_FORBIDDEN_READ_MESSAGE });
    if (!request) throw denied();
    const media = await deps.findMedia(request.id, mediaId);
    const owner = request.createdById === userId;
    if (!owner && !(await deps.isAdmin(userId))) {
      if (!request.listed) throw denied();
      /* Olmayan görsel ile yetkisiz görsel aynı cevabı alır. */
      if (!media) throw denied();
      if (!media.isCover && !(await deps.canAccessDetails(userId, request))) throw denied();
    }
    if (!media) throw notFound();
    const bytes = await deps.readFile(media.storageKey);
    return { bytes, mimeType: media.mimeType as AllowedImageMime, byteLength: media.byteLength };
  }

  return { attach, list, setCover, remove, read };
}

export type RequestMediaService = ReturnType<typeof createRequestMediaService>;
