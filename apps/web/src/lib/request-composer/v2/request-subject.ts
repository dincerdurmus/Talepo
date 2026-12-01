/**
 * TALEBİN KONUSU: KİŞİ BİR ŞEY ADLANDIRDI MI? (kurucu, 2026-12-01)
 *
 * Kurucu canlı sitede "emlak" yazıp il, ilçe ve bütçe verince talebin "yayına
 * hazır" olduğunu gördü ve sordu: "Emlakta ne emlak? Bu bir şeye hizmet eder
 * mi?" Etmez: tedarikçi neye teklif vereceğini bilemez. Ölçüm (aynı gün): 11
 * kök adı, 73 alt kategori kutucuğu ve "merhaba", "teklif istiyorum", "bir şey
 * arıyorum" cümleleri denendi; 89 talebin 89'u yalnız bütçe ve konumla yayına
 * açılıyordu.
 *
 * Kural tek yerdedir ve yayın kapısı da ekran da buraya sorar. Konu şu üç
 * durumda YOKTUR:
 *
 *   1. Hiçbir şey söylenmedi: metinde dolgu sözcüklerinden başka bir şey yok.
 *   2. Kişi bir kutucukta durdu ve ne seçti ne yazdı: ekrandaki cümle bizim
 *      kurduğumuz cümledir, kişinin sözü değildir ("Ağ ve Modem" kutucuğuna
 *      dokunana "Modem arıyorum" dedirtmek gibi).
 *   3. Metin yalnız bizim bir kategori adımız: "emlak", "mobilya", "diğer".
 *
 * Bunların dışındaki HER metin konu sayılır. Taksonomide olmayan ürün de
 * ("halı arıyorum") geçer: katalog eksikliği yüzünden alıcı engellenmez.
 *
 * İki liste SEÇİLMİŞTİR (pazar verisi değildir, kurucu değiştirebilir):
 * dolgu sözcükleri ve adı kendi başına bir ürün ya da hizmet olan kutucuklar.
 */

import { isOwnCategoryName, nameKey } from "./typed-category";

/**
 * Adı kendi başına teklif verilebilir bir ürün ya da hizmet olan kutucuklar.
 * Ölçüt: tedarikçi yalnız bu adı, bütçeyi ve konumu görerek teklif verebilir
 * mi? "Kartvizit" evet, "Küçük Ev Aletleri" hayır. Seçilmiş liste, 2026-12-01;
 * doğrulayıcı her adın gerçekten bir kutucuk olduğunu denetler.
 */
export const SELF_NAMED_TILES: readonly string[] = [
  "Arsa",
  "Araç Satın Alma",
  "Yazılım Geliştirme",
  "Web Sitesi",
  "Bilgisayar",
  "Ofis Sandalyesi",
  "Çalışma / Ofis Masası",
  "Toplantı Masası",
  "Karton Kutu",
  "Etiket Baskı",
  "Kartvizit",
  "Kesim Makinesi",
  "Paketleme Makinesi",
  "Bebek Arabası",
  "Yemek Takımı",
  "Çatal Bıçak",
  "Temizlik",
  "Nakliye",
  "Grafik ve Tasarım",
  "Evde Bakım ve Destek",
];
const SELF_NAMED_KEYS = new Set(SELF_NAMED_TILES.map((name) => nameKey(name)));

/**
 * Emlakta "konut" tek başına konu değildir, işlemle birlikte konudur:
 * satılık konut ile kiralık konut ayrı taleplerdir ve ayrı kişilere gider.
 */
const NEEDS_LISTING_TYPE = new Set(["konut"]);

