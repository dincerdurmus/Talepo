/**
 * KATEGORİ BELİRSİZLİĞİ POLİTİKASI — TEK TİPLİ OTORİTE (2026-08-30).
 *
 * Kanonik taksonomide AYNI ifade birden fazla ana kategorinin altında
 * yaşayabilir ("koltuk" hem mobilya hem araç koltuğudur). Bu çakışmalar
 * VERİ değil KARARDIR: hangi ifadenin kullanıcıya sorulabileceğine ürün
 * karar verir, kod tahmin etmez.
 *
 * ÜÇ POLİTİKA:
 *   EXACT_ROUTE          — ifade tek kategoriye gider; netleştirme sorusu
 *                          GÖSTERİLMEZ. (Politika tablosunda yer almayan ve
 *                          taksonomide tek kategorisi olan her ifade budur;
 *                          tabloya yazılmaz.)
 *   ALLOWED_CLARIFICATION— ifade gerçekten çok anlamlıdır; kullanıcıya
 *                          YALNIZ `allowedCategoryIds` kümesindeki
 *                          kategoriler gösterilebilir.
 *   FORBIDDEN_ROUTE      — ifade bu kategoriye HİÇBİR koşulda gidemez;
 *                          netleştirme kartında bile gösterilemez.
 *
 * Tablo ELLE SEÇİLMİŞTİR (curated): girdileri taksonomideki gerçek
 * çakışmalardan gelir ve `verify-request-routing-matrix-v1` her koşuda iki
 * yönde doğrular — (1) taksonomide çakışan ama burada kaydı olmayan ifade
 * kapıyı KIRMIZI yapar, (2) burada olup taksonomide artık çakışmayan kayıt
 * da KIRMIZI yapar. Böylece tablo sessizce eskiyemez.
 *
 * Buraya alias LİSTESİ taşınmaz; yalnız çok-anlamlılık KARARI durur.
 * İfadelerin kendisi kanonik taksonomiden okunur.
 */

export type RoutingAmbiguityPolicy =
  | "EXACT_ROUTE"
  | "ALLOWED_CLARIFICATION"
  | "FORBIDDEN_ROUTE";

export type AmbiguityRule = {
  /** Katlanmış (küçük harf, aksansız) ifade — taksonomideki yazımıyla. */
  phrase: string;
  policy: RoutingAmbiguityPolicy;
  /**
   * ÇAKIŞMANIN TAMAMI — hangi karar verilmiş olursa olsun, ifadenin
   * taksonomide gittiği bütün kategoriler burada listelenir; routing
   * denetimi (verify-request-routing-matrix-v1) bu listeyi "bu ifade
   * meşru olarak şuralara düşebilir" diye okur.
   *
   * ALLOWED_CLARIFICATION için ayrıca: netleştirme kartının
   * gösterebileceği kategoriler. FORBIDDEN_ROUTE için: ifadenin ASLA
   * gidemeyeceği kategoriler.
   */
  categoryIds: readonly string[];
  /**
   * EXACT_ROUTE için ZORUNLU: çakışma biliniyor ama karar verilmiş —
   * ifade soru sorulmadan bu kategoriye gider.
   */
  routeTo?: string;
  /** Kararın tek cümlelik gerekçesi — tablo okunabilir kalsın. */
  reason: string;
};

/**
 * Taksonomide bugün ölçülen 9 kategoriler-arası çakışmanın kararları
 * (ölçüm: 2026-08-30, 2.020 PRODUCT/PART/SERVICE/GROUP düğümü üzerinde).
 */
