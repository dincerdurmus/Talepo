import { isRentalRequest } from "../application-fields";
/**
 * TALEP KARTI = FORMUN KENDİSİ (kurucu kararı, 2026-09-25).
 *
 * Yeni /talep tasarımında ayrı bir "bilgiler" panosu yoktur: anlaşılan her
 * bilgi kartta bir SATIRDIR, eksik olan da aynı kartta "sorulacak" satırı
 * olarak durur. Kullanıcı satıra dokunduğunda o alanın kanonik sorusu açılır.
 *
 * NEDEN SAF BİR MODÜL. Doluluk çubuğu ("3/4 bilgi") bir SAYIDIR ve sayı
 * yalan söyleyebilir. Satır listesi JSX içinde kurulsaydı, çubuğun paydası
 * ile ekranda görünen satır sayısının ayrışması sessizce mümkün olurdu.
 * Burada tek kural geçerli: ÇUBUK TAM OLARAK RENDER EDİLEN SATIRLARI SAYAR —
 * `totalCount === rows.length`, `filledCount === filled satır sayısı`.
 *
 * SINIR — NE YAPMAZ. Soru üretmez, sıralamaz, hangi sorunun zorunlu
 * olduğuna karar vermez. Girdisi zaten kanonik olan iki listedir: anlaşılan
 * olgular (`buildUnderstoodFacts` → `enrichUnderstoodFacts`) ve zamanlayıcının
 * görünür soruları (`scheduleComposerQuestions`). Soru otoritesi değişmez.
 *
 * EKSİK SATIR = YAYINI KİLİTLEYEN SORU (kurucu, 2026-09-25). `questions`
 * listesine YALNIZ kanonik readiness'in engelleyici bulduğu alanlar verilir
 * (`ScheduleResult.blockingFieldKeys` → bütçe/konum ve doğrulanmamış çıkarım).
 * Atlanabilir soru kart satırı DEĞİLDİR: payda şişer, yayınlanabilir talep
 * eksik görünür. Onlar "İstersen ekle" chip'lerine düşer. Bu modül o ayrımı
 * KENDİSİ yapmaz — ayrımı yapan otorite zamanlayıcıdır, burada yalnız gelen
 * liste çizilir.
 */

/**
 * KARTIN KISA BAŞLIĞI (kurucu, 2026-09-25).
 *
 * Kartta duran başlık "Arçelik Buzdolabı arıyorum - Kadıköy, İstanbul" değil
 * "Arçelik buzdolabı" olmalıdır: konum zaten kendi satırında yazılıdır ve
 * "arıyorum" kartın tamamının zaten söylediği şeydir.
 *
 * SINIR — YAYINLANAN BAŞLIK BURADA ÜRETİLMEZ. Tedarikçinin gördüğü kanonik
 * başlığı `composeRequestTitle` (request-category-engine) üretir ve bu
 * fonksiyon oraya dokunmaz; yalnız kart yüzeyinde gösterilecek kısa adı
 * türetir. İkisi bugün ayrışıyor — açık iş olarak raporlanır.
 *
 * Girdi kanonik alanlardan gelir (marka + ürün ailesi); ürün bilinmiyorsa
 * uydurma yapılmaz, mevcut başlığa düşülür.
 */
export function composeRequestCardTitle(input: {
  brand?: string | null;
  productType?: string | null;
  fallbackTitle: string;
}): string {
  const fallback = (input.fallbackTitle ?? "").trim();
  const product = (input.productType ?? "").trim();
  if (!product) return fallback;

  const brand = (input.brand ?? "").trim();
  if (!brand) return product;
  /* Marka zaten ürün adının içindeyse ikinci kez yazılmaz. */
  if (product.toLocaleLowerCase("tr-TR").includes(brand.toLocaleLowerCase("tr-TR"))) {
    return product;
  }
  return `${brand} ${lowerFirstWord(product)}`;
}

/**
 * "Buzdolabı" → "buzdolabı", ama "LED TV" → "LED TV". Kısaltmalar (ilk
 * kelimesi tümüyle büyük harf olan adlar) bozulmaz; geri kalanda yalnız ilk
 * harf küçülür, çünkü marka zaten cümlenin başındadır.
 */
