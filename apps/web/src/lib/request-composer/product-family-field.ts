/**
 * ÜRÜN AİLESİ ALANLARI (2026-12-03).
 *
 * `babyProductType`, `kitchenProductType` ve `healthProductType` ürünün hangi
 * aileden olduğunu taşır ("Bebek arabası / puset", "Tencere / tava"). Ürünün
 * kendisi `productType` alanındadır. Bu alanlara seçenek etiketinin tek bir
 * sözcüğü bağlanıyordu ve değer anlamsız çıkıyordu: "bebek arabası" yazınca
 * aile "bebek", "oto koltuğu" yazınca "koltuğu", "mama sandalyesi" yazınca
 * "mama", "bardak takımı" yazınca "takımı". Ölçüm (kart dökümünün 784
 * cümlesi): 91 bağlamanın 89'u böyleydi; değişiklikten sonra 54 bağlamanın
 * 54'ü kayıttaki seçenektir. Kart da ürünü iki kez gösteriyordu ("Ürün: Bebek
 * arabası" ve "Ürün: bebek").
 *
 * Kural: aile alanı ya kayıttaki bir seçeneğe bağlanır ya da boş kalır.
 * Bağlama kuralı `matchProductFamilyOption`dadır. Ürün satırı varken aile
 * ayrı bir "Ürün" satırı olarak gösterilmez.
 */
export function isProductFamilyFieldKey(key: string): boolean {
  return key !== "productType" && /ProductType$/u.test(key);
}

export type ProductFamilyOption = { label?: string; value?: string };

/**
 * Yazılan ürünün ailesini kayıttaki seçeneklerden bulur. `fold` sözcükleri
 * karşılaştırma biçimine indirir, `hasWord` bütün sözcük eşleşmesidir; ikisi
 * de çağıranın tek kuralıdır, burada ikinci bir kopya kurulmaz.
 *
 * Sıra: önce bütün seçeneklerde tam ifade aranır (etiketin tamamı ya da "/"
 * ile ayrılmış çok sözcüklü bir seçeneği; "Yemek / tabak takımı" gibi baş
 * ismi ortak etiketlerde "yemek takımı" da). Tam ifade yoksa tek sözcüklü
 * seçenek yalnız ürünün baş ismiyse kabul edilir: "çelik tencere" tenceredir,
 * "tencere kapağı" değildir. Bilinen sınır: "bebek bezi çöp kovası" bebek
 * bezi ailesine bağlanır (ifade ürünün niteleyeni); ölçümde 54 bağlamada tek.
 */
export function matchProductFamilyOption(input: {
  options: readonly ProductFamilyOption[];
  foldedText: string;
  productType: string | null | undefined;
  fold: (value: string) => string;
  hasWord: (foldedText: string, foldedNeedle: string) => boolean;
  isEscape: (folded: string) => boolean;
}): { label: string; value: string; evidence: string } | null {
  const clean = (value: string) => input.fold(value).replace(/[^a-z0-9/]+/g, " ").trim();
  const compiled = input.options
    .map((option) => {
      const label = String(option.label ?? option.value ?? "").trim();
      const value = String(option.value ?? option.label ?? "").trim();
      const whole = clean(label).replace(/\//g, " ").replace(/\s+/g, " ").trim();
      const alternatives = clean(label).split("/").map((part) => part.replace(/\s+/g, " ").trim()).filter(Boolean);
      return { label, value, whole, alternatives };
    })
    .filter((option) => option.label && option.value && !input.isEscape(option.whole));

  const phrases: Array<{ option: (typeof compiled)[number]; phrase: string }> = [];
  for (const option of compiled) {
    phrases.push({ option, phrase: option.whole });
    if (option.alternatives.length < 2) continue;
    const last = option.alternatives[option.alternatives.length - 1]!;
    const sharedHead = last.split(" ").slice(1).join(" ");
    for (const alternative of option.alternatives) {
      if (alternative.includes(" ")) phrases.push({ option, phrase: alternative });
      else if (sharedHead && alternative !== last) phrases.push({ option, phrase: `${alternative} ${sharedHead}` });
    }
  }
  phrases.sort((left, right) => right.phrase.length - left.phrase.length);
  for (const { option, phrase } of phrases) {
    if (phrase.length >= 3 && input.hasWord(input.foldedText, phrase)) return { label: option.label, value: option.value, evidence: phrase };
  }

  /* Tek sözcüklü seçenek. "Tencere / tava"da iki yan da kendi başına üründür: ürünün baş ismi yeter.
     "Emzik / diş kaşıyıcı" ile "Mutfak / banyo armatürü" aynı biçimdedir ama ikincisinde "mutfak" tek
     başına ürün değildir ("prefabrike mutfak" armatür sayılıyordu); biçimden ayırt edilemediği için
     bu etiketlerde ilk yan yalnız ürünün ADININ TAMAMIYSA kabul edilir ("emzik", "beşik", "kanguru"). */
  const product = clean(String(input.productType ?? "")).replace(/\//g, " ").replace(/\s+/g, " ").trim();
  /* "Tencere seti" tenceredir, "bardak takımı" bardaktır: sondaki takım sözcüğü baş isim sayılmaz. */
  const head = product.split(" ").filter((word) => word && !/^(?:set|seti|takim|takimi)$/.test(word)).at(-1) ?? "";
  if (head.length < 3) return null;
  for (const option of compiled) {
    if (option.alternatives.length < 2) continue;
    const last = option.alternatives[option.alternatives.length - 1]!;
    for (const alternative of option.alternatives) {
      if (alternative.includes(" ")) continue;
      const standsAlone = alternative === last || !last.includes(" ");
      if (standsAlone ? alternative === head : alternative === product) {
        return { label: option.label, value: option.value, evidence: alternative };
      }
    }
  }
  return null;
}
