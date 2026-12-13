/**
 * TALEP GÖRSELİ — TARAYICI TARAFI (kurucu, 2026-12-13).
 *
 * Talep yayınlanmadan önce veritabanında bir talep satırı yoktur; bu yüzden
 * kişinin seçtiği görseller tarayıcıda bekler ve talep yayınlanınca sırayla
 * yüklenir. Görsel yayın kapısı değildir: bir görsel reddedilse de talep
 * yayında kalır, kişiye hangisinin neden yüklenmediği söylenir.
 *
 * Sunucu 660.000 bayttan büyük görseli kabul etmez (denetimin adres sınırı,
 * bkz. request-media.ts); görsel burada o sınıra sıkıştırılır.
 */
import { compressImageToDataUrl } from "@/lib/media/compress-image";
import {
  REQUEST_MEDIA_CLIENT_MAX_BYTES,
  REQUEST_MEDIA_MAX_BYTES,
} from "@/lib/request/request-media";

export type PendingRequestPhoto = {
  localId: string;
  file: File;
  previewUrl: string;
  name: string;
};

export type RequestMediaUploadResult = {
  uploaded: number;
  failed: Array<{ name: string; message: string }>;
  /** Talep fotosu seçilmişti ve sunucuda işaretlendi. */
  coverSet: boolean;
};

export const REQUEST_MEDIA_TYPE_MESSAGE =
  "Yalnızca JPEG, PNG veya WebP görseli eklenebilir.";
export const REQUEST_MEDIA_CLIENT_SIZE_MESSAGE = "Görsel en fazla 8 MB olabilir.";

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Base64 adres uzunluğu bayt sınırının 4/3 katıdır; küçük bir pay bırakılır. */
export const REQUEST_MEDIA_COMPRESSED_DATA_URL_MAX_CHARS = Math.floor((REQUEST_MEDIA_MAX_BYTES * 4) / 3) - 2_000;

function dataUrlToJpegFile(dataUrl: string, name: string): File {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) throw new Error("Görsel hazırlanamadı.");
  const binary = atob(match[1]!.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const base = name.replace(/\.[^.]+$/, "") || "gorsel";
  return new File([bytes], `${base}.jpg`, { type: "image/jpeg" });
}

/** Seçilen dosyayı sunucunun kabul edeceği türe ve boyuta getirir. */
export async function prepareRequestPhoto(file: File): Promise<File> {
  if (!ALLOWED.has(file.type)) throw new Error(REQUEST_MEDIA_TYPE_MESSAGE);
  if (file.size > REQUEST_MEDIA_CLIENT_MAX_BYTES) throw new Error(REQUEST_MEDIA_CLIENT_SIZE_MESSAGE);
  if (file.size <= REQUEST_MEDIA_MAX_BYTES) return file;
  const dataUrl = await compressImageToDataUrl(file, {
    maxWidth: 1600,
    maxHeight: 1600,
    quality: 0.82,
    maxBytes: REQUEST_MEDIA_COMPRESSED_DATA_URL_MAX_CHARS,
  });
  return dataUrlToJpegFile(dataUrl, file.name);
}

async function readMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    return typeof body.message === "string" && body.message.trim() ? body.message : fallback;
  } catch {
    return fallback;
  }
}

/** Tek görseli yükler; sunucudaki kimliğini döndürür. */
export async function uploadRequestPhoto(requestId: string, file: File): Promise<{ id: string; src: string }> {
  const form = new FormData();
  form.set("file", file);
  const response = await fetch(`/api/requests/${encodeURIComponent(requestId)}/media`, { method: "POST", body: form });
  if (!response.ok) throw new Error(await readMessage(response, "Görsel yüklenemedi."));
  const body = (await response.json()) as { media?: { id?: string; src?: string } };
  if (!body.media?.id || !body.media.src) throw new Error("Görsel yüklenemedi.");
  return { id: body.media.id, src: body.media.src };
}

export async function setRequestPhotoCover(requestId: string, mediaId: string, cover: boolean): Promise<void> {
  const response = await fetch(
    `/api/requests/${encodeURIComponent(requestId)}/media/${encodeURIComponent(mediaId)}`,
    { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cover }) },
  );
  if (!response.ok) throw new Error(await readMessage(response, "Talep fotosu değiştirilemedi."));
}

export async function deleteRequestPhoto(requestId: string, mediaId: string): Promise<void> {
  const response = await fetch(
    `/api/requests/${encodeURIComponent(requestId)}/media/${encodeURIComponent(mediaId)}`,
    { method: "DELETE" },
  );
  if (!response.ok) throw new Error(await readMessage(response, "Görsel silinemedi."));
}

/**
 * Yayından sonra bekleyen görselleri sırayla yükler. Biri reddedilirse
 * kalanlar yine denenir; talep fotosu yalnız kendi görseli yüklendiyse
 * işaretlenir.
 */
export async function uploadPendingRequestPhotos(
  requestId: string,
  photos: readonly PendingRequestPhoto[],
  coverLocalId: string | null,
  onProgress?: (done: number, total: number) => void,
): Promise<RequestMediaUploadResult> {
  const result: RequestMediaUploadResult = { uploaded: 0, failed: [], coverSet: false };
  let done = 0;
  for (const photo of photos) {
    try {
      const media = await uploadRequestPhoto(requestId, photo.file);
      result.uploaded += 1;
      if (photo.localId === coverLocalId) {
        try {
          await setRequestPhotoCover(requestId, media.id, true);
          result.coverSet = true;
        } catch (error) {
          result.failed.push({
            name: photo.name,
            message: error instanceof Error ? error.message : "Talep fotosu değiştirilemedi.",
          });
        }
      }
    } catch (error) {
      result.failed.push({
        name: photo.name,
        message: error instanceof Error ? error.message : "Görsel yüklenemedi.",
      });
    }
    done += 1;
    onProgress?.(done, photos.length);
  }
  return result;
}