function lowerFirstWord(value: string): string {
  const first = value.split(/\s+/u)[0] ?? "";
  if (first.length >= 2 && first === first.toLocaleUpperCase("tr-TR")) {
    return value;
  }
  return value.charAt(0).toLocaleLowerCase("tr-TR") + value.slice(1);
}

/**
 * BAŞLIĞIN ÖZNESİ — TEK OKUMA (2026-11-30). Ürün türü alanlarının öncelik
 * sırası sayfadaki soru bağlamıyla aynıdır. Kasa, renk, malzeme gibi nitelik
 * değerleri ayrıca verilir: ürün türü bunlardan biriyle aynıysa ("Sedan")
 * başlık denetimi onu ürün saymaz.
 */
const TITLE_PRODUCT_KEYS = [
  "productType",
  "solutionType",
  "applianceType",
  "furnitureType",
  "babyProductType",
  "kitchenProductType",
  "machineType",
] as const;
const TITLE_ATTRIBUTE_KEYS = [
  "bodyType",
  "color",
  "material",
  "condition",
  "fuel",
  "transmission",
] as const;

export function titleSubjectFromFields(
  fields: Record<string, { kind?: string; value?: unknown } | undefined> | null | undefined,
): {
  brand: string | null;
  model: string | null;
  productType: string | null;
  part: string | null;
  propertyType: string | null;
  serviceType: string | null;
  needType: string | null;
  attributeValues: string[];
  quantity: string | null;
  brandEvidence: string | null;
  generation: string | null;
} {
  const valueOf = (key: string) => {
    const field = fields?.[key];
    if (field?.kind !== "VALUE") return null;
    const value = String(field.value ?? "").trim();
    return value || null;
  };
  const productKey = TITLE_PRODUCT_KEYS.find((key) => valueOf(key));
  return {
    brand: valueOf("brand"),
    model: valueOf("model"),
    productType: productKey ? valueOf(productKey) : null,
    part: valueOf("part"),
    propertyType: valueOf("propertyType"),
    serviceType: valueOf("serviceType"),
    needType: valueOf("needType"),
    attributeValues: TITLE_ATTRIBUTE_KEYS.map(valueOf).filter(
      (value): value is string => Boolean(value),
    ),
    quantity: valueOf("quantity"),
    brandEvidence: valueOf("brandEvidence"),
    generation: valueOf("generation"),
  };
}

export type RequestCardFact = {
  key: string;
  label: string;
  displayValue: string;
};

export type RequestCardQuestion = {
  fieldKey: string;
  label?: string;
  summaryLabel?: string;
};

export type RequestCardOptionalField = {
  key: string;
  label: string;
};

export type RequestCardRowState = "filled" | "asking" | "pending";

export type RequestCardRow = {
  key: string;
  label: string;
  /** Dolu satırın değeri; eksik satırda `null`. */
  value: string | null;
  state: RequestCardRowState;
  /** Satıra dokunmak o alanın sorusunu açabiliyorsa true. */
  askable: boolean;
};

export type RequestCardModel = {
  rows: RequestCardRow[];
  filledCount: number;
  totalCount: number;
  /**
   * "İstersen ekle, teklifler netleşir" chip'leri. YALNIZ kategori şemasından
   * gelir ve yalnız zorunlu bilgi kalmadığında dolar; şema opsiyonel alan
   * vermiyorsa liste boştur ve bölüm hiç çizilmez.
   */
  extras: RequestCardOptionalField[];
};

/**
 * KART KULLANICININ VERDİĞİ HİÇBİR BİLGİYİ SAKLAMAZ (kurucu, 2026-11-30).
 *
 * Kart altı dolu satırla sınırlıydı. Canlı sitede "Mercedes C200 arıyorum"
 * akışında durum, talep türü, bütçe ve şehir cevaplanınca kart doldu; sonra
 * verilen renk, kasa, yakıt ve model yılı karta hiç çıkmadı. Kullanıcı
 * "renk yazdım ama gözükmüyor" dedi; adım izi de aynı satırı karttan okuduğu
 * için "ÇEKİŞ ·" gibi değersiz kaldı. Kartın altında "Tedarikçiler talebini
 * bu kart olarak görür" yazıyor; görünmeyen bilgi bu sözü yalanlar. Varsayılan
 * artık sınırsızdır. Sınır isteyen çağıran `maxFilledRows` verebilir; o
 * durumda çekirdek alanlar yine önce kalır.
 */