export const AMBIGUITY_RULES: readonly AmbiguityRule[] = [
  {
    phrase: "koltuk",
    policy: "ALLOWED_CLARIFICATION",
    categoryIds: ["furniture", "automotive"],
    reason: "Ev koltuğu da araç koltuğu da kanonik üründür.",
  },
  {
    phrase: "aksesuar",
    policy: "ALLOWED_CLARIFICATION",
    categoryIds: ["furniture", "automotive"],
    reason: "Tek başına aksesuar hangi dünyaya ait olduğunu söylemez.",
  },
  {
    phrase: "davlumbaz",
    policy: "ALLOWED_CLARIFICATION",
    categoryIds: ["appliances", "automotive"],
    reason: "Mutfak davlumbazı ile araç parçası aynı adı taşır.",
  },
  {
    /**
     * KURUCU KARARI (2026-09-15): çakışma gerçek ama karar verildi —
     * çıplak "klima" ev klimasıdır, soru sorulmaz. Araç kliması arayan
     * "oto klima" / "araç kliması" yazar. Kayıt SİLİNMEZ: taksonomide
     * çakışma sürdüğü için routing denetimi bu ifade için yazılı bir
     * karar ister (policy/eksik-kayit). Eski politika değeri
     * ALLOWED_CLARIFICATION idi; SUPERSEDED, gerekçe bu satırdadır.
     */
    phrase: "klima",
    policy: "EXACT_ROUTE",
    routeTo: "appliances",
    categoryIds: ["appliances", "automotive"],
    reason:
      "Ev kliması da araç klima parçası da katalogta; kurucu kararı: çıplak yazım ev klimasıdır.",
  },
  {
    /**
     * KURUCU KARARI (2026-12-04): yalın "hoparlör" ses sistemidir ve
     * teknolojiye gider, soru sorulmaz. Araç hoparlörü arayan "oto hoparlör"
     * ya da "araç hoparlörü" yazar. Karardan önce sözcük taksonomide yalnız
     * otomotiv yaprağıydı; bluetooth hoparlör arayan kişi oto yedek parça
     * tedarikçisine gidiyor, "lg hoparlör" hiçbir kategoriye bağlanmıyordu.
     */
    phrase: "hoparlor",
    policy: "EXACT_ROUTE",
    routeTo: "technology",
    categoryIds: ["technology", "automotive"],
    reason:
      "Ses sistemi hoparlörü de araç hoparlörü de katalogta; kurucu kararı: çıplak yazım ses sistemidir.",
  },
  {
    phrase: "vakum pompasi",
    policy: "ALLOWED_CLARIFICATION",
    categoryIds: ["machinery", "automotive"],
    reason: "Endüstriyel pompa ile araç fren pompası ayrışmalıdır.",
  },
  {
    phrase: "cam",
    policy: "ALLOWED_CLARIFICATION",
    categoryIds: ["machinery", "automotive"],
    reason: "Cam işleme makinesi ile araç camı aynı sözcüktür.",
  },
  {
    /**
     * KARAR (2026-09-15): kaydın kendi gerekçesi çıplak "ev"in emlak
     * olduğunu söylüyordu; otomotiv tarafı yalnız "EV" (elektrikli araç)
     * kısaltmasından geliyor ve o yol kısaltma korumasıyla zaten yalnız
     * BÜYÜK harf yazımda açılıyor. Politika taksonomi kapsamından önce
     * okunmaya başlayınca (2026-09-15) eski ALLOWED_CLARIFICATION değeri
     * ilk kez etkili oldu ve doğrulanmış davranışı bozdu: I25b ve kapsama
     * senaryosu re-06 kırmızıya döndü. Karar EXACT_ROUTE'a çevrildi;
     * kayıt silinmedi, çünkü taksonomi çakışması sürüyor.
     */
    phrase: "ev",
    policy: "EXACT_ROUTE",
    routeTo: "real-estate",
    categoryIds: ["real-estate", "automotive"],
    reason:
      "Tek başına 'ev' emlaktır; otomotiv yalnız BÜYÜK harf 'EV' kısaltmasıyla gelir.",
  },
  {
    phrase: "salincak",
    policy: "ALLOWED_CLARIFICATION",
    categoryIds: ["baby", "automotive"],
    reason: "Bebek salıncağı ile araç yedek parçası aynı adı taşır.",
  },
  {
    phrase: "yedek parca",
    policy: "ALLOWED_CLARIFICATION",
    categoryIds: ["automotive", "machinery", "appliances"],
    reason:
      "Yedek parça üç dünyada da kanonik alt ağaçtır; tek başına yazıldığında hangisine ait olduğu sorulabilir.",
  },
  {
    phrase: "diger",
    policy: "FORBIDDEN_ROUTE",
    categoryIds: [
      "appliances","automotive","baby","furniture","health","home-kitchen",
      "machinery","printing","real-estate","services","technology",
    ],
    reason:
      "'Diğer' bir katalog doldurucu etiketidir; kullanıcı ifadesi olarak hiçbir kategoriye yönlendirilemez.",
  },
];

/** Katlama — taksonomi tarama ile aynı biçim (küçük harf + aksansız). */
export function foldAmbiguityPhrase(s: string): string {
  return String(s ?? "")
    .toLocaleLowerCase("tr-TR")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/â/g, "a")
    .replace(/î/g, "i")
    .replace(/û/g, "u")
    .trim();
}

const RULES_BY_PHRASE: ReadonlyMap<string, AmbiguityRule> = new Map(
  AMBIGUITY_RULES.map((r) => [r.phrase, r]),
);

