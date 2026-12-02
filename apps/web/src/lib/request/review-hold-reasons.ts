/**
 * İNCELEMEDEKİ TALEBİN "NEDEN BURADA" CÜMLESİ (kurucu, 2026-12-02: "admin
 * paneline incelemeye gelen talepler sekmesini aç, görüp karar verelim").
 *
 * Kuyruk kaydı kanıt etiketlerini `details` alanında taşır ("Şüphe kanıtları:
 * supply-buyer-claimed, listing-form, ..."). Yönetici etiket okumaz; her
 * etiket bir kez Türkçe bir sebebe çevrilir. Tanınmayan etiket kaybolmaz,
 * olduğu gibi gösterilir.
 */
import {
  CATEGORY_DECISION_DIVERGENCE,
  CATEGORY_MISSING,
  CATEGORY_UNCONFIRMED,
  SUPPLY_BUYER_CLAIMED,
} from "@/lib/request-understanding/publish-disposition";

const REASONS: Array<[RegExp, string]> = [
  [new RegExp(`^${SUPPLY_BUYER_CLAIMED}$`), "Cümle satış ya da kiralama ilanı gibi okunuyor; kişi \"sahibinden arıyorum\" dedi ve cümleyi değiştirmeden gönderdi."],
  [new RegExp(`^${CATEGORY_MISSING}$`), "Talep hiçbir kategoriye eşleşmedi; kategori dışı ilan. Uygun alan seçilip yayınlanabilir."],
  [new RegExp(`^${CATEGORY_UNCONFIRMED}$`), "Kategori emin değildi ve kişi onaylamadı."],
  [new RegExp(`^${CATEGORY_DECISION_DIVERGENCE}$`), "İki kategori kararı birbirini tutmadı."],
  [/^(?:scope-unresolved|pharmacy-scope-unresolved)$/, "İlaç ya da sağlık kapsamı belirsiz."],
  [/^low-scope-confidence:/, "Talep olup olmadığı zayıf okundu."],
];

/** Teknik sayılan ve yöneticiye ayrıca söylenmeyen kanıtlar. */
const QUIET = /^(?:supply-side-disposal|listing-form|owner-listing|demand|intent=|published=|engine=)/;

export function reviewReasonsFor(details: string | null | undefined): string[] {
  const tags = String(details ?? "")
    .replace(/^[^:]*:\s*/u, "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
  const reasons: string[] = [];
  for (const tag of tags) {
    const known = REASONS.find(([pattern]) => pattern.test(tag));
    if (known) {
      if (!reasons.includes(known[1])) reasons.push(known[1]);
    } else if (!QUIET.test(tag) && !reasons.includes(tag)) {
      reasons.push(tag);
    }
  }
  return reasons;
}