const DEFAULT_MAX_FILLED_ROWS = Number.POSITIVE_INFINITY;

/**
 * KIRPMA SIRASI — ÇEKİRDEK ALANLAR ÖNCE (ölçüldü 2026-09-25, tarayıcıda).
 *
 * Kart satır üstü sınırına dayandığında olgular geliş sırasına göre
 * kırpılıyordu ve "Şehir" satırı, "Net hacim" gibi ikincil bir nitelik uğruna
 * karttan düşüyordu. Oysa konum ve bütçe yayının ÖN KOŞULU; tedarikçinin ilk
 * baktığı iki satır onlar. Sıra burada, tek yerde tanımlanır: listede olan
 * alan önce gelir, olmayanlar kendi aralarında geliş sırasını korur.
 */
const CORE_ROW_ORDER = [
  "productType",
  "brand",
  "model",
  "quantity",
  "city",
  "budget",
] as const;

function corePriority(key: string): number {
  const index = CORE_ROW_ORDER.indexOf(key as (typeof CORE_ROW_ORDER)[number]);
  return index === -1 ? CORE_ROW_ORDER.length : index;
}

/**
 * AYNI BİLGİ İKİ SATIR OLMAZ (kurucu, 2026-11-30; 588 cümlede ölçüldü).
 *
 * "Mercedes C200 siyah sedan" kartında hem "Ürün: Sedan" hem "Kasa tipi:
 * Sedan" duruyordu. Ölçüm aynı sınıfı başka köklerde de buldu: emlakta
 * "Ürün: Daire" ile "Konut tipi: Daire" (16 cümle), parçada "Ürün: Ön far"
 * ile "Parça: ön far" (13), lastikte "Talep türü: Lastik" ile "Ürün:
 * Lastik", araçta "Model: T10X" ile "Nesil: T10X". Etiketler farklı olduğu
 * için etiket+değer birleştirmesi bunları yakalamıyordu.
 *
 * Kural yalnız ÜRÜN KİMLİĞİ alanları içindir ve yalnız sunumdadır: genel
 * "Ürün" ya da "Talep türü" satırı, aynı değeri taşıyan daha belirli bir
 * satır varsa çekilir; "Nesil" yalnız aynı değerli "Model" satırına yer
 * verir. Veri, yayın ve tedarikçi filtresi değişmez. "Fark etmez" gibi
 * değer olmayan cevaplar birleştirilmez: iki ayrı alanın ikisi de "Fark
 * etmez" olabilir.
 */
const YIELDS_TO_SAME_VALUE: Record<string, (otherKey: string) => boolean> = {
  needType: (other) => other !== "needType",
  productType: (other) => other !== "needType" && other !== "productType",
  generation: (other) => other === "model",
  /*
    Aynı ölçüyü iki şemadan taşıyan alanlar (aynı ölçümde bulundu): "6
    kişilik" hem "Kişi sayısı" hem "Kişi"/"Kişilik", "mat selefon" hem
    "Kaplama" hem "Selefon", "256 GB" iki ayrı "Depolama" anahtarında.
    Yalnız AYNI değeri taşıdıklarında birleşirler; farklıysa ikisi de durur.
  */
  diningSeats: (other) => other === "seatingCapacity",
  serviceCount: (other) => other === "seatingCapacity",
  lamination: (other) => other === "cardCoating",
  storageCapacity: (other) => other === "storage",
};
const NON_VALUE_DISPLAY = new Set([
  "fark etmez",
  "farketmez",
  "henüz bilmiyorum",
  "esnek",
  "teklifleri görmek istiyorum",
  "konum fark etmez",
]);