/** Tek başlarına hiçbir şey adlandırmayan sözcükler. Seçilmiş liste. */
const SUBJECT_FILLER = new Set([
  "merhaba", "merhabalar", "selam", "selamlar", "iyi", "gunler", "kolay", "gelsin",
  "teklif", "teklifi", "teklifler", "fiyat", "fiyati", "fiyatlar", "ucret",
  "sey", "seyler", "birsey", "bisey", "bisi", "urun", "urunler", "urunu",
  "acil", "lutfen", "rica", "ediyorum", "ederim", "var", "mi", "mu", "ne", "nedir", "kadar",
  "en", "uygun", "ucuz", "kaliteli", "guzel", "iyisi",
  "tedarikci", "firma", "satici", "bulmak", "bulmam", "gerek", "gerekiyor", "ihtiyacim", "ihtiyac",
  "alacagim", "alicam", "alabilir", "miyim", "satin", "verir", "misiniz", "bana", "bize",
  "test", "deneme",
]);

export type RequestSubjectReason = "nothing-said" | "tile-not-chosen" | "category-name";

export type RequestSubject = {
  named: boolean;
  /** Konu yoksa neden yok; ekran bu nedene göre konuşur. */
  reason: RequestSubjectReason | null;
};

/**
 * Sunucunun konusuz talebi reddederken söylediği cümle (kurucu kararı,
 * 2026-12-01: "konusuz talep engellensin"). Ekrandaki adımla aynı şeyi ister.
 */
export const SUBJECT_MISSING_NOTICE =
  "Talebinde ne aradığın yazmıyor. Tam olarak ne aradığını kendi cümlenle yaz; teklif verecek kişi ne istediğini buradan anlar.";
/** Yayın hükmünün kanıt etiketi. */
export const NO_SUBJECT_EVIDENCE = "no-subject";

/** Yayın kapısında ve kartta görünen ad. */
export const SUBJECT_BLOCKING_LABEL = "Ne aradığın";
export const SUBJECT_STEP_HEADING = "Ne arıyorsun?";

/** Ekranda kişiye söylenen cümle; neden tek yerde yazılır. */
export function subjectStepHint(reason: RequestSubjectReason, tileLabel?: string | null): string {
  if (reason === "tile-not-chosen" && tileLabel) {
    return `${tileLabel} içinde tam olarak ne arıyorsun? Kendi cümlenle yaz; teklif verecek kişi ne istediğini buradan anlar.`;
  }
  if (reason === "category-name") {
    return "Bu bir kategori adı. İçinde tam olarak ne arıyorsun? Kendi cümlenle yaz; teklif verecek kişi ne istediğini buradan anlar.";
  }
  return "Tam olarak ne arıyorsun? Kendi cümlenle yaz; teklif verecek kişi ne istediğini buradan anlar.";
}

function saysSomething(text: string): boolean {
  return nameKey(text)
    .split(" ")
    .some((word) => word.length >= 2 && !/^\d+$/.test(word) && !SUBJECT_FILLER.has(word));
}

/**
 * `tileStopLabel`: kişinin son durduğu kutucuk; bir ürün ya da hizmet seçtiyse
 * veya kendi cümlesini yazdıysa null (kanca tutar). `listingTypeKnown`:
 * satılık / kiralık biliniyor mu.
 */
export function readRequestSubject(input: {
  text: string | null | undefined;
  tileStopLabel?: string | null;
  listingTypeKnown?: boolean;
}): RequestSubject {
  const text = (input.text ?? "").trim();
  const stopKey = input.tileStopLabel ? nameKey(input.tileStopLabel) : "";
  const classWithListing = (key: string) => NEEDS_LISTING_TYPE.has(key) && input.listingTypeKnown === true;

  if (stopKey) {
    if (SELF_NAMED_KEYS.has(stopKey) || classWithListing(stopKey)) return { named: true, reason: null };
    return { named: false, reason: "tile-not-chosen" };
  }
  if (!saysSomething(text)) return { named: false, reason: "nothing-said" };
  if (isOwnCategoryName(text)) {
    const key = nameKey(text);
    if (SELF_NAMED_KEYS.has(key) || classWithListing(key)) return { named: true, reason: null };
    return { named: false, reason: "category-name" };
  }
  return { named: true, reason: null };
}
