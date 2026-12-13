/**
 * TALEBE ÖRNEK GÖRSEL VE TALEP FOTOSU (kurucu, 2026-12-13).
 *
 * "İnsanlar taleplerinde örnek görsel yüklemek isterlerse yüklesinler.
 * İsterlerse onu talep fotosu da yapabilsinler."
 *
 * Alıcı talebine en fazla beş örnek görsel ekler; birini talep fotosu
 * (kapak) yapabilir. Görsel isteğe bağlıdır, yayın kapısı değildir.
 *
 * BAYT SINIRI. Talep görseli firmaların önüne çıkar, bu yüzden her görsel
 * denetimden geçer (moderate-message-image, fail-closed). Denetim görseli
 * `data:` adresi olarak okur ve o adresi 900.000 karakterle sınırlar
 * (MESSAGE_IMAGE_DATA_URL_MAX_CHARS). Base64 her 3 baytı 4 karaktere çevirir;
 * 900.000 karakter yaklaşık 675.000 bayt eder. Sınır bunun altında tutulur ki
 * sunucunun kabul ettiği her görsel denetime de sığsın. Arayüz görseli
 * yüklemeden önce bu sınıra sıkıştırır.
 */
export const REQUEST_MEDIA_MAX_COUNT = 5;

export const REQUEST_MEDIA_MAX_BYTES = 660_000;

/** Sıkıştırmadan önce tarayıcıda kabul edilen en büyük dosya. */
export const REQUEST_MEDIA_CLIENT_MAX_BYTES = 8_000_000;

/** Sahibi bu durumlarda görsel ekler, siler, kapağı değiştirir. */
export const REQUEST_MEDIA_WRITABLE_STATUSES: readonly string[] = [
  "DRAFT",
  "PENDING_REVIEW",
  "PUBLISHED",
  "RECEIVING_OFFERS",
];

/** Talep detay sayfasının başkalarına açık olduğu durumlar (panel/talepler/[id]). */
export const REQUEST_MEDIA_LISTED_STATUSES: readonly string[] = [
  "PUBLISHED",
  "RECEIVING_OFFERS",
  "OFFER_SELECTED",
  "IN_PROGRESS",
];

export const REQUEST_MEDIA_LIMIT_MESSAGE = "Talebe en fazla 5 görsel eklenebilir.";
export const REQUEST_MEDIA_SIZE_MESSAGE = "Görsel çok büyük. Lütfen daha küçük bir görsel yükleyin.";
export const REQUEST_MEDIA_NOT_FOUND_MESSAGE = "Görsel bulunamadı.";
export const REQUEST_MEDIA_FORBIDDEN_WRITE_MESSAGE = "Bu talebe yalnızca talebi yazan kişi görsel ekleyebilir.";
export const REQUEST_MEDIA_FORBIDDEN_READ_MESSAGE = "Bu görsele erişim yetkiniz yok.";
export const REQUEST_MEDIA_LOCKED_MESSAGE = "Bu talep artık değiştirilemediği için görselleri de değiştirilemez.";
export const REQUEST_MEDIA_COPY = "Aklınızdaki ürüne benzeyen en fazla 5 görsel ekleyebilirsiniz. Birini talep fotosu yapabilirsiniz.";

export function requestMediaSrc(requestId: string, mediaId: string): string {
  return `/api/requests/${requestId}/media/${mediaId}`;
}

/** Bir kapak adresi bu talebin yüklenmiş görsellerinden birine mi ait? */
export function isRequestMediaCoverUrl(requestId: string, coverImageUrl: string | null | undefined): boolean {
  return Boolean(coverImageUrl && coverImageUrl.startsWith(`/api/requests/${requestId}/media/`));
}
