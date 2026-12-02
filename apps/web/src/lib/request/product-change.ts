/**
 * YAYINDAKİ TALEPTE ÜRÜN DEĞİŞTİRİLMEZ (kurucu, 2026-12-02).
 *
 * Yayına giren talep bir ürün ya da hizmet için dağıtılmıştır: firmaların
 * listesine o ürünle düşmüş, teklifler o ürüne verilmiştir. Başlığı
 * "buzdolabı"ndan "çamaşır makinesi"ne çevirmek aynı talebi düzenlemek
 * değil, başka bir talep açmaktır; eski eşleşmeler ve teklifler yanlış
 * ürünün üstünde kalır. Kişi ayrıntıyı (adet, ölçü, renk, yer, bütçe)
 * serbestçe düzeltir; ürünü değiştirmek isterse yeni talep açar.
 *
 * KURAL BİLEREK DAR TUTULDU. "Ürün değişti" yalnız yeni başlık, eski başlık
 * ve eski cümledeki adlandıran sözcüklerden HİÇBİRİNİ taşımıyorsa denir.
 * "Kiralık 3+1 daire" → "Kiralık 2+1 daire" düzeltmedir; "iPhone 13" →
 * "iPhone 14" de öyle sayılır. Yanlış yöne hata yapmak (meşru bir düzeltmeyi
 * reddetmek) alıcıyı engeller; o yüzden şüphede izin verilir. Taslak
 * yayınlanmadığı için kuralın dışındadır.
 */
import { titleNamesWhatWasWritten } from "@/lib/ai/request-text-composer";

export const PRODUCT_CHANGE_NOT_ALLOWED_MESSAGE =
  "Yayındaki bir talepte ürün değiştirilemez. Farklı bir ürün için yeni talep açabilirsiniz; " +
  "bu talepte adet, ölçü, bütçe ve yer gibi ayrıntıları düzeltebilirsiniz.";

export function isProductChange(
  before: { title: string; rawInput?: string | null },
  after: { title: string; rawInput?: string | null },
  /** Talebin yeri: yer adı ürünü adlandırmaz, ortak sözcük sayılmaz. */
  place = "",
): boolean {
  const beforeText = `${before.title} ${before.rawInput ?? ""}`.trim();
  const afterTitle = after.title.trim();
  if (!beforeText || !afterTitle) return false;
  if (!titleNamesWhatWasWritten(afterTitle, beforeText, place)) return true;
  const afterRaw = (after.rawInput ?? "").trim();
  return afterRaw !== "" && !titleNamesWhatWasWritten(afterRaw, beforeText, place);
}