function sameValueYieldingKeys(facts: readonly RequestCardFact[]): Set<string> {
  const norm = (value: string) =>
    value.trim().toLocaleLowerCase("tr-TR").replace(/\s+/gu, " ");
  const collapsed = new Set<string>();
  for (const fact of facts) {
    const yields = YIELDS_TO_SAME_VALUE[fact.key];
    if (!yields) continue;
    const value = norm(fact.displayValue ?? "");
    if (!value || NON_VALUE_DISPLAY.has(value)) continue;
    const specific = facts.some(
      (other) =>
        other.key !== fact.key &&
        !collapsed.has(other.key) &&
        yields(other.key) &&
        norm(other.displayValue ?? "") === value,
    );
    if (specific) collapsed.add(fact.key);
  }
  /*
    Etiketi ve değeri aynı iki satır, anahtarları farklı olsa da aynı
    bilgidir ("Depolama: 256 GB" iki kez). İlk gelen kalır.
  */
  const seenLabelValue = new Set<string>();
  for (const fact of facts) {
    if (collapsed.has(fact.key)) continue;
    const value = norm(fact.displayValue ?? "");
    if (!value || NON_VALUE_DISPLAY.has(value)) continue;
    const id = `${norm(fact.label ?? "")}=${value}`;
    if (seenLabelValue.has(id)) collapsed.add(fact.key);
    else seenLabelValue.add(id);
  }
  return collapsed;
}

/*
  SATIR CEVAPLANINCA ADI DEĞİŞMEZ (canlı sitede görüldü, 2026-11-30). Eksik
  konum satırı soru profilinden "Konum" diye yazılıyor, cevap gelince olgu
  etiketiyle "Şehir" oluyordu; "Şehir: Türkiye geneli" de doğru bir ad
  değildi. Konum satırı her iki hâlde de "Konum"dur.
*/
const FILLED_ROW_LABEL: Record<string, string> = { city: "Konum" };

