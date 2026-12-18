/**
 * YAYIN SONRASI DURUM METNİ — TEK KAYNAK (D-0032, 2026-09-25).
 *
 * Kusur ölçüldü: /talep yayın anı her zaman "Talebiniz yayınlandı" diyordu.
 * Oysa şüpheli talep `PENDING_REVIEW` ile kaydedilir, `publishedAt` boş
 * kalır ve HİÇBİR tedarikçi onu göremez. Kullanıcıya "yayında" demek, olmayan
 * bir şeyi olmuş gibi bildirmektir — teklif beklemeye başlar, gelmez.
 *
 * Karar SUNUCUDAN gelir, burada yeniden üretilmez: `/api/requests` cevabı
 * zaten talebin `status` ve `publishedAt` alanlarını döndürür. Bu modül bu
 * alanları ve verilmişse kimliği doğrular. İkinci bir "yayında mı" kuralı
 * yoktur; eşik değerleri kanonik `review-hold` tanımından okunur.
 *
 * Metin de uydurulmaz: bekleme süresi cümlesi moderasyon SLA'sını tek
 * otorite kabul eden `reviewHoldNotice()`ten gelir.
 */

import { reviewHoldNotice } from "@/lib/request-composer/v2/publish-readiness";
import { REVIEW_HOLD_STATUS } from "@/lib/request/review-hold";

export type PublishOutcomeKind = "published" | "pending_review" | "unconfirmed";

export type PublishOutcome = {
  kind: PublishOutcomeKind;
  /** Kartın üstündeki mono rozet. */
  badge: string;
  /** Büyük başlık. */
  headline: string;
  /** Açıklama cümlesi. */
  detail: string;
};

export function publishOutcomeFrom(input: {
  /** Yayın ekranı ayrıca sunucudan gelen kimliği de doğrular. */
  requestId?: string | null;
  status?: string | null;
  publishedAt?: string | Date | null;
}): PublishOutcome {
  const held =
    input.status === REVIEW_HOLD_STATUS ||
    (input.status === "PUBLISHED" && (input.publishedAt == null || input.publishedAt === ""));

  if (held) {
    return {
      kind: "pending_review",
      badge: "İncelemede",
      headline: "Talebin incelemeye alındı",
      detail: reviewHoldNotice(),
    };
  }

  const timestamp = input.publishedAt instanceof Date
    ? input.publishedAt.getTime()
    : typeof input.publishedAt === "string" ? Date.parse(input.publishedAt) : NaN;
  if (
    input.status !== "PUBLISHED" || !Number.isFinite(timestamp) ||
    ("requestId" in input && (typeof input.requestId !== "string" || !input.requestId.trim()))
  ) {
    return {
      kind: "unconfirmed",
      badge: "Durum belirsiz",
      headline: "Yayın doğrulanamadı",
      detail: "Tekrar göndermeden önce talebinin durumunu Taleplerim’den kontrol et.",
    };
  }

  return {
    kind: "published",
    badge: "Yayında",
    headline: "Talebin yayında",
    detail:
      "Tedarikçiler talebini görebilir. Teklifler geldikçe Taleplerim'de toplanır.",
  };
}

/**
 * ÖNE ÇIKARMA: "YAKINDA" (kurucu, 2026-12-02). Karar: yayın sonrasında ve
 * Taleplerim'de öne çıkarma seçenekleri sunulsun. Ödeme altyapısı henüz yok;
 * kurucu aynı gün "yakında dersin" dedi. Satın alınamayan bir şeye düğme
 * konmaz; yalnız geleceği söylenir. Seçenekler açılınca bu cümle kalkar.
 */
export const BOOST_COMING_SOON_NOTE =
  "Talebini öne çıkarma seçenekleri yakında burada olacak.";