export function ambiguityRuleFor(phrase: string): AmbiguityRule | null {
  return RULES_BY_PHRASE.get(foldAmbiguityPhrase(phrase)) ?? null;
}

/**
 * Bir netleştirme KARTININ bu ifade için gösterebileceği kategoriler.
 * Yalnız ALLOWED_CLARIFICATION kartı doldurur; EXACT_ROUTE'ta karar
 * verilmiştir, kart açılmaz.
 */
export function allowedClarificationCategories(
  phrase: string,
  canonicalCategoryId: string,
): readonly string[] {
  const rule = ambiguityRuleFor(phrase);
  if (rule && rule.policy === "ALLOWED_CLARIFICATION") return rule.categoryIds;
  return [canonicalCategoryId];
}

/**
 * Bu ifadenin MEŞRU olarak düşebileceği kategoriler — kart sorusu değil,
 * denetim sorusu. Yazılı bir karar varsa (ister netleştirme ister
 * EXACT_ROUTE) çakışmanın tamamı meşrudur; kayıt yoksa yalnız kanonik
 * kategori. Routing matrisi bunu okur (2026-09-15): EXACT_ROUTE kararı
 * çakışmanın var olduğunu inkâr etmez, hangi tarafa gidileceğini söyler.
 */
export function recordedCollisionCategories(
  phrase: string,
  canonicalCategoryId: string,
): readonly string[] {
  const rule = ambiguityRuleFor(phrase);
  if (rule && rule.policy !== "FORBIDDEN_ROUTE") return rule.categoryIds;
  return [canonicalCategoryId];
}

/**
 * KURUCUNUN "HEP SOR" DEDİĞİ DÖRT AD (2026-12-02; KB-29).
 *
 * Yukarıdaki tablodan ayrı durur, çünkü kaynağı farklıdır: o tablo
 * taksonomideki ad çakışmasından doğar ve matris onu iki yönde denetler; bu
 * dört ad ise taksonomide TEK kökte durur ama hayatta birden fazla yerde
 * aranır. Ölçüm: "sanayi tipi düz dikiş makinesi" Beyaz Eşya'ya, "banyo
 * paspas seti", "elektrik motoru 7.5 kw" ve "kapı kilidi değişimi"
 * Otomotiv'e EMİN gidiyordu. Kurucuya üç yol soruldu (yandaki sözcük karar
 * versin, hep sor, olduğu gibi kalsın); cevap "bu adlarda hep sor".
 *
 * `categoryIds` ELLE SEÇİLMİŞTİR (curated, pazar verisi değil): adın
 * arandığı kökler. Kart yalnız bunları önerir. Motor bu kümenin DIŞINDA bir
 * kök bulduysa kişi başka bir şey adlandırmıştır ("dikiş makinesi masası"
 * mobilyadır) ve kural karışmaz. Ev tipi kapı kilidinin taksonomide kendi
 * yaprağı yok; "Ev ve Mutfak" en yakın köktür, kesin karşılığı değildir.
 * Listeyi genişletmek bir ürün kararıdır.
 */
export type FounderAlwaysAskName = {
  name: string;
  pattern: RegExp;
  categoryIds: readonly string[];
};

export const FOUNDER_ALWAYS_ASK_NAMES: readonly FounderAlwaysAskName[] = [
  {
    name: "dikiş makinesi",
    pattern: /(?<![\p{L}\p{N}])diki[şs]\s+makine/iu,
    categoryIds: ["appliances", "machinery"],
  },
  {
    name: "paspas",
    pattern: /(?<![\p{L}\p{N}])paspas/iu,
    categoryIds: ["furniture", "home-kitchen", "automotive"],
  },
  {
    name: "elektrik motoru",
    pattern: /(?<![\p{L}\p{N}])elektrik\s+motor/iu,
    categoryIds: ["machinery", "automotive"],
  },
  {
    name: "kapı kilidi",
    pattern: /(?<![\p{L}\p{N}])kap[ıi]\s+kilid/iu,
    categoryIds: ["automotive", "home-kitchen"],
  },
];

/**
 * Yazılan metin dört addan birini taşıyor VE motorun bulduğu kök o adın
 * arandığı köklerden biriyse kaydı döndürür; değilse null.
 */
export function founderAlwaysAskFor(
  rawInput: string,
  detectedCategoryId: string | null | undefined,
): FounderAlwaysAskName | null {
  if (!detectedCategoryId) return null;
  for (const entry of FOUNDER_ALWAYS_ASK_NAMES) {
    if (!entry.pattern.test(rawInput)) continue;
    return entry.categoryIds.includes(detectedCategoryId) ? entry : null;
  }
  return null;
}