function normalizeLabel(value: string | undefined, fallback: string): string {
  if (fallback === "quantity") return "Miktar";
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * "YEDEK PARÇA" YALNIZ NEYİN PARÇASI BELLİYSE GÖRÜNÜR (kurucu, 2026-12-02).
 *
 * Kurucuya üç yol soruldu; cevap kategori ayrımı yapmayan yoldu: ait olduğu
 * araç, makine ya da ürün yazıldıysa, ya da kişi kendisi "parça" dediyse.
 * Ölçüm: otomotivde tek başına "yağ filtresi" ve "hava filtresi", kökü
 * olmayan "rulman", matbaada "bez çanta" kartında "Talep türü: Yedek parça"
 * yazıyordu.
 *
 * Kural YALNIZ SUNUMDADIR: satır karttan çekilir ve "Parça" satırı "Ürün"
 * diye yazılır. Alan, soru sırası (hangi araç için?) ve tedarikçi filtresi
 * değişmez; otomotivde parça soruları sorulmaya devam eder.
 */
const PART_PARENT_KEYS = ["productType", "brand", "model", "machineModel", "machineType", "applianceType", "vehicle"] as const;

function withoutOrphanPartLabel(facts: readonly RequestCardFact[], rawText: string): readonly RequestCardFact[] {
  const norm = (value: string | undefined) => (value ?? "").trim().toLocaleLowerCase("tr-TR");
  const part = norm(facts.find((fact) => fact.key === "part")?.displayValue);
  const saysPart = facts.some((fact) => fact.key === "needType" && /^(?:(?:yedek\s+)?par[çc]a|part)$/u.test(norm(fact.displayValue)));
  if (!part && !saysPart) return facts;
  if (/par[çc]a/iu.test(rawText)) return facts;
  const parent = PART_PARENT_KEYS.some((key) => {
    const value = norm(facts.find((fact) => fact.key === key)?.displayValue);
    return value !== "" && value !== part;
  });
  if (parent) return facts;
  /* Aynı adı taşıyan "Ürün" satırı varsa o kalır; yoksa "Parça" satırı "Ürün" diye yazılır. */
  const hasProduct = facts.some((fact) => fact.key === "productType" && norm(fact.displayValue) === part);
  return facts
    .filter((fact) => !(fact.key === "needType" && saysPart) && !(fact.key === "part" && hasProduct))
    .map((fact) => (fact.key === "part" ? { ...fact, label: "Ürün" } : fact));
}

/**
 * AYNI ETİKETLE İKİ SATIR, BİRİ ÖBÜRÜNÜN PARÇASIYSA TEK SATIRDIR (canlı kart,
 * 2026-12-02). "göğüs pompası elektrikli" kartında "Ürün: Göğüs pompası" ve
 * hemen altında "Ürün: göğüs" yazıyordu: bebek kategorisinin ürün türü alanı
 * adın bir sözcüğünü taşıyor ve aynı etiketle görünüyordu. Ölçüm: 785 cümlenin
 * 52'sinde, hepsi bebek kategorisinde ("Ürün: bebek" / "Bebek arabası",
 * "Ürün: koltuğu" / "Oto koltuğu"). Kural kategoriye bakmaz: etiketi aynı
 * olan iki satırdan, değeri öbürünün içinde tam sözcük olarak geçen kısa
 * olan yazılmaz. Alanın kendisi durur; yalnız kartta tekrar edilmez.
 */
/**
 * AYNI ADET İKİ SATIRDA YAZILMAZ (canlı kart, 2026-12-02): lastik talebinde
 * "Adet: 4" ve "Satın alma miktarı ve birimi: 4 adet" alt alta duruyordu.
 * Genel miktar satırı varsa, aynı sayıyı taşıyan kategoriye özgü adet satırı
 * ("tireQuantity" gibi, anahtarı "Quantity" ile biten) yazılmaz. Genel satır
 * kalır, çünkü düzenleme sorusu ona bağlıdır.
 */
function withoutRepeatedCount(facts: readonly RequestCardFact[]): readonly RequestCardFact[] {
  const lead = (value: string) => value.trim().match(/^\d[\d.,]*/u)?.[0]?.replace(/[.,]/gu, "") ?? "";
  const general = lead(facts.find((fact) => fact.key === "quantity")?.displayValue ?? "");
  if (!general) return facts;
  return facts.filter((fact) => !(fact.key !== "quantity" && /Quantity$/u.test(fact.key) && lead(fact.displayValue) === general));
}

function withoutEchoRows(facts: readonly RequestCardFact[]): readonly RequestCardFact[] {
  const norm = (value: string) => value.trim().toLocaleLowerCase("tr-TR");
  return facts.filter((fact) => {
    const value = norm(fact.displayValue);
    if (!value) return true;
    return !facts.some((other) => {
      if (other === fact || norm(other.label) !== norm(fact.label)) return false;
      const longer = norm(other.displayValue);
      return longer.length > value.length && ` ${longer} `.includes(` ${value} `);
    });
  });
}

export function buildRequestCardModel(input: {
  facts: readonly RequestCardFact[];
  questions: readonly RequestCardQuestion[];
  /** Şu an ekranda sorulan alan — satırı "şimdi soruluyor" olur. */
  askingFieldKey?: string | null;
  optionalFields?: readonly RequestCardOptionalField[];
  /** Cevaplanmış / atlanmış opsiyonel alanlar chip listesinden düşer. */
  answeredFieldKeys?: readonly string[];
  maxFilledRows?: number;
  /** Kişinin cümlesi; "yedek parça" satırının kişinin kendi sözü olup olmadığı buradan okunur. */
  rawText?: string | null;
}): RequestCardModel {
  const maxFilled = input.maxFilledRows ?? DEFAULT_MAX_FILLED_ROWS;
  const rows: RequestCardRow[] = [];
  const seen = new Set<string>();
  const facts = withoutRepeatedCount(withoutEchoRows(withoutOrphanPartLabel(input.facts, input.rawText ?? "")));

  /**
   * Kırpma kararı SIRALAMADAN önce verilir: önce hangi olguların kartta
   * duracağı seçilir (çekirdek alanlar öncelikli), sonra satırlar olguların
   * KENDİ geliş sırasında yazılır — kart her render'da aynı görünür.
   */
  const wholeVehicle = facts.some((fact) => fact.key === "needType" &&
    /^(?:araç|araç kiralama|aracın kendisi(?: \(satın alma\))?|vehicle)$/iu.test(fact.displayValue.trim()));
  const candidates: RequestCardFact[] = [];
  const candidateKeys = new Set<string>();
  for (const fact of facts) {
    const value = (fact.displayValue ?? "").trim();
    if (!value || candidateKeys.has(fact.key)) continue;
    if (wholeVehicle && fact.key === "partPreference") continue;
    candidateKeys.add(fact.key);
    candidates.push(fact);
  }
  const collapsed = sameValueYieldingKeys(candidates);
  const kept = new Set(
    candidates
      .filter((fact) => !collapsed.has(fact.key))
      .map((fact, index) => ({ fact, index }))
      .sort(
        (a, b) =>
          corePriority(a.fact.key) - corePriority(b.fact.key) ||
          a.index - b.index,
      )
      .slice(0, maxFilled)
      .map((entry) => entry.fact.key),
  );

  /*
    DEĞERİ OLAN AMA YAYINI HÂLÂ KİLİTLEYEN SATIR DOLU SAYILMAZ (canlı sitede
    görüldü, 2026-11-30). "Ankara'da satılık 3+1 daire" kartında "Şehir:
    Ankara" dolu yazıyor, sayaç "5/5 BİLGİ" diyordu; aynı anda ilçe
    soruluyor ve "yayına 1 soru" yazıyordu. Değer kartta kalır, satır sorulan
    ya da bekleyen olarak işaretlenir ve sayaca girmez.
  */
  const unresolvedKeys = new Set(input.questions.map((q) => q.fieldKey).filter(Boolean));
  for (const fact of candidates) {
    seen.add(fact.key);
    if (collapsed.has(fact.key) || !kept.has(fact.key)) continue;
    const unresolved = unresolvedKeys.has(fact.key);
    rows.push({
      key: fact.key,
      label: FILLED_ROW_LABEL[fact.key] ?? normalizeLabel(fact.label, fact.key),
      value: fact.key === "needType" && /^(?:araç|aracın kendisi(?: \(satın alma\))?|vehicle)$/iu.test(fact.displayValue.trim()) &&
        isRentalRequest({rawText: input.rawText}) ? "Araç kiralama" : fact.displayValue.trim(),
      state: !unresolved
        ? "filled"
        : input.askingFieldKey === fact.key
          ? "asking"
          : "pending",
      askable: true,
    });
  }

  const filledCount = rows.filter((row) => row.state === "filled").length;

  for (const question of input.questions) {
    if (!question.fieldKey) continue;
    if (seen.has(question.fieldKey)) continue;
    seen.add(question.fieldKey);
    rows.push({
      key: question.fieldKey,
      label: normalizeLabel(
        question.summaryLabel ?? question.label,
        question.fieldKey,
      ),
      value: null,
      state:
        input.askingFieldKey && input.askingFieldKey === question.fieldKey
          ? "asking"
          : "pending",
      askable: true,
    });
  }

  /**
   * Ek alan chip'leri yalnız eksik satır kalmadığında görünür: kullanıcıya
   * önce zorunlu olan sorulur, "istersen ekle" ondan sonra gelir.
   */
  const answered = new Set(input.answeredFieldKeys ?? []);
  /**
   * ETİKET DÜZEYİNDE TEKİLLEŞTİRME. Aynı bilgi iki ayrı anahtarla gelebilir
   * (soru profili + kategori şeması); kullanıcı "Enerji sınıfı"nı üç kez
   * görmemeli. Anahtar tekilliği yetmez, gösterilen etiket de tekil olmalı.
   */
  const seenLabels = new Set<string>();
  /**
   * ANAHTAR DÜZEYİNDE TEKİLLEŞTİRME (canlı sitede ölçüldü 2026-11-30). Aynı
   * anahtar iki kaynaktan farklı etiketle gelebiliyor: soru profili `fuel`
   * alanına "Yakıt", kategori şeması aynı alana "Yakıt türü" diyor. Etiket
   * süzgeci ikisini farklı sanıyordu; ekranda iki düğme aynı React anahtarını
   * taşıyınca liste her güncellemede eski düğmeleri bırakıyor ve "Yakıt"
   * dört kez görünüyordu. Aynı anahtarın ilk gelen etiketi kalır.
   */
  const seenExtraKeys = new Set<string>();
  const extras =
    rows.length > 0 && filledCount === rows.length
      ? (input.optionalFields ?? []).filter((field) => {
          if (!field.key || seen.has(field.key) || answered.has(field.key)) {
            return false;
          }
          if (seenExtraKeys.has(field.key)) return false;
          seenExtraKeys.add(field.key);
          const label = normalizeLabel(field.label, "");
          if (!label) return false;
          const id = label.toLocaleLowerCase("tr-TR");
          if (seenLabels.has(id)) return false;
          seenLabels.add(id);
          return true;
        })
      : [];

  return {
    rows,
    filledCount,
    totalCount: rows.length,
    extras: extras.slice(0, 6),
  };
}
