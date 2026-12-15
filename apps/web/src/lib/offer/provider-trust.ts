import type { TrustSummary } from "@/lib/offer/deal-review";

export const REPLY_WINDOW_DAYS = 90;
export const MIN_REPLY_BUYERS = 5;

export type ProviderTrust = TrustSummary & {
  /** Coarse time band only. Never send individual negotiations or exact times. */
  replyBand?: string | null;
};

export const REPLY_EXPLANATION =
  `Son ${REPLY_WINDOW_DAYS} günde en az ${MIN_REPLY_BUYERS} farklı alıcıya verilen pazarlık yanıtlarını dikkate alıyoruz. Her alıcının yanıtlanan son karşı teklifi için geçen süreyi ölçüp ortanca süreyi gösteriyoruz. Yanıtsız ve iptal edilen teklifler hesaba katılmıyor.`;

export function sellerReplyBand(seconds: number | null): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return null;
  if (seconds < 3600) return "1 saatten kısa";
  if (seconds < 4 * 3600) return "1–4 saat";
  if (seconds < 12 * 3600) return "4–12 saat";
  if (seconds < 24 * 3600) return "12–24 saat";
  if (seconds < 72 * 3600) return "1–3 gün";
  return "3 gün ve üzeri";
}
