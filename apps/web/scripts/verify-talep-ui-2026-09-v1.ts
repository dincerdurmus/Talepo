/**
 * /talep YENİDEN TASARIMI — TEK KALICI DOĞRULAYICI (kurucu, 2026-09-25).
 *
 * Bu dosya TEK bir sözleşmeyi ölçer: "bir anda tek şey" akışının kendi
 * kurallarını çiğnemediğini. Her endişe için yeni bir betik açılmaz; yeni
 * bir kural doğduğunda buraya bir satır eklenir.
 *
 * ÖLÇÜLEN İDDİALAR.
 *  A. Okuma anı: vurgular YALNIZ anlama sonucundan gelir, metinde yeri
 *     bulunamayan alan vurgulanmaz, aynı alan iki kez vurgulanmaz ve
 *     aralıklar çakışmaz.
 *  B. Talep kartı: doluluk çubuğu TAM OLARAK render edilen satırları sayar;
 *     "şimdi soruluyor" yalnız o an sorulan alana düşer; ek alan chip'leri
 *     yalnız eksik satır kalmadığında ve yalnız şema opsiyonel alanlarından
 *     doğar.
 *  C. Yayın sonucu: PENDING_REVIEW "yayında" DEMEZ (D-0032).
 *  D. Kaynak sınırları: koyu tema yok, koda sabit ₺ aralığı gömülü değil,
 *     talepte görsel yükleme yok, Maira tam ekran sahnesi /talep'ten kalktı.
 *
 * MUTASYON KONTROLÜ. Her ölçüm kusurun KENDİSİNİ üretir (yanlış girdiyle
 * çağırır) ve gate'in kırmızıya döndüğünü gösterir; böylece "her zaman
 * yeşil" bir kapı kalmaz.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { offerFacts, previewDescription, uniqueFacts } from "../src/lib/panel/request-preview-facts";

import { scheduleComposerQuestions, resolveEditQuestion } from "../src/lib/request-composer/v2/focused-questions";
import { computeComposerPublishReadiness } from "../src/lib/request-composer/v2/publish-readiness";
import {
  buildReadingHighlights,
  toReadingSegments,
} from "../src/lib/request-composer/v2/reading-highlights";
import {
  buildRequestCardModel,
  composeRequestCardTitle,
} from "../src/lib/request-composer/v2/request-card-model";
import {
  TRAIL_VALUE_MAX_CHARS,
  buildStepTrail,
} from "../src/lib/request-composer/v2/step-trail-model";
import { publishOutcomeFrom } from "../src/lib/request/publish-result-status";
import { readingDurationMs } from "../src/lib/motion/talep-motion";
import {
  composeRequestTitle,
  resolveSuggestedRequestTitle,
  titleRepeatsContent,
  toRequestTitle,
} from "../src/lib/ai/request-text-composer";
import { createTextOnlyState } from "../src/lib/request-composer/sync";
import { globalCoreQuestionProfiles } from "../src/lib/request-composer/v2/global-core-profile";
import { buildUnderstoodFacts } from "../src/lib/request-composer/ui-helpers";
import { enrichUnderstoodFacts } from "../src/lib/request-composer/v2/understood-facts";
import { titleSubjectFromFields } from "../src/lib/request-composer/v2/request-card-model";
import { composeNaturalRequestText } from "../src/lib/request-composer/compose-text";
import { resolveRequestCategory } from "../src/lib/request-category-engine";
import {
  isPurchaseQuantityComplete,
  normalizePurchaseQuantity,
  purchaseQuantityOptions,
} from "../src/lib/request-composer/application-fields";
import { formatQuantityAnswer } from "../src/lib/request-composer/v2/answer-apply-plan";
import { groupBudgetTyping } from "../src/components/request/v2/FocusedQuestionsPanel";
import { PRODUCT_IDENTITY_KEY } from "../src/lib/request-composer/v2/question-scheduler";
import { planAnswerApplication } from "../src/lib/request-composer/v2/answer-apply-plan";
import { marketProductTypesForBrand } from "../src/lib/knowledge/product-brands";
import brandProductLines from "../../../data/taxonomy-sources/brand-product-lines.json";
import * as brandCatalog from "../src/lib/ai/parser/brand-catalog";
import * as technologyBrands from "../src/lib/knowledge/technology-brands";
import mediamarktProductBrands from "../../../data/taxonomy-sources/mediamarkt-product-brands.json";
import { syncFromText } from "../src/lib/request-composer/sync";
import {
  findProvinceAndDistrictInText,
  textMentionsPlace,
} from "../src/lib/geo/turkey-districts";

const ROOT = join(__dirname, "..");
const read = (p: string) =>
  existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p), "utf8") : null;
const strip = (src: string | null) =>
  src === null
    ? null
    : src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

let kapi = 0;
let sorun = 0;
function ok(ad: string, kosul: boolean, detay?: unknown) {
  kapi += 1;
  if (kosul) return;
  sorun += 1;
  console.log(
    `  ✗ ${ad}${detay === undefined ? "" : ` — ${String(detay).slice(0, 200)}`}`,
  );
}

/* ------------------------------------------------------------------ */
console.log("A) Okuma anı — vurgular anlama sonucundan gelir");

const SENTENCE = "Arçelik buzdolabı arıyorum, İstanbul Kadıköy";
const FACTS = [
  { key: "brand", label: "Marka", displayValue: "Arçelik" },
  { key: "productType", label: "Ürün", displayValue: "Buzdolabı" },
  { key: "city", label: "Konum", displayValue: "Kadıköy, İstanbul" },
  /* Metinde geçmeyen bir olgu: yalnız kartta görünmeli, vurgulanmamalı. */
  { key: "budget", label: "Bütçe", displayValue: "32.000 TL" },
];

const spans = buildReadingHighlights({ text: SENTENCE, facts: FACTS });

ok("marka vurgulandı", spans.some((s) => s.key === "brand"), spans);
ok(
  "ürün vurgulandı (büyük/küçük harf ve aksan katlanır)",
  spans.some((s) => s.key === "productType"),
  spans,
);
ok("konum vurgulandı", spans.some((s) => s.key === "city"), spans);
ok(
  "metinde geçmeyen alan VURGULANMAZ",
  !spans.some((s) => s.key === "budget"),
  spans,
);
ok(
  "her alan en fazla bir kez vurgulanır",
  new Set(spans.map((s) => s.key)).size === spans.length,
  spans,
);
{
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let overlap = false;
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i]!.start < sorted[i - 1]!.end) overlap = true;
  }
  ok("vurgu aralıkları çakışmaz", !overlap, sorted);
}
ok(
  "vurgulanan metin kullanıcının yazdığı parçadır",
  spans.every(
    (s) => SENTENCE.slice(s.start, s.end) === s.text && s.text.length > 0,
  ),
  spans,
);
{
  const segments = toReadingSegments(SENTENCE, spans);
  ok(
    "parçalar birleşince cümlenin aynısını verir",
    segments.map((s) => s.text).join("") === SENTENCE,
  );
}
ok(
  "olgu yoksa hiç vurgu yoktur",
  buildReadingHighlights({ text: SENTENCE, facts: [] }).length === 0,
);

/* Binlik ayracı: anlama "1000" der, kullanıcı "1.000 adet" yazar. */
{
  const qtyText = "1.000 adet kartvizit, mat selefonlu, Topkapı";
  const qtySpans = buildReadingHighlights({
    text: qtyText,
    facts: [
      { key: "quantity", label: "Adet", displayValue: "1000" },
      { key: "productType", label: "Ürün", displayValue: "Kartvizit" },
    ],
  });
  const qty = qtySpans.find((s) => s.key === "quantity");
  ok("binlik ayraçlı sayı vurgulanır", qty?.text === "1.000", JSON.stringify(qtySpans));
  ok(
    "sayı vurgusu ham metnin aynısıdır",
    qty ? qtyText.slice(qty.start, qty.end) === qty.text : false,
  );
  /* MUTASYON: metinde olmayan bir sayı vurgu üretmez. */
  ok(
    "mutasyon: metinde olmayan sayı vurgulanmaz",
    buildReadingHighlights({
      text: qtyText,
      facts: [{ key: "quantity", label: "Adet", displayValue: "2500" }],
    }).length === 0,
  );
}

/* MUTASYON KONTROLÜ: uydurulmuş bir değer metinde bulunamaz. */
ok(
  "mutasyon: metinde olmayan uydurma değer vurgu üretmez",
  buildReadingHighlights({
    text: SENTENCE,
    facts: [{ key: "brand", label: "Marka", displayValue: "Siemens" }],
  }).length === 0,
);

/* ------------------------------------------------------------------ */
/**
 * KAPI (a) — METİNDE YERİ BULUNAN HER ALAN VURGULANIR, KONUM DAHİL.
 *
 * Kurucu ölçümü (2026-09-25, `m-2-okuma.png`): "Arçelik buzdolabı arıyorum,
 * İstanbul Kadıköy" cümlesinde yalnız MARKA ve ÜRÜN yanıyordu. Anlama konumu
 * "il / ilçe" diye ayrı tutuyor, cümlede ise ikisi bitişik yazılmış; yalnız
 * parçalar arandığı için ilk bulunan "İstanbul" tek başına vurgulanıyor ve
 * ilçe karanlıkta kalıyordu. Vurgu artık konumun TAMAMINI kapsar.
 */
console.log("A2) Konum vurgusu — il ve ilçe bitişik de aranır");

{
  const cityFact = (value: string) => [
    { key: "city", label: "Konum", displayValue: value },
  ];

  const joined = buildReadingHighlights({
    text: SENTENCE,
    facts: cityFact("İstanbul / Kadıköy"),
  });
  ok(
    "(a) bitişik yazılan il+ilçe TEK vurguda tamamen yanar",
    joined.length === 1 && joined[0]!.text === "İstanbul Kadıköy",
    JSON.stringify(joined),
  );
  ok(
    "(a) vurgu ham metnin aynısıdır",
    joined.length === 1 &&
      SENTENCE.slice(joined[0]!.start, joined[0]!.end) === joined[0]!.text,
  );

  /* Ters sıra: anlama "Kadıköy, İstanbul" derken kullanıcı "İstanbul Kadıköy"
     yazmış olabilir; iki sıralama da denenir. */
  ok(
    "(a) ters sıralı değer de bitişik yakalanır",
    buildReadingHighlights({
      text: SENTENCE,
      facts: cityFact("Kadıköy, İstanbul"),
    })[0]?.text === "İstanbul Kadıköy",
  );

  /* Ayraç esnektir: "İstanbul, Kadıköy'de" de tek vurgudur. */
  {
    const commaText = "İstanbul, Kadıköy'de televizyon arıyorum";
    const comma = buildReadingHighlights({
      text: commaText,
      facts: cityFact("İstanbul / Kadıköy"),
    });
    ok(
      "(a) virgüllü yazılış da tek vurgudur",
      comma[0]?.text === "İstanbul, Kadıköy",
      JSON.stringify(comma),
    );
  }

  /* EK TOLERANSI: yalnız ilçe yazılmışsa ek vurguyu bozmaz. */
  {
    const rentText = "Kadıköy'de kiralık 3+1, eşyasız, 60 bin TL'ye kadar";
    const rent = buildReadingHighlights({
      text: rentText,
      facts: cityFact("İstanbul / Kadıköy"),
    });
    ok(
      "(a) ekli ilçe ('Kadıköy'de') vurgulanır",
      rent[0]?.text === "Kadıköy",
      JSON.stringify(rent),
    );
  }

  /*
   * MUTASYON KONTROLÜ — KUSURUN KENDİSİ. Eski davranış "yalnız parçaları ara"
   * idi; o kural geri gelirse bitişik yazılan konumun ancak YARISI vurgulanır.
   * Kusuru burada üretip kapının onu ayırt ettiğini gösteriyoruz.
   */
  const halfOnly = buildReadingHighlights({
    text: SENTENCE,
    facts: cityFact("İstanbul"),
  });
  ok(
    "mutasyon: yalnız il aranırsa vurgu ilçeyi kapsamaz (kapı bunu ayırt eder)",
    halfOnly[0]?.text === "İstanbul" &&
      halfOnly[0]!.text !== joined[0]?.text,
    JSON.stringify(halfOnly),
  );
  /* MUTASYON: metinde hiç geçmeyen konum yine vurgulanmaz. */
  ok(
    "mutasyon: metinde olmayan konum vurgulanmaz",
    buildReadingHighlights({
      text: SENTENCE,
      facts: cityFact("Ankara / Çankaya"),
    }).length === 0,
  );
}

/* ------------------------------------------------------------------ */
console.log("B) Talep kartı — çubuk render edilen satırları sayar");

{
  const model = buildRequestCardModel({
    facts: FACTS.slice(0, 3),
    questions: [
      { fieldKey: "budget", summaryLabel: "Bütçe" },
      { fieldKey: "delivery", summaryLabel: "Teslim" },
    ],
    askingFieldKey: "budget",
    optionalFields: [{ key: "capacity", label: "Kapasite" }],
  });

  ok("satır sayısı = dolu + eksik", model.rows.length === 5, model.rows);
  ok(
    "çubuk paydası render edilen satır sayısıdır",
    model.totalCount === model.rows.length,
    model,
  );
  ok(
    "çubuk payı dolu satır sayısıdır",
    model.filledCount === model.rows.filter((r) => r.value).length,
    model,
  );
  ok(
    "şimdi sorulan alan 'asking' durumundadır",
    model.rows.find((r) => r.key === "budget")?.state === "asking",
    model.rows,
  );
  ok(
    "sorulmayan eksik alan 'pending' kalır",
    model.rows.find((r) => r.key === "delivery")?.state === "pending",
    model.rows,
  );
  ok(
    "eksik satır varken ek alan chip'i GÖRÜNMEZ",
    model.extras.length === 0,
    model.extras,
  );
}

{
  const full = buildRequestCardModel({
    facts: FACTS,
    questions: [],
    optionalFields: [
      { key: "capacity", label: "Kapasite" },
      { key: "brand", label: "Marka" },
    ],
  });
  ok(
    "tüm satırlar dolunca ek alan chip'i görünür",
    full.extras.some((e) => e.key === "capacity"),
    full.extras,
  );
  ok(
    "zaten satırı olan alan chip olarak tekrar sunulmaz",
    !full.extras.some((e) => e.key === "brand"),
    full.extras,
  );
  ok(
    "şema opsiyonel alan vermezse bölüm hiç doğmaz",
    buildRequestCardModel({ facts: FACTS, questions: [] }).extras.length === 0,
  );
  ok(
    "aynı etiket iki ayrı anahtarla iki chip üretmez",
    buildRequestCardModel({
      facts: FACTS,
      questions: [],
      optionalFields: [
        { key: "energyClass", label: "Enerji sınıfı" },
        { key: "energy_class", label: "Enerji Sınıfı" },
      ],
    }).extras.length === 1,
  );
  ok(
    "cevaplanmış/atlanmış opsiyonel alan chip listesinden düşer",
    buildRequestCardModel({
      facts: FACTS,
      questions: [],
      optionalFields: [{ key: "capacity", label: "Kapasite" }],
      answeredFieldKeys: ["capacity"],
    }).extras.length === 0,
  );
}

/*
 * SATIR SINIRINDA ÇEKİRDEK ALAN DÜŞMEZ (ölçüldü 2026-09-25): kart altı satır
 * sınırına dayandığında "Şehir", ikincil bir nitelik uğruna karttan
 * düşüyordu. Konum ve bütçe yayının ön koşulu — ikisi de kalmalı.
 *
 * 2026-11-30 bilerek güncellendi: kartın varsayılan altı satır sınırı
 * kaldırıldı (kurucu: "renk yazdım ama gözükmüyor"). Sınır artık yalnız
 * çağıran `maxFilledRows` verirse uygulanır; çekirdek alan kuralı o durum
 * için aynen ölçülür. Varsayılan davranış dosyanın sonundaki "hiçbir bilgi
 * karttan düşmez" kontrolünde.
 */
{
  const many = buildRequestCardModel({
    maxFilledRows: 6,
    facts: [
      { key: "brand", label: "Marka", displayValue: "Arçelik" },
      { key: "condition", label: "Durum", displayValue: "Sıfır" },
      { key: "productType", label: "Ürün", displayValue: "Buzdolabı" },
      { key: "fridgeType", label: "Buzdolabı tipi", displayValue: "Alttan" },
      { key: "fridgeCapacity", label: "Net hacim", displayValue: "200-300 L" },
      { key: "energyClass", label: "Enerji sınıfı", displayValue: "A++" },
      { key: "city", label: "Şehir", displayValue: "Kadıköy, İstanbul" },
      { key: "budget", label: "Bütçe", displayValue: "32.000 TL" },
    ],
    questions: [],
  });
  const keys = many.rows.map((r) => r.key);
  ok("satır sınırı altı satırda duruyor", many.rows.length === 6, keys.join(","));
  ok("konum satırı kırpılmaz", keys.includes("city"), keys.join(","));
  ok("bütçe satırı kırpılmaz", keys.includes("budget"), keys.join(","));
  ok(
    "kırpılan olgu eksik satır olarak geri gelmez",
    !many.rows.some((r) => r.key === "energyClass" && r.value === null),
    keys.join(","),
  );
  ok(
    "çubuk yine render edilen satırları sayar",
    many.totalCount === many.rows.length && many.filledCount === 6,
    JSON.stringify({ t: many.totalCount, f: many.filledCount }),
  );
}

/* MUTASYON KONTROLÜ: boş değerli olgu satır üretmemeli. */
ok(
  "mutasyon: boş değerli olgu satır üretmez",
  buildRequestCardModel({
    facts: [{ key: "brand", label: "Marka", displayValue: "   " }],
    questions: [],
  }).rows.length === 0,
);

/* ------------------------------------------------------------------ */
console.log(
  "B2) Sayaç yalnız yayın için gerekeni sayar — kanonik zamanlayıcıyla ölçülür",
);

/*
 * KURUCU ÖLÇÜMÜ (2026-09-25): "bütçe girilince 3/4 → 4/7 oluyor". Kusur
 * burada ÜRETİLİR ve düzelmiş hâli ölçülür: kart satırları zamanlayıcının
 * `blockingFieldKeys` listesinden gelir, görünür sorulardan değil.
 */
{
  const FRIDGE_STATES = {
    applianceType: {
      kind: "VALUE",
      value: "Buzdolabı",
      provenance: "EXPLICIT_TEXT",
    },
    brand: { kind: "VALUE", value: "Arçelik", provenance: "EXPLICIT_TEXT" },
    city: {
      kind: "VALUE",
      value: "İstanbul / Kadıköy",
      provenance: "EXPLICIT_TEXT",
    },
    /* 2026-11-30 KALICI KARAR (kurucu): miktar da yayın kapısıdır ("1 tane
       istiyorsa yazması lazım 1 diye"). Bu sahne bütçe kapısını ölçer;
       miktar verilmiş kabul edilir, miktar kapısı aşağıda ayrıca ölçülür. */
    quantity: { kind: "VALUE", value: "1 adet", provenance: "EXPLICIT_TEXT" },
  } as const;
  const CARD_FACTS = [
    { key: "brand", label: "Marka", displayValue: "Arçelik" },
    { key: "applianceType", label: "Ürün", displayValue: "Buzdolabı" },
    { key: "city", label: "Şehir", displayValue: "Kadıköy, İstanbul" },
    { key: "quantity", label: "Satın alma miktarı ve birimi", displayValue: "1 adet" },
  ];

  const withoutQuantity = scheduleComposerQuestions({
    categoryId: "appliances",
    needType: "product",
    candidates: [],
    values: { city: "İstanbul / Kadıköy", budget: "32000" },
    fieldStates: {
      applianceType: FRIDGE_STATES.applianceType,
      brand: FRIDGE_STATES.brand,
      city: FRIDGE_STATES.city,
      budget: { kind: "VALUE", value: "32000", provenance: "EXPLICIT_TEXT" },
    },
  });
  ok(
    /* Kurucu, 2026-12-02: yayını yalnız ne arandığı, bütçe ve yer tutar (2026-11-30 kararı miktarı da kilitliyordu). */
    "miktar yokken yayın kilitlenmez (2026-12-02 kararı)",
    withoutQuantity.blockingFieldKeys.join(",") === "",
    withoutQuantity.blockingFieldKeys,
  );
  const bareNumber = scheduleComposerQuestions({
    categoryId: "appliances",
    needType: "product",
    candidates: [],
    values: { city: "İstanbul / Kadıköy", budget: "32000", quantity: "1" },
    fieldStates: {
      ...FRIDGE_STATES,
      quantity: { kind: "VALUE", value: "1", provenance: "EXPLICIT_BROWSE" },
      budget: { kind: "VALUE", value: "32000", provenance: "EXPLICIT_TEXT" },
    },
  });
  ok(
    "yalnız sayı yazan miktarı tamamlar ('1' = 1 adet)",
    bareNumber.blockingFieldKeys.length === 0,
    bareNumber.blockingFieldKeys,
  );

  /* 2026-11-30: tek kutucuklu miktarda yalnız "1" yazan kişinin Kaydet
     düğmesi kapalı kalıyordu (birim zorunluydu, kişi nedenini görmüyordu).
     Birimsiz pozitif tam sayı "adet"tir ve öyle saklanır; birimli değer
     olduğu gibi kalır; sıfır, boş ve "bilmiyorum" yine tamamlamaz. */
  ok("miktar: '1' tamamlar", isPurchaseQuantityComplete("1"));
  ok("miktar: '2' → '2 adet' saklanır", normalizePurchaseQuantity(" 2 ") === "2 adet" && formatQuantityAnswer("2") === "2 adet", formatQuantityAnswer("2"));
  ok("miktar: birimli değer korunur", normalizePurchaseQuantity("3 kutu") === "3 kutu" && formatQuantityAnswer("5 paket") === "5 paket");
  ok("miktar: '0' ve boş tamamlamaz", !isPurchaseQuantityComplete("0") && !isPurchaseQuantityComplete("") && !isPurchaseQuantityComplete("  "));
  ok("miktar: 'bilmiyorum' tamamlamaz", !isPurchaseQuantityComplete("bilmiyorum"));

  /* 2026-11-30 (kurucu: "Kaç adetleri gereksiz sorulacak olan ... kaldır"):
     tamir, bakım, montaj, yazılım ve kiralama satın alma değildir; miktar
     ne sorulur ne yayını kilitler. Ürün arayan için kapı aynen durur. */
  const nonPurchaseCases: Array<[string, string, string | null, string]> = [
    ["klima bakımı", "appliances", "service", "klima bakımı"],
    ["televizyon tamiri", "technology", "service", "televizyon tamiri"],
    ["kurumsal web sitesi", "technology", "software", "web sitesi yaptırmak istiyorum"],
    ["ekskavatör kiralama", "machinery", "machine", "ekskavatör kiralık operatörlü"],
  ];
  for (const [ad, categoryId, needType, rawText] of nonPurchaseCases) {
    const sch = scheduleComposerQuestions({
      categoryId,
      needType,
      rawText,
      candidates: [],
      values: { budget: "10000", city: "İstanbul / Kadıköy" },
    });
    ok(`satın alma değil (${ad}): miktar kilitlemez`, !sch.blockingFieldKeys.includes("quantity"), sch.blockingFieldKeys);
    ok(
      `satın alma değil (${ad}): yayın miktarsız açılır`,
      computeComposerPublishReadiness({
        hasUsableText: true,
        schedule: sch,
        categoryId,
        needType,
        rawText,
        budgetValue: "10000",
        cityValue: "İstanbul / Kadıköy",
        quantityValue: "",
      }).canReview === true,
    );
  }
  const purchase = scheduleComposerQuestions({
    categoryId: "machinery",
    needType: "machine",
    rawText: "Elektrikli forklift arıyorum",
    candidates: [],
    values: { budget: "10000", city: "İstanbul / Kadıköy" },
  });
  ok("satın alma (forklift): miktar sorulur ama kilitlemez (2026-12-02 kararı)",
    !purchase.blockingFieldKeys.includes("quantity") && purchase.visible.some((question) => question.fieldKey === "quantity"),
    `${purchase.blockingFieldKeys} | ${purchase.visible.map((question) => question.fieldKey)}`);

  const beforeBudget = scheduleComposerQuestions({
    categoryId: "appliances",
    needType: "product",
    candidates: [],
    values: { city: "İstanbul / Kadıköy", quantity: "1 adet" },
    fieldStates: { ...FRIDGE_STATES },
  });
  ok(
    "bütçe yokken yayını kilitleyen tek alan bütçedir",
    beforeBudget.blockingFieldKeys.join(",") === "budget",
    beforeBudget.blockingFieldKeys,
  );
  const beforeCard = buildRequestCardModel({
    facts: CARD_FACTS,
    questions: beforeBudget.blockingFieldKeys.map((fieldKey, i) => ({
      fieldKey,
      summaryLabel: beforeBudget.blockingLabels[i],
    })),
    askingFieldKey: "budget",
  });
  ok(
    "eksik bütçede sayaç 4/5 der (miktar dahil)",
    beforeCard.filledCount === 4 && beforeCard.totalCount === 5,
    JSON.stringify({ f: beforeCard.filledCount, t: beforeCard.totalCount }),
  );

  const afterBudget = scheduleComposerQuestions({
    categoryId: "appliances",
    needType: "product",
    candidates: [],
    values: { city: "İstanbul / Kadıköy", budget: "32000", quantity: "1 adet" },
    fieldStates: {
      ...FRIDGE_STATES,
      budget: { kind: "VALUE", value: "32000", provenance: "EXPLICIT_TEXT" },
    },
  });
  ok(
    "bütçe girilince yayını kilitleyen alan KALMAZ",
    afterBudget.blockingFieldKeys.length === 0,
    afterBudget.blockingFieldKeys,
  );
  ok(
    "buna rağmen Maira sormaya devam eder (atlanabilir sorular durur)",
    afterBudget.visible.length > 0,
    afterBudget.visible.map((q) => `${q.fieldKey}:${q.importance}`),
  );
  ok(
    "kalan soruların hiçbiri yayın kapısında değildir",
    afterBudget.visible.every(
      (q) => !afterBudget.blockingFieldKeys.includes(q.fieldKey),
    ),
  );

  const optional = afterBudget.visible.map((q) => ({
    key: q.fieldKey,
    label: q.summaryLabel,
  }));
  const readyCard = buildRequestCardModel({
    facts: [
      ...CARD_FACTS,
      { key: "budget", label: "Bütçe", displayValue: "32.000 TL" },
    ],
    questions: afterBudget.blockingFieldKeys.map((fieldKey, i) => ({
      fieldKey,
      summaryLabel: afterBudget.blockingLabels[i],
    })),
    optionalFields: optional,
  });
  ok(
    "zorunlular tamamsa sayaç TAMDIR (5/5, miktar dahil)",
    readyCard.filledCount === readyCard.totalCount &&
      readyCard.totalCount === 5,
    JSON.stringify({ f: readyCard.filledCount, t: readyCard.totalCount }),
  );
  ok(
    "atlanabilir sorular kart satırı DEĞİL, chip'tir",
    readyCard.rows.every((r) => r.value !== null) &&
      readyCard.extras.length === optional.length &&
      optional.length > 0,
    JSON.stringify({
      rows: readyCard.rows.map((r) => r.key),
      extras: readyCard.extras.map((e) => e.key),
    }),
  );
  ok(
    "yayın kapısı bu durumda AÇIKTIR",
    computeComposerPublishReadiness({
      hasUsableText: true,
      schedule: afterBudget,
      categoryId: "appliances",
      budgetValue: "32000",
      cityValue: "İstanbul / Kadıköy",
      quantityValue: "1 adet",
    }).canReview === true,
  );

  /*
   * MUTASYON KONTROLÜ — KUSURUN KENDİSİ. Eski kural (görünür soruların
   * "optional" olmayanlarını satır yaz) geri getirilirse payda şişer ve
   * yayına hazır talep eksik görünür. Kapı bunu görmeli.
   */
  const mutated = buildRequestCardModel({
    facts: [
      ...CARD_FACTS,
      { key: "budget", label: "Bütçe", displayValue: "32.000 TL" },
    ],
    questions: afterBudget.visible
      .filter((q) => q.importance !== "optional")
      .map((q) => ({ fieldKey: q.fieldKey, summaryLabel: q.summaryLabel })),
  });
  ok(
    "mutasyon: eski kural sayacı şişirir (4/7) ve kapı bunu yakalar",
    mutated.totalCount > mutated.filledCount && mutated.totalCount >= 6,
    JSON.stringify({ f: mutated.filledCount, t: mutated.totalCount }),
  );
}

/* ------------------------------------------------------------------ */
console.log("B3) Kart başlığı kısadır — marka + ürün");

{
  const LONG = "Arçelik Buzdolabı arıyorum - Kadıköy, İstanbul";
  const short = composeRequestCardTitle({
    brand: "Arçelik",
    productType: "Buzdolabı",
    fallbackTitle: LONG,
  });
  ok("marka + ürün kısa başlığı verir", short === "Arçelik buzdolabı", short);
  ok(
    "kısa başlıkta konum geçmez",
    !/Kadıköy|İstanbul/.test(short) && !/arıyorum/i.test(short),
    short,
  );
  ok(
    "marka yoksa ürün adı yazılır",
    composeRequestCardTitle({ productType: "Buzdolabı", fallbackTitle: LONG }) ===
      "Buzdolabı",
  );
  ok(
    "ürün bilinmiyorsa mevcut başlığa düşülür (uydurma yok)",
    composeRequestCardTitle({ brand: "Arçelik", fallbackTitle: LONG }) === LONG,
  );
  ok(
    "kısaltma bozulmaz",
    composeRequestCardTitle({
      brand: "Samsung",
      productType: "LED TV",
      fallbackTitle: LONG,
    }) === "Samsung LED TV",
  );
  ok(
    "marka ürün adının içindeyse iki kez yazılmaz",
    composeRequestCardTitle({
      brand: "Arçelik",
      productType: "Arçelik Buzdolabı",
      fallbackTitle: LONG,
    }) === "Arçelik Buzdolabı",
  );
  /* MUTASYON: ürün boş/boşluk ise kısa başlık uydurulmaz. */
  ok(
    "mutasyon: boş ürün kısa başlık üretmez",
    composeRequestCardTitle({
      brand: "Arçelik",
      productType: "   ",
      fallbackTitle: LONG,
    }) === LONG,
  );
}

/* ------------------------------------------------------------------ */
console.log("B4) Yayın başlığı ile kart başlığı AYNI kaynaktan gelir");

/**
 * NEDEN BU BÖLÜM VAR (2026-09-25 akşam). B3 yalnız kart yüzeyini ölçüyordu;
 * TEDARİKÇİNİN gördüğü yayın başlığını `composeRequestTitle` üretiyor ve ikisi
 * ayrışıyordu. Ölçüldü: "Arçelik buzdolabı arıyorum, Kadıköy" cümlesinde kart
 * "Arçelik buzdolabı" gösterirken yayın başlığı "Arçelik buzdolabı Kadıköy"
 * oluyordu — ham metin yedeği ilk altı sözcüğü alıyor ve KONUM da o altıya
 * giriyordu. "Buzdolabı arıyorum, Bosch hariç" ise "Buzdolabı Bosch hariç"
 * üretiyordu: kullanıcının REDDETTİĞİ marka başlıkta duruyordu.
 *
 * Kullanıcının kartta onayladığı başlık ile yayınlanan başlığın farklı olması
 * bir görünüm kusuru değil, onayın geçersizleşmesidir.
 */
{
  const titleOf = (rawText: string, values: Record<string, string> = {}) =>
    composeRequestTitle({
      categoryId: "",
      rawText,
      attributes: values,
      fieldValues: values,
    });

  ok(
    "konum yayın başlığına girmez",
    titleOf("Arçelik buzdolabı arıyorum, Kadıköy") === "Arçelik buzdolabı",
    titleOf("Arçelik buzdolabı arıyorum, Kadıköy"),
  );
  ok(
    "semt adı da yayın başlığına girmez",
    !/Topkapı/i.test(titleOf("Kartvizit arıyorum, Topkapı")),
    titleOf("Kartvizit arıyorum, Topkapı"),
  );
  ok(
    "reddedilen marka yayın başlığına girmez",
    !/Bosch/i.test(titleOf("Buzdolabı arıyorum, Bosch hariç")),
    titleOf("Buzdolabı arıyorum, Bosch hariç"),
  );
  /* Marka + ürün biliniyorsa iki yüzey BİREBİR aynı dizeyi verir. */
  const values = { brand: "Arçelik", productType: "Buzdolabı" };
  ok(
    "marka + ürün biliniyorsa iki başlık birebir aynıdır",
    titleOf("Arçelik buzdolabı arıyorum, Kadıköy", values) ===
      composeRequestCardTitle({
        brand: "Arçelik",
        productType: "Buzdolabı",
        fallbackTitle: "Arçelik buzdolabı arıyorum, Kadıköy",
      }),
    titleOf("Arçelik buzdolabı arıyorum, Kadıköy", values),
  );
  /* MUTASYON: hiçbir yapı yoksa başlık uydurulmaz. */
  ok(
    "mutasyon: boş metin başlık uydurmaz",
    titleOf("   ") === "Yeni talep",
    titleOf("   "),
  );
}

/* ------------------------------------------------------------------ */
console.log(
  "B5) Kullanıcıya gösterilen başlık kısadır — konum ve arama fiili girmez",
);

/**
 * NEDEN BU BÖLÜM VAR (2026-09-26). B4 yalnız `composeRequestTitle`i ölçüyordu;
 * `/talep` sayfası ise onun ÜSTÜNE kendi kuralını koyuyordu: üretilmiş doğal
 * cümleyi başlık yapıyor ve sonuna konumu ekliyordu. Ölçülen kusur:
 *   "Kadıköy'de kiralık 3+1, eşyasız, 60 bin TL'ye kadar"
 *     → "kiralık 3+1 konut arıyorum - Kadıköy, İstanbul"
 * Kural 1e (`4d6d587`) konumun ve olumsuzlamanın başlığa girmemesini, arama
 * fiilinin düşmesini söylüyor. 14 cümlede ölçüldü: konum 12/14, arama fiili
 * 14/14 başlıkta duruyordu.
 *
 * Bu bölüm üretim yolunu ölçer: gerçek anlama sonucundan (`createTextOnlyState`)
 * üretilmiş doğal cümle + `composeRequestTitle` → `resolveSuggestedRequestTitle`.
 * Kendi karar kopyası kurulmaz.
 */
{
  const ARAMA_FIILI =
    /\b(arıyorum|ariyorum|istiyorum|lazım|lazim|aranıyor|bastırmak|bastirmak)\b/iu;

  /** Üretim yolu: sayfanın verdiği girdilerin aynısı. */
  const uretimBasligi = (rawText: string) => {
    const state = createTextOnlyState(rawText);
    const categoryId = state.categoryId ?? "";
    const category = resolveRequestCategory(categoryId, undefined);
    const values: Record<string, string> = {};
    for (const [key, field] of Object.entries(state.fields ?? {})) {
      const value = (field as { value?: string } | undefined)?.value;
      if (value) values[key] = value;
    }
    const autoTitle = composeRequestTitle({
      categoryId,
      rawText,
      attributes: values,
      fieldValues: values,
      city: values.city ?? "",
      fields: category?.fields,
    });
    const composedText = (
      state.lastComposedText ?? composeNaturalRequestText(state)
    ).trim();
    return {
      title: resolveSuggestedRequestTitle({
        categoryId,
        rawText,
        composedText,
        autoTitle,
        yearValues: {
          yearMin: values.yearMin,
          yearMax: values.yearMax,
          modelYear: values.modelYear,
        },
        resolvedPlace: values.city ?? values.location ?? "",
        subject: titleSubjectFromFields(state.fields),
      }),
      composedText,
      autoTitle,
      categoryId,
    };
  };

  /** Emlak, otomotiv ve genel — en az on cümle. */
  const CUMLELER = [
    "Kadıköy'de kiralık 3+1, eşyasız, 60 bin TL'ye kadar",
    "Ankara Çankaya'da kiralık 3+1 daire arıyorum",
    "İstanbul Beşiktaş'ta satılık 2+1 daire arıyorum",
    "Kadıköy'de kiralık dükkan arıyorum",
    "İzmir Bornova'da kiralık depo arıyorum",
    "Egea için 4 kış lastiği, takma dahil, Ümraniye",
    "2018 ve üzeri Fiat Egea arıyorum, Bursa",
    "Arçelik buzdolabı arıyorum, İstanbul Kadıköy",
    "Bosch çamaşır makinesi lazım, Ankara",
    "500 adet kartvizit bastırmak istiyorum, Topkapı",
    "Ofis boyama hizmeti arıyorum, Şişli",
    "Buzdolabı arıyorum, Bosch hariç",
  ];

  for (const cumle of CUMLELER) {
    const { title } = uretimBasligi(cumle);
    const place = findProvinceAndDistrictInText(cumle);
    /* Kurucu, 2026-12-02: yer adı her başlıkta, sonda ve virgülle durur (önceki karar başlığa sokmuyordu). */
    const yer = place?.ilce || place?.il || "";
    const konumSonda = !yer || title.toLocaleLowerCase("tr-TR").endsWith(`, ${yer.toLocaleLowerCase("tr-TR")}`);
    ok(`konum başlığın sonunda — "${cumle.slice(0, 34)}"`, konumSonda, title);
    ok(
      `arama fiili başlıktan düşüyor — "${cumle.slice(0, 34)}"`,
      !ARAMA_FIILI.test(title),
      title,
    );
    ok(`başlık boş kalmıyor — "${cumle.slice(0, 34)}"`, title.trim().length >= 3, title);
    /* Kurucu, 2026-12-02: adet, durum, özellik ve yer başlığa girer; sınır sözcük değil 70 karakterdir. */
    ok(
      `başlık kısa kalıyor — "${cumle.slice(0, 34)}"`,
      title.length <= 70,
      title,
    );
  }

  /* Emlak başlığı kurucunun istediği iki biçimden birine denk gelir. */
  ok(
    "emlak başlığı videodaki biçimde",
    uretimBasligi("Kadıköy'de kiralık 3+1, eşyasız, 60 bin TL'ye kadar").title ===
      "Kiralık 3+1 konut, Kadıköy",
    uretimBasligi("Kadıköy'de kiralık 3+1, eşyasız, 60 bin TL'ye kadar").title,
  );
  /* Reddedilen marka başlıkta durmaz, kalan bağlaç da bırakılmaz. */
  ok(
    "reddedilen marka ve artık bağlaç başlıkta kalmıyor",
    uretimBasligi("Buzdolabı arıyorum, Bosch hariç").title === "Buzdolabı",
    uretimBasligi("Buzdolabı arıyorum, Bosch hariç").title,
  );
  /* Temizlik yazımı küçültmez: kanonik ürün adı büyük harfini korur. */
  ok(
    "temizlik kanonik yazımı küçültmüyor",
    /Kartvizit/.test(
      uretimBasligi("500 adet kartvizit bastırmak istiyorum, Topkapı").title,
    ),
    uretimBasligi("500 adet kartvizit bastırmak istiyorum, Topkapı").title,
  );
  /* Başlık kendini tekrar etmez ("… hizmeti … hizmeti"). */
  ok(
    "hizmet başlığı kendini tekrar etmiyor",
    !titleRepeatsContent(uretimBasligi("Ofis boyama hizmeti arıyorum, Şişli").title),
    uretimBasligi("Ofis boyama hizmeti arıyorum, Şişli").title,
  );
  /* İl adıyla çakışan ürün sözcüğü silinmez ("Ağrı kesici"). */
  ok(
    "il adıyla çakışan ürün sözcüğü korunuyor",
    /Ağrı kesici/.test(uretimBasligi("Ağrı kesici ilaç arıyorum, İstanbul").title),
    uretimBasligi("Ağrı kesici ilaç arıyorum, İstanbul").title,
  );

  /**
   * MUTASYON KONTROLÜ — kusurun KENDİSİ üretilir.
   *
   * Kaldırılan kural birebir geri konur (son süzgeç atlanır, sonuna konum
   * eklenir) ve yukarıdaki iki kapının bu çıktıyı REDDETTİĞİ gösterilir.
   * Reddetmezse kapılar her zaman yeşil olurdu.
   */
  {
    const cumle = "Kadıköy'de kiralık 3+1, eşyasız, 60 bin TL'ye kadar";
    const { composedText } = uretimBasligi(cumle);
    const place = findProvinceAndDistrictInText(cumle);
    const mutant = `${composedText.replace(/[.!\s]+$/u, "")} - ${place?.ilce}, ${place?.il}`;
    ok(
      "mutasyon: konum eklenen başlık kapıdan geçmiyor",
      Boolean(place) && textMentionsPlace(mutant, place!.ilce),
      mutant,
    );
    ok(
      "mutasyon: arama fiili bırakılan başlık kapıdan geçmiyor",
      ARAMA_FIILI.test(mutant),
      mutant,
    );
    ok(
      "mutasyon: uzun başlık kısalık kapısından geçmiyor",
      mutant.split(/\s+/u).filter(Boolean).length > 6,
      mutant,
    );
  }

  /* Sayfa kendi başlık kuralını TUTMUYOR. */
  const pageSrc = strip(read("src/app/talep/page.tsx"));
  ok(
    "sayfa başlığı tek yetkiliden okuyor",
    Boolean(pageSrc && /resolveSuggestedRequestTitle\(/.test(pageSrc)),
  );
  ok(
    "sayfa başlığa konum eklemiyor",
    Boolean(pageSrc && !/locationLabel/.test(pageSrc)),
  );
  ok(
    "sayfa ikinci bir başlık kuralı tutmuyor",
    Boolean(
      pageSrc &&
        !/function\s+title(?:PreservesRequestSubject|RepeatsContent|HasMeaningfulSubject)/.test(
          pageSrc,
        ),
    ),
  );
}

/* ------------------------------------------------------------------ */
console.log("C) Yayın sonucu — PENDING_REVIEW 'yayında' demez (D-0032)");

{
  const held = publishOutcomeFrom({
    status: "PENDING_REVIEW",
    publishedAt: null,
  });
  ok("inceleme bekleyen talep 'pending_review' döner", held.kind === "pending_review");
  ok(
    "inceleme metninde 'yayında' geçmez",
    !/yayında/i.test(`${held.badge} ${held.headline} ${held.detail}`),
    held,
  );

  const live = publishOutcomeFrom({
    status: "PUBLISHED",
    publishedAt: "2026-09-25T10:00:00.000Z",
  });
  ok("yayınlanan talep 'published' döner", live.kind === "published");
  ok("yayın metni 'yayında' der", /yayında/i.test(live.headline), live);

  /* MUTASYON: publishedAt boşsa durum ne olursa olsun yayında denmez. */
  ok(
    "mutasyon: publishedAt boşken 'yayında' denmez",
    publishOutcomeFrom({ status: "PUBLISHED", publishedAt: null }).kind ===
      "pending_review",
  );
}

/* ------------------------------------------------------------------ */
console.log("D) Kaynak sınırları — tasarımın dokunulmaz maddeleri");

const page = strip(read("src/app/talep/page.tsx"));
const card = strip(read("src/components/request/talep/RequestCardPanel.tsx"));
const titleComposerSrc = strip(read("src/lib/ai/request-text-composer.ts"));
const start = strip(read("src/components/request/talep/TalepStartPanel.tsx"));
const sheet = strip(read("src/components/request/talep/CategorySheet.tsx"));
const questions = strip(
  read("src/components/request/v2/FocusedQuestionsPanel.tsx"),
);
const surfaces = [
  ["page", page],
  ["RequestCardPanel", card],
  ["TalepStartPanel", start],
  ["CategorySheet", sheet],
  ["FocusedQuestionsPanel", questions],
] as const;

ok(
  "yeni yüzeylerin hepsi okunabiliyor",
  surfaces.every(([, src]) => src != null),
  surfaces.filter(([, src]) => src == null).map(([ad]) => ad),
);

for (const [ad, src] of surfaces) {
  ok(
    `${ad}: koyu tema sınıfı yok`,
    Boolean(src && !/\bdark:/.test(src) && !/prefers-color-scheme/.test(src)),
  );
}

ok(
  "soru yüzeyine sabit ₺ aralığı gömülmemiş",
  Boolean(
    questions &&
      !/\d[\d.]*\s*(?:₺|TL)['’]?(?:ye|ya)?\s*kadar/i.test(questions) &&
      !/\d+\s*[–-]\s*\d+\s*bin\s*(?:₺|TL)/i.test(questions),
  ),
);
ok(
  "sayfada sabit bütçe ön ayar listesi kalmadı",
  Boolean(page && !/BUDGET_PRESETS/.test(page)),
);

ok(
  "talepte görsel yükleme yolu yok",
  surfaces.every(
    ([, src]) =>
      !src || (!/type="file"/.test(src) && !/FormData\(/.test(src)),
  ),
);

ok(
  "Maira tam ekran sahnesi /talep'ten kaldırıldı",
  Boolean(page && !/MairaStage/.test(page) && !/MairaHandoffScene/.test(page)),
);
ok(
  "görünüm anahtarı (form ⇄ Maira) kalmadı",
  /* Sınır `\b` ile: "publishReviewModel" gibi adlar yanlış yakalanmasın. */
  Boolean(page && !/\bviewMode\b/.test(page)),
);

/* 2026-11-30 (kurucu): kartın fotoğraf şeridi "görüntü olarak çok
   anlaşılmaz" bulundu ve kategori simgeli sade başlıkla değişti. Ölçülen
   şey aynı: kartın görseli kanonik kategori kaydından gelir, kart kendi
   görselini uydurmaz. */
ok(
  "kart kategori görselini kanonik kayıttan okur",
  Boolean(card && /getCategoryVisual/.test(card) && /visual\.icon/.test(card) && !/next\/image/.test(card)),
);
ok(
  "değiştirilebilen her satırda ok her zaman görünür (yalnız hover değil)",
  Boolean(
    card &&
      /data-testid="talep-card-row-chevron"/.test(card) &&
      !/hidden h-4 w-4 shrink-0 text-\[#0f766e\]\/0/.test(card),
  ),
);
ok(
  "kategori paneli kendi kategori listesini kurmaz",
  Boolean(
    sheet &&
      !/REQUEST_CATEGORIES/.test(sheet) &&
      !/request-category-engine/.test(sheet),
  ),
);
ok(
  "başlangıç ekranı kendi çıkarımını yapmaz",
  Boolean(
    start &&
      !/understandRequest/.test(start) &&
      !/request-understanding/.test(start),
  ),
);
ok(
  "kart satırları kanonik soru köprüsüne bağlanıyor",
  Boolean(page && /onAskField=\{/.test(page) && /resolveAnswerEditQuestion/.test(page)),
);

/*
 * ZORUNLULUK KARARI SAYFADA İCAT EDİLMEZ. Kart satırları kanonik
 * `blockingFieldKeys` listesinden gelir; "importance optional değilse satır
 * yaz" kuralı geri dönerse bu kapı kırmızıya döner.
 */
ok(
  "kart eksik satırları kanonik engelleyen alan listesinden gelir",
  Boolean(page && /blockingFieldKeys\.map\(/.test(page)),
);
ok(
  "kart satırı kuralı soru önem derecesine göre yazılmıyor",
  Boolean(page && !/question\.importance !== "optional"/.test(page)),
);
/*
  2026-11-30 bilerek güncellendi: kart artık kendi kısa başlığını kurmuyor,
  yayın başlığını gösteriyor (kurucu: kart ile yayın başlığı tutmuyordu).
  Kısa başlık türeticisi yayın başlığının özne korumasında yaşıyor; kapı
  onu orada ölçer.
*/
ok(
  "kısa başlık türeticisi yayın başlığının özne korumasında kullanılır",
  Boolean(
    titleComposerSrc &&
      /function enforceTitleSubject[\s\S]*?composeRequestCardTitle\(\{/.test(titleComposerSrc),
  ),
);
ok(
  "yayın başlığı üreticisi bu işte DEĞİŞTİRİLMEDİ (kart yalnız gösterir)",
  Boolean(card && !/composeRequestTitle/.test(card)),
);
ok(
  "kart 'Yayına hazır'ı kanonik readiness'ten okur, kendi hesaplamaz",
  Boolean(
    card &&
      /data-meter-ready/.test(card) &&
      /complete && ready/.test(card) &&
      !/canReview|computeComposerPublishReadiness/.test(card),
  ),
);
ok(
  "'İsteğe bağlı' rozeti kanonik zorunlu alan listesine bağlı",
  Boolean(
    questions &&
      /requiredFieldKeys/.test(questions) &&
      /composer-question-optional/.test(questions),
  ),
);

/* ------------------------------------------------------------------ */
/*
 * MAIRA'NIN YÜZÜ — KADRAJ. Küçük kutuda portre kadrajı istenir; onaylanan
 * KOYU/tam kadrajın değerleri CONFIG'den TÜRER, ikinci bir kopya tutulmaz.
 */
const scene = strip(read("src/lib/maira/contour-scene.ts"));
const sceneView = strip(read("src/components/request/maira/MairaContourScene.tsx"));
const face = strip(read("src/components/request/talep/MairaFace.tsx"));

ok(
  "sahne kaynakları okunabiliyor",
  Boolean(scene && sceneView && face),
);
ok(
  "tam kadraj onaylanan CONFIG değerlerinden TÜRER (kopya sayı yok)",
  Boolean(
    scene &&
      /full:\s*\{\s*camTargetY:\s*CONFIG\.camTargetY,\s*camDist:\s*CONFIG\.camDist\s*\}/.test(
        scene,
      ),
  ),
);
ok(
  "portre kadrajı yalnız bakılan yükseklik + mesafeyi değiştirir",
  Boolean(
    scene &&
      /portrait:\s*\{\s*camTargetY:\s*[\d.]+,\s*camDist:\s*[\d.]+\s*\}/.test(scene),
  ),
);
ok(
  "varsayılan kadraj tamdır (koyu sahne yolu değişmez)",
  Boolean(
    scene &&
      /opts\.framing \?\? "full"/.test(scene) &&
      sceneView &&
      /framing = "full"/.test(sceneView),
  ),
);
ok(
  "/talep yüzü portre kadrajıyla açık zeminde kurulur",
  Boolean(face && /framing="portrait"/.test(face) && /appearance="light"/.test(face)),
);
ok(
  "yer tutucu halkalarda gövde/omuz yayı kalmadı",
  Boolean(face && !/<path/.test(face)),
);
ok(
  "kanıt karesi uygulanan kadrajı kendi söyler",
  Boolean(sceneView && /dataset\.framing/.test(sceneView)),
);

/* ------------------------------------------------------------------ */
/**
 * E) TANITIM VİDEOSUNDAKİ SADELİK — YENİ KAPILAR (kurucu, 2026-09-25).
 *
 * Her kapı bir kaynak ŞEKLİNİ ölçer ve hemen ardından kusurun kendisini
 * üretir: ilgili kaynak dizesi eski hâline "geri döndürülür" ve kapının
 * kırmızıya döndüğü gösterilir. Böylece hiçbiri her zaman yeşil kalmaz.
 */
console.log("E) Videodaki sadelik — kart, soru alanı, yayın anı");

const publishStatusSrc = strip(read("src/lib/request/publish-result-status.ts"));

/** Kapı yordamları: aynı ölçüm hem gerçek kaynağa hem mutasyona uygulanır. */
const gate = {
  /** (b) Kategori doğrulaması karttan çıktı, tek soru alanında. */
  cardHasNoCategoryQuestion: (cardSrc: string, pageSrc: string) =>
    /*
      Kart kategori SORUSUNU taşımaz. D-0047'de karta tek bir GÖRÜNÜRLÜK
      bayrağı eklendi (`categoryStepOpen` → "Değiştir" düğmesinin
      `aria-expanded` değeri); o bayrak adımın kendisi değildir ve kapının
      ölçtüğü şeyi değiştirmez. Bu yüzden kapı adımın kendisine bakar:
      modelin taşınması, eylemin çağrılması ya da etiketlerin yazılması.
    */
    !/categoryStep(?!Open\b)/.test(cardSrc) &&
    !/onCategoryAction/.test(cardSrc) &&
    !/confirmLabel|rejectLabel/.test(cardSrc) &&
    /<CategoryConfirmationCard[\s\S]*?onAction=\{applyCategoryConfirmation\}/.test(
      pageSrc,
    ),
  /**
   * (c) Yayın butonu kaynakta isteğe bağlı bölümden ÖNCE kurulur. Görünümde
   * yeri 2026-12-03'te değişti (kurucu): telefonda ekranın altına sabittir,
   * masaüstünde talep kartının altındadır (verify-talep-optional-layout-v1).
   * Buradaki kapı kaynak sırasını ve bölümün açılma kuralını ölçer. Bölüm kapalı doğar;
   * yalnız öne çıkarılan soru varken açık gelir (kurucu, 2026-12-02: "orası
   * gözden kaçıyor"; önceki beklenti "her zaman kapalı doğar" idi).
   */
  publishAboveOptional: (pageSrc: string) => {
    const cta = pageSrc.indexOf('data-testid="composer-review-cta"');
    const details = pageSrc.indexOf('data-testid="composer-optional-details"');
    return (
      cta >= 0 &&
      details > cta &&
      /const \[optionalOpen, setOptionalOpen\] = useState\(false\)/.test(pageSrc) &&
      /const optionalOpenEffective =\s*optionalOpen \|\| \(!optionalClosedByUser && composerReadiness\.canReview && recommendedQuestions\.length > 0\)/.test(pageSrc) &&
      /open=\{optionalOpenEffective\}/.test(pageSrc) &&
      /showQuestionInDetails[\s\S]{0,400}?optionalOpen/.test(pageSrc)
    );
  },
  /**
   * (g) SIRA: kategori onayı beklerken yayın butonu ekranın dibine
   * KENETLENMEZ (2026-09-26). DOM sırası zaten doğruydu; kusur, telefonda
   * kenetlenmiş (position: fixed) butonun akıştan çıkıp sorunun ÜSTÜNE
   * oturmasıydı. Kenetleme koşulu bu yüzden kategori adımına bağlıdır ve alt
   * pay da aynı koşulu okur.
   */
  publishDockYieldsToCategory: (pageSrc: string) => {
    const dock = pageSrc.indexOf('data-testid="composer-publish-dock"');
    if (dock < 0) return false;
    const block = pageSrc.slice(dock, dock + 1200);
    return (
      /data-docked=\{\s*categoryStepActive\s*\?\s*"inline"/.test(block) &&
      /* 2026-12-03: masaüstünde yayın düğmesi kartın altına taşındı; bu blok
         masaüstünde gizlidir ("lg:hidden"). Telefondaki kenetleme koşulu ve
         alt pay aynı kaldı; pay, düğmenin altındaki bilgi satırı varken büyür. */
      /categoryStepActive\s*\?\s*"lg:hidden"\s*:\s*`lg:hidden max-lg:fixed/.test(block) &&
      /* 2026-12-06: telefonda kart sorunun altına indi; alt pay soru ile kart
         arasında boşluk açmasın diye sayfanın gerçek sonuna, ikincil alana
         taşındı. Koşul aynı: kategori adımı açıkken pay yok. */
      /data-testid="talep-secondary-zone"[\s\S]{0,200}?categoryStepActive\s*\?\s*""\s*:\s*hasOptionalQuestions\s*\?\s*"max-lg:pb-\[114px\]"\s*:\s*"max-lg:pb-\[86px\]"/.test(
        pageSrc,
      ) &&
      /* Soru kaynakta da butondan ÖNCE kurulur. */
      pageSrc.indexOf("<CategoryConfirmationCard") <
        pageSrc.indexOf('data-testid="composer-review-cta"')
    );
  },
  /**
   * (d) "Yayında" görüntüsü yalnız published durumunda kurulur: onay işareti
   * de, mono satır da aynı koşula bağlıdır ve metin sunucudan gelen kanonik
   * sonuçtan okunur (sayfa kendi cümlesini yazmaz).
   */
  publishedOnlyWhenPublished: (pageSrc: string) =>
    /publishOutcome\.kind === "published"[\s\S]{0,400}?<Check/.test(pageSrc) &&
    /publishOutcome\.kind === "published"\s*\?\s*"Teklif geldikçe burada görünecek"/.test(
      pageSrc,
    ) &&
    /\{publishOutcome\.headline\}/.test(pageSrc),
  /** (e) Teslim sınırı: gönderim dili yok. */
  noDeliveryVerbs: (...sources: string[]) =>
    sources.every((src) => !/ulaştı|iletildi|gönderildi/i.test(src)),
  /** (f) "Tüm alt kategoriler" yer tutucusu hiçbir yüzeyde yok. */
  noSubcategoryPlaceholder: (...sources: string[]) =>
    sources.every((src) => !/Tüm alt kategoriler/.test(src)),
};

ok(
  "(b) kart kategori sorusu taşımaz; doğrulama tek soru alanında aynı eylemi çağırır",
  Boolean(card && page && gate.cardHasNoCategoryQuestion(card, page)),
);
ok(
  "mutasyon: kategori kutusu karta geri konursa kapı kırmızı olur",
  Boolean(
    card &&
      page &&
      !gate.cardHasNoCategoryQuestion(
        `${card}\n categoryStep.confirmLabel; onCategoryAction({ kind: "confirm" });`,
        page,
      ),
  ),
);

ok(
  "(c) yayın butonu isteğe bağlı bölümün ÜSTÜNDE; bölüm yalnız öne çıkarılan soru varken açık doğar",
  Boolean(page && gate.publishAboveOptional(page)),
);
ok(
  "mutasyon: isteğe bağlı bölüm varsayılan açık olursa kapı kırmızı olur",
  Boolean(
    page &&
      !gate.publishAboveOptional(
        page.replace(
          "const [optionalOpen, setOptionalOpen] = useState(false)",
          "const [optionalOpen, setOptionalOpen] = useState(true)",
        ),
      ),
  ),
);
ok(
  "mutasyon: bölüm butonun ÜSTÜNE alınırsa kapı kırmızı olur",
  Boolean(
    page &&
      !gate.publishAboveOptional(
        `data-testid="composer-optional-details"\n${page}`,
      ),
  ),
);

ok(
  "(g) kategori onayı beklerken yayın butonu kenetlenmez, soru üstte kalır",
  Boolean(page && gate.publishDockYieldsToCategory(page)),
);
ok(
  "mutasyon: buton her durumda kenetlenirse kapı kırmızı olur",
  Boolean(
    page &&
      !gate.publishDockYieldsToCategory(
        page.replace(
          /data-docked=\{\s*categoryStepActive\s*\?\s*"inline"[\s\S]*?\}/,
          'data-docked={keyboardOpen ? "hidden" : "visible"}',
        ),
      ),
  ),
);

ok(
  "(d) 'yayında' görüntüsü yalnız published durumunda kurulur",
  Boolean(page && gate.publishedOnlyWhenPublished(page)),
);
ok(
  "mutasyon: onay işareti koşulsuz çizilirse kapı kırmızı olur",
  Boolean(
    page &&
      !gate.publishedOnlyWhenPublished(
        page.replace(/publishOutcome\.kind === "published"/g, "true"),
      ),
  ),
);

const publishSurfaces = [page, publishStatusSrc].filter(
  (src): src is string => src != null,
);
ok(
  "(e) yayın sonrası metinde 'ulaştı / iletildi / gönderildi' yok",
  publishSurfaces.length === 2 && gate.noDeliveryVerbs(...publishSurfaces),
);
ok(
  "mutasyon: gönderim dili geri gelirse kapı kırmızı olur",
  !gate.noDeliveryVerbs(
    ...publishSurfaces,
    "Talebin 42 tedarikçiye iletildi.",
  ),
);

const cardSurfaces = [card, page, start].filter(
  (src): src is string => src != null,
);
ok(
  "(f) 'Tüm alt kategoriler' yer tutucusu hiçbir kartta görünmez",
  cardSurfaces.length === 3 && gate.noSubcategoryPlaceholder(...cardSurfaces),
);
ok(
  "mutasyon: yer tutucu geri gelirse kapı kırmızı olur",
  !gate.noSubcategoryPlaceholder(
    ...cardSurfaces,
    '{leafLabel ?? "Tüm alt kategoriler"}',
  ),
);

/* ------------------------------------------------------------------ */
/**
 * E2) BAŞLANGIÇ EKRANI VE HAREKET DİLİ.
 *
 * Videodaki ilk an: büyük yüz, mono `MAIRA`, "Tek cümle yaz." ve kutu. Kutunun
 * altındaki açıklama ile ipucu satırı kalktı. Süreler tek tabloda toplandı.
 */
console.log("E2) Başlangıç ekranı ve hareket dili");

const motion = strip(read("src/lib/motion/talep-motion.ts"));
const voice = strip(read("src/components/request/talep/MairaVoice.tsx"));

ok("hareket tablosu okunabiliyor", motion != null);
ok(
  "başlangıç başlığı 'Tek cümle yaz.' ve placeholder 'Ne arıyorsun?'",
  Boolean(
    start &&
      /Tek cümle yaz\./.test(start) &&
      /placeholder="Ne arıyorsun\?"/.test(start),
  ),
);
ok(
  "kutunun altındaki açıklama ve ipucu satırı kalktı",
  Boolean(
    start &&
      !/Maira eksik kalanı sorar/.test(start) &&
      !/Marka, adet, konum yazarsan/.test(start),
  ),
);
ok(
  "telefonda yüz 240px, masaüstünde 380px",
  Boolean(start && /size=\{240\}/.test(start) && /size=\{380\}/.test(start)),
);
ok(
  "yüzün altında mono MAIRA etiketi var",
  Boolean(start && /talep-start-maira-mark/.test(start)),
);

/**
 * TELEFON HİZASI (D-0046, 2026-09-26) — kurucu kararı: telefonda başlangıç
 * ekranı videodaki gibi ORTALIDIR, masaüstü DEĞİŞMEZ.
 *
 * Neden kaynak üzerinden de ölçülüyor: gerçek hiza tarayıcıda geometriyle
 * ölçülür (`qa-talep-ui-browser-v1.cjs`, 390/1280), ama o geçiş bir sunucu
 * ister. Burada kararın KENDİSİ kilitlenir; iki ayrı hizayı tek sınıf
 * dizisine sıkıştıran bir düzenleme sessizce geçemesin.
 */
{
  const mobilMark = start?.match(/<MairaMark[^>]*size=\{240\}[^>]*\/>/)?.[0] ?? null;
  const masaustuMark =
    start?.match(/<MairaMark[^>]*size=\{380\}[^>]*\/>/)?.[0] ?? null;
  const h1 = start?.match(/<h1[\s\S]*?>/)?.[0] ?? null;

  ok(
    "telefon başlangıcı: yüz + MAIRA etiketi ortalı",
    Boolean(mobilMark && /align="center"/.test(mobilMark)),
    mobilMark,
  );
  ok(
    "telefon başlangıcı: yüzde yatay kaydırma sınıfı kalmadı",
    /* Sınır boşluk DEĞİL tırnak da olabilir: `className="-ml-3 lg:hidden"`. */
    Boolean(mobilMark && !/(?:^|[\s"'`])-?m[lrx]-/.test(mobilMark)),
    mobilMark,
  );
  ok(
    "telefon başlangıcı: 'Tek cümle yaz.' başlığı ortalı",
    Boolean(h1 && /(?:^|\s|")text-center(?:\s|")/.test(h1)),
    h1,
  );
  /* MASAÜSTÜ DEĞİŞMEZ — aynı kapı bunu da kanıtlar. */
  ok(
    "masaüstü başlangıcı: başlık sola hizalı kalır",
    Boolean(h1 && /lg:text-left/.test(h1)),
    h1,
  );
  ok(
    "masaüstü başlangıcı: sağ sütundaki yüz ortalanmadı",
    Boolean(masaustuMark && !/align="center"/.test(masaustuMark)),
    masaustuMark,
  );
  /*
    HİZA TEK PROP'TAN OKUNUR. `justify-items-*` sınıfını dışarıdan `className`
    ile ezmek Tailwind'de sıra bağımlıdır; kapı, hizanın prop'a bağlı kaldığını
    ölçer ki "ortalı" iddiası üretimde sessizce bozulmasın.
  */
  ok(
    "hiza prop'tan gelir (className ile ezilmiyor)",
    Boolean(
      start &&
        /align === "center"/.test(start) &&
        /centered \? "justify-items-center" : "justify-items-start"/.test(start),
    ),
  );
}
ok(
  "süreler tek tablodan okunur (yüzeyler kendi sayısını tutmaz)",
  Boolean(
    voice &&
      card &&
      /@\/lib\/motion\/talep-motion/.test(voice) &&
      /@\/lib\/motion\/talep-motion/.test(card) &&
      !/const REVEAL_STEP_MS/.test(voice),
  ),
);
ok(
  "her hareket yüzeyi azaltılmış hareketi sorar",
  Boolean(
    voice &&
      card &&
      page &&
      /prefersReducedMotion/.test(voice) &&
      /prefersReducedMotion/.test(card) &&
      /prefersReducedMotion\(\)/.test(page),
  ),
);
/* Sınır kaynak metninden değil, kanonik fonksiyondan ölçülür. */
ok(
  // 2026-12-06: kurucu okuma anını uzattı ("çok çabuk geçiyor"); üst sınır 3 s'den 4,5 s'e çıktı.
  "okuma anı 4,5 saniyeyi aşmaz, vurgu sayısıyla uzar ve tek vurguda cümle okunacak kadar kalır",
  readingDurationMs(50) <= 6000 &&
    readingDurationMs(1) > readingDurationMs(0) &&
    readingDurationMs(1) >= 2500 &&
    readingDurationMs(1) < 6000,
  `${readingDurationMs(0)} / ${readingDurationMs(1)} / ${readingDurationMs(50)}`,
);

/**
 * NABIZ DEKORATİFTİR. Sahne el tutamağına `pulse()` eklendi; hiçbir karar,
 * cevap ya da telemetri taşımadığı ölçülür.
 */
const sceneSrc = strip(read("src/lib/maira/contour-scene.ts"));
const faceSrc = strip(read("src/components/request/talep/MairaFace.tsx"));
ok(
  "sahne el tutamağında pulse() var ve iClickT'yi sürer",
  Boolean(
    sceneSrc &&
      /pulse: \(\) => \{/.test(sceneSrc) &&
      /uniforms\.iClickT\.value = performance\.now\(\) \/ 1000/.test(sceneSrc),
  ),
);
ok(
  "nabız yalnız görünüm taşır (cevap/telemetri değil)",
  Boolean(
    faceSrc &&
      /pulseToken/.test(faceSrc) &&
      !/onAnswer|trackComposerEvent|setManualValues/.test(faceSrc),
  ),
);

/* ------------------------------------------------------------------ */
/**
 * H) CEVAPLANAN ADIM KAPANIR, KARTTAN GERİ AÇILIR (D-0047, kurucu 2026-09-26).
 *
 * Kurucunun cümlesi: "geriye dönük kapanmadığı zaman biraz karışık oluyor;
 * seçilen şey gidebilir ama geri dönüşü olacak şekilde kalkması lazım."
 *
 * Tarayıcıda ölçülen başlangıç durumu (`sonuc7/once-*`): bloklar KALKıyordu
 * ama (a) bir karede yok oluyordu, (b) kapanışın ardından
 * `document.activeElement` her seferinde gövdeydi, (c) karttaki "Değiştir"
 * kapanan bloğu değil BAŞKA bir yüzeyi (tam ekran kategori paneli) açıyordu.
 * Bu bölümdeki kapılar bu üç kararı kilitler.
 *
 * SINIR. Hiçbiri soru otoritesine, sıraya, zorunluluğa, yayın kararına ya da
 * kategori doğrulama mantığına dokunmaz; ölçülen tek şey görünürlük, yerleşim
 * ve odak devridir.
 */
console.log("H) Cevaplanan adım kapanır, karttan geri açılır (D-0047)");

const softExit = strip(
  read("src/components/request/talep/SoftExit.tsx"),
);
ok(
  "yumuşak kapanış süresini hareket tablosundan okur",
  Boolean(
    softExit &&
      /@\/lib\/motion\/talep-motion/.test(softExit) &&
      /REVEAL_MS/.test(softExit) &&
      /EASE_REVEAL/.test(softExit) &&
      !/\b(?:300|400|460|500)\s*(?:;|,|\))/.test(
        softExit.replace(/REVEAL_MS/g, ""),
      ),
  ),
  softExit === null ? "SoftExit.tsx yok" : undefined,
);
ok(
  "azaltılmış harekette kapanış kurulmaz (atlanır, hızlandırılmaz)",
  Boolean(
    page &&
      /function startSoftExit\(name: string, node: ReactNode\) \{/.test(page) &&
      /if \(!node \|\| prefersReducedMotion\(\)\) \{\s*setClosingBlock\(null\);/.test(
        page,
      ),
  ),
);
/*
  KAPANIŞ SÜRESİ DE TEK TABLODAN. Sayfa kopyayı `REVEAL_MS` kadar tutar;
  bileşenin çizdiği animasyon aynı süreyi kullanır, iki yer ayrışamaz.
*/
ok(
  "kapanış süresi sayfada da hareket tablosundan okunur",
  Boolean(
    page &&
      /closingTimerRef\.current = window\.setTimeout\([\s\S]{0,200}?\}, REVEAL_MS\);/.test(
        page,
      ),
  ),
);
ok(
  "çekilen kopyaya ne klavye ne ekran okuyucu ne fare ulaşır",
  Boolean(
    softExit &&
      /aria-hidden/.test(softExit) &&
      /\binert\b/.test(softExit) &&
      /pointer-events-none/.test(softExit),
  ),
);
ok(
  "yumuşak kapanış karar taşımaz (cevap/telemetri/yayın yok)",
  Boolean(
    softExit &&
      !/trackComposerEvent|onAnswer|applyBrainQuestion|canReview|blockingFieldKeys/.test(
        softExit,
      ),
  ),
);
ok(
  "kategori ve soru blokları yumuşak kapanışla kalkar",
  Boolean(
    page &&
      /startSoftExit\("kategori", categoryStepNode\);/.test(page) &&
      /startSoftExit\("soru", questionPanel\);/.test(page) &&
      /<SoftExit closing=\{closingBlock\} \/>/.test(page),
  ),
);
/*
  ÇEKİLEN KOPYA CANLI BLOĞUN ALTINDA DURUR. Aksi hâlde geri açılan blokla
  çekilmekte olan kopya aynı `data-testid`'yi taşıdığı için odak ve ölçüm
  sorgusu yanlış düğümü bulur.
*/
ok(
  "çekilen kopya canlı bloğun ALTINDA çizilir",
  Boolean(
    page &&
      page.indexOf("{categoryStepNode}") <
        page.indexOf("<SoftExit closing={closingBlock} />"),
  ),
);
ok(
  "blok geri açılırken bekleyen kopya hemen silinir",
  Boolean(page && /startSoftExit\("kategori", null\);/.test(page)),
);
/*
  TEK MODEL, TEK BİLEŞEN. Onay, geri açılan onay ve seçim aynı kanonik modeli
  (`categoryStepForMaira`) çizer; sayfada ikinci bir kategori kartı çağrısı
  kalmadığı ölçülür — yoksa iki yüzey sessizce ayrışabilir.
*/
ok(
  "kategori adımı tek kanonik modelden çizilir",
  Boolean(
    page &&
      (page.match(/<CategoryConfirmationCard/g) ?? []).length === 1 &&
      /model=\{categoryStepForMaira\}/.test(page),
  ),
  page ? (page.match(/<CategoryConfirmationCard/g) ?? []).length : null,
);
/*
  GERİ AÇILIŞ KANONİK KURUCUYU KULLANIR ve yalnız "davetsiz sorma" kapılarını
  kaldırır. İkinci bir kategori modeli, ikinci bir kök listesi yoktur.
*/
ok(
  "geri açılan adım kanonik kurucudan gelir, yalnız iki kilit kapısı kalkar",
  Boolean(
    page &&
      /const categoryReopenModel = useMemo\(/.test(page) &&
      /categoryLockedByUser: false,\s*categoryUserChoice: null,/.test(page) &&
      /const categoryStepForMaira =\s*categoryConfirmation \?\? categoryReopenStep \?\? categoryChoice;/.test(
        page,
      ),
  ),
);
ok(
  "emin olunmayan kategoride Değiştir kapanan bloğu geri açar",
  Boolean(page && page.includes("onChangeCategory={categoryFixed ? undefined : reopenCategoryStep}")),
);
ok(
  "güncel ve güvenli sınıflandırmada kategori kilitlenir, metin düzenlemesi açık kalır",
  Boolean(
    page && card &&
    page.includes("categoryFixed = questionRoutingReady && !hybrid.isSyncing && !categoryLockedByUser") &&
    page.includes("schemaCategory.confident && detectedCategoryId === activeCategoryId") &&
    page.includes("categoryAgreedByAi && Boolean(aiRouteReading?.highSignature)") &&
    page.includes("if (categoryFixed) return;") &&
    card.includes(") : onChangeCategory ? (") &&
    card.includes('data-testid="talep-card-change-request"')
  ),
);
ok(
  "'Değiştir' bir aç/kapa denetimidir (aria-expanded taşır)",
  Boolean(
    card &&
      /data-testid="talep-card-change-category"/.test(card) &&
      /aria-expanded=\{categoryStepOpen\}/.test(card),
  ),
);
/*
  MODEL KURULAMADIĞINDA BOŞLUK OLMAZ: motor emin değilse "Değiştir" bugünkü
  yolunu sürdürür ve tam ekran paneli açar. Alt kategori yolu her iki durumda
  da açıktır.
*/
ok(
  "model kurulamazsa 'Değiştir' tam ekran paneli açar (boş tıklama yok)",
  Boolean(
    page &&
      /if \(!categoryReopenAvailable\) \{\s*setCategorySheet\(\{ mode: "pick", root: null \}\);/.test(
        page,
      ),
  ),
);
ok(
  "alt kategori paneline giden kapı blokta duruyor",
  Boolean(page && /data-testid="category-step-open-sheet"/.test(page)),
);
/*
  CEVAPLANAN SORU BLOĞU GERÇEKTEN KAPANIR. `askingFieldKey` temizlenmezse
  satırdan açılmış soru cevaptan sonra ekranda kalır.
*/
ok(
  "cevaplanan soru bloğu kapanır (askingFieldKey temizlenir)",
  Boolean(
    page &&
      /function closeAnsweredQuestion\(fieldKey: string\) \{/.test(page) &&
      /setAskingFieldKey\(\(current\) => \(current === fieldKey \? null : current\)\);/.test(
        page,
      ),
  ),
);
ok(
  "kapanış hem cevap hem atlama yolundan çağrılır",
  Boolean(page && (page.match(/closeAnsweredQuestion\(fieldKey\);/g) ?? []).length >= 3),
  page ? (page.match(/closeAnsweredQuestion\(fieldKey\);/g) ?? []).length : null,
);
/*
  GÖVDE SINIRLA OKUNUR. "Fonksiyondan sonraki 400 karakter" demek kapıyı
  komşu koda taşırır ve her zaman kırmızı gösterir; gövde kendi kapanış
  parantezine kadar kesilir.
*/
const closeAnsweredBody =
  page?.match(
    /function closeAnsweredQuestion\(fieldKey: string\) \{([\s\S]*?)\n {2}\}/,
  )?.[1] ?? null;
ok(
  "kapanış cevabı ya da otoriteyi değiştirmez",
  Boolean(
    closeAnsweredBody &&
      !/applyBrainQuestion|hybrid\.|setAnsweredQuestionKeys|setSkippedQuestionKeys|canReview/.test(
        closeAnsweredBody,
      ),
  ),
  closeAnsweredBody === null ? "closeAnsweredQuestion gövdesi bulunamadı" : undefined,
);
/*
  ODAK KAPANAN BLOKTAN GERİ DÖNÜŞ YOLUNA GEÇER. Hedef seçicileri kapıya
  yazılır; "odağı taşıdım" iddiası bir yorum değil, ölçülen bir dizedir.

  ŞEKİL GÜNCELLEMESİ (D-0048, 2026-09-27): geri dönüşün EN YAKIN yolu artık
  adımın katlandığı izdir; kart satırı ve karttaki "Değiştir" kaybolmadı,
  izin DOM'da olmadığı durumda (iz "+N adım"ın arkasına düştüğünde) odak yine
  onlara düşer. Kapı bu yüzden üç hedefi birlikte ölçüyor: kart satırı seçicisi
  ve kategori düğmesi hâlâ zorunlu, sıralama ise iz → kart satırı → kart.
  Ölçülen garanti daralmadı, zincire bir halka eklendi.
*/
ok(
  "kapanan bloğun odağı karttaki ilgili satıra geçer",
  Boolean(
    page &&
      /returnFocusTo === TRAIL_CATEGORY_KEY/.test(page) &&
      /\[data-testid="talep-card-change-category"\]/.test(page) &&
      /\[data-testid="talep-card-row"\]\[data-row-key="\$\{CSS\.escape\(returnFocusTo\)\}"\]/.test(
        page,
      ),
  ),
);
ok(
  "satır bulunamazsa odak yine kartta kalır (gövdeye düşmez)",
  Boolean(
    page && /\(iz \?\? hedef \?\? yedek\)\?\.focus\(\{ preventScroll: true \}\)/.test(page),
  ),
);
ok(
  "blok içinde kalan geçişlerde odak bloğun içinde kalır",
  Boolean(
    page &&
      /function focusInsideCategoryStep\(selector: string\) \{/.test(page) &&
      /focusInsideCategoryStep\(\s*'\[data-testid\^="category-root-"\]/.test(page) &&
      /focusInsideCategoryStep\('\[data-testid="category-confirmation-confirm"\]'\)/.test(
        page,
      ),
  ),
);
/*
  DUYURU TEK CANLI BÖLGEDEN GELİR ve SEÇİLEN kategoriyi söyler. Ölçüldü: kök
  seçildiğinde cümle ekrandaki eski adımın etiketini okuyordu.
*/
ok(
  "kapanış tek canlı bölgeden duyurulur",
  Boolean(
    page &&
      (page.match(/data-testid="talep-step-closed-notice"/g) ?? []).length === 1 &&
      /role="status"\s*aria-live="polite"/.test(page),
  ),
);
ok(
  "duyuru seçilen kategoriyi söyler (ekrandaki eski etiketi değil)",
  Boolean(
    page &&
      /action\.kind === "pick_root"\s*\? \[\.\.\.step\.rootChoices, \.\.\.step\.candidates\]\.find\(/.test(
        page,
      ),
  ),
);
ok(
  "satırdan geri açılışta bayat duyuru silinir",
  Boolean(page && /setClosedStepNotice\(null\);\s*setCategoryStepReopened\(false\);/.test(page)),
);
/*
  YAYINA HAZIR EKRANIN GÖRSEL AĞIRLIĞI. "Talep analizi" kapalıyken çerçevesiz
  ve sessizdir; açılınca çerçevesini geri alır. Ürün kararı değişmedi: panel
  kaybolmaz ve zorunlu sinyalde yine kendiliğinden açılır.
*/
ok(
  "'Talep analizi' kapalıyken ikincil görünür, açılınca çerçevelenir",
  Boolean(
    page &&
      /data-testid="talep-analysis-details"/.test(page) &&
      /aiCompanionOpen \|\| publishSignalDemandsAttention\s*\? "border border-\[#0b1917\]\/8 bg-white"\s*: ""/.test(
        page,
      ),
  ),
);
ok(
  "'Talep analizi' zorunlu sinyalde hâlâ kendiliğinden açılır",
  Boolean(page && /open=\{aiCompanionOpen \|\| publishSignalDemandsAttention\}/.test(page)),
);
/*
  İKİNCİL YOLLAR KAYBOLMADI — ŞEKLİ DEĞİŞTİ (D-0048, 2026-09-27). "Cümlemi
  düzenle" sayfanın en altındaki bağlantı olmaktan çıkıp İLK İZ oldu. Ölçülen
  garanti daralmadı, YER DEĞİŞTİRDİ: cümleye dönüş yolu hâlâ TEK bir yerden
  çağrılıyor ve "Talep analizi" yerinde. Kapı artık yolun kendisine bakıyor,
  durduğu köşeye değil; ikinci bir "Cümlemi düzenle" düğmesi eklenirse
  aşağıdaki "tek çağrı" kapısı kırmızı olur.
*/
ok(
  "cümleye dönüş yolu kaybolmadı (ilk iz) ve 'Talep analizi' yerinde",
  Boolean(
    page &&
      /function editSentence\(\) \{/.test(page) &&
      /data-testid="talep-analysis-summary"/.test(page),
  ),
);

/**
 * I) KATLANAN İZ — CEVAPLANAN ADIM AKTİF ADIMIN ÜSTÜNDE BİR İZE KATLANIR
 * (kurucu, 2026-09-27, D-0048).
 *
 * Kurucunun cümlesi: "Kadıköy'de … arıyorum yazdı, gönderdi, başka bir soru
 * sekmesi açıldı ya — tekrar geriye dönmesi için biraz farklı bir tasarım yap.
 * Standart bir şey yapma ama çok da abartmadan."
 *
 * ÖLÇÜLEN İDDİALAR.
 *  1. İz sayısı kullanıcının yolunu sayar: cümle → 1, kategori + bir cevap → 3.
 *  2. En fazla son iki iz açık durur; fazlası "+N adım"a toplanır ve
 *     `foldedCount` her zaman `entries.length - visible.length`'tir.
 *  3. Adı çözülemeyen alan iz OLMAZ — ham alan anahtarı ekrana çıkmaz.
 *  4. İz `button`, adı "Değiştir: Bütçe, 60 bin TL".
 *  5. İze dokunulunca adım YERİNDE açılır ve aynı blok ikinci kez çizilmez.
 *  6. Geri oku, "Geri" düğmesi, numaralı stepper, breadcrumb, sekme YOK.
 *  7. Katlanma süresi hareket tablosundan; azaltılmış harekette animasyon yok.
 *  8. Katlanınca odak ize döner, iz yoksa D-0047 yoluna (kart satırı) düşer.
 *
 * SINIR. Soru otoritesi, sıra, zorunluluk, yayın kararı ve kategori doğrulama
 * mantığına dokunmaz; ölçülen tek şey görünürlük, yerleşim ve odak devridir.
 */
console.log("\nI) Katlanan iz — geri dönüş (D-0048)");

const trail = strip(read("src/components/request/talep/StepTrail.tsx"));
const trailModelSrc = strip(
  read("src/lib/request-composer/v2/step-trail-model.ts"),
);

{
  const CUMLE = "Kadıköy'de kiralık 3+1 arıyorum";
  const yalnizCumle = buildStepTrail({ sentence: CUMLE });
  ok(
    "cümle gönderildiğinde tek iz doğar (kullanıcının kendi cümlesi)",
    yalnizCumle.entries.length === 1 &&
      yalnizCumle.visible.length === 1 &&
      yalnizCumle.foldedCount === 0 &&
      yalnizCumle.entries[0]!.kind === "sentence" &&
      yalnizCumle.entries[0]!.value === CUMLE,
    JSON.stringify(yalnizCumle.entries),
  );
  ok(
    "cümle izi yerinde açılmaz — bugünkü 'Cümlemi düzenle' yolunu kullanır",
    yalnizCumle.entries[0]!.opensInPlace === false,
  );

  const ucIz = buildStepTrail({
    sentence: CUMLE,
    category: { label: "Kategori", value: "Kiralık konut" },
    answers: [{ key: "budget", label: "Bütçe", value: "60 bin TL" }],
  });
  ok(
    "kategori + bir cevap sonrası üç iz (kullanıcının yolu)",
    ucIz.entries.length === 3 &&
      ucIz.entries.map((e) => e.kind).join(",") ===
        "sentence,category,answer",
    JSON.stringify(ucIz.entries.map((e) => `${e.kind}:${e.value}`)),
  );
  ok(
    "en fazla son iki iz açık; fazlası '+N adım'a toplanır",
    ucIz.visible.length === 2 &&
      ucIz.foldedCount === 1 &&
      ucIz.visible.map((e) => e.key).join(",") === "__category__,budget",
    JSON.stringify({
      visible: ucIz.visible.map((e) => e.key),
      folded: ucIz.foldedCount,
    }),
  );
  ok(
    "erişilebilir ad 'Değiştir: Bütçe, 60 bin TL'",
    ucIz.entries[2]!.accessibleLabel === "Değiştir: Bütçe, 60 bin TL",
    ucIz.entries[2]!.accessibleLabel,
  );
  ok(
    "cümle izinin adı etiketsizdir: 'Değiştir: <cümle>'",
    ucIz.entries[0]!.accessibleLabel === `Değiştir: ${CUMLE}`,
    ucIz.entries[0]!.accessibleLabel,
  );
  const acilmis = buildStepTrail({
    sentence: CUMLE,
    category: { label: "Kategori", value: "Kiralık konut" },
    answers: [{ key: "budget", label: "Bütçe", value: "60 bin TL" }],
    expanded: true,
  });
  ok(
    "'+N adım' açılınca bütün izler görünür",
    acilmis.visible.length === 3 && acilmis.foldedCount === 0,
    JSON.stringify({ v: acilmis.visible.length, f: acilmis.foldedCount }),
  );
  /*
    SAYAÇ İNVARYANTI — SÜPÜRME. "+N adım"ın N'i ile ekrandaki iz sayısının
    toplamı her koşulda tam iz sayısını vermeli; aksi hâlde kullanıcı kaybolan
    bir adımı hiçbir yerde bulamaz.
  */
  let sayacBozuk = 0;
  for (let n = 0; n <= 7; n += 1) {
    for (const expanded of [false, true]) {
      const m = buildStepTrail({
        sentence: CUMLE,
        answers: Array.from({ length: n }, (_, i) => ({
          key: `k${i}`,
          label: `Alan ${i}`,
          value: `değer ${i}`,
        })),
        expanded,
      });
      if (
        m.foldedCount !== m.entries.length - m.visible.length ||
        m.visible.length > m.entries.length ||
        m.foldedCount < 0
      ) {
        sayacBozuk += 1;
      }
    }
  }
  ok("her durumda görünen + toplanan = tüm izler", sayacBozuk === 0, sayacBozuk);

  ok(
    "adı çözülemeyen alan iz olmaz (ham alan anahtarı ekrana çıkmaz)",
    buildStepTrail({
      answers: [{ key: "subcategorySlug", label: null, value: null }],
    }).entries.length === 0,
  );
  ok(
    "aynı alan iki kez iz üretmez",
    buildStepTrail({
      answers: [
        { key: "budget", label: "Bütçe", value: "60 bin TL" },
        { key: "budget", label: "Bütçe", value: "70 bin TL" },
      ],
    }).entries.length === 1,
  );
  ok(
    "iz TEK SATIRDIR: uzun cümle deterministik olarak kısaltılır",
    (() => {
      const uzun = "a".repeat(400);
      const m = buildStepTrail({ sentence: uzun });
      const v = m.entries[0]!.value ?? "";
      return v.length === TRAIL_VALUE_MAX_CHARS && v.endsWith("…");
    })(),
  );
  ok(
    "kategori ve cevap izleri YERİNDE açılır",
    ucIz.entries[1]!.opensInPlace === true &&
      ucIz.entries[2]!.opensInPlace === true,
  );
}

/* KAYNAK KAPILARI — sayfanın ve bileşenin şekli. */
ok(
  "sayfa izi kanonik modelden çizer, ikinci bir liste kurmaz",
  Boolean(
    page &&
      /const stepTrail = buildStepTrail\(\{/.test(page) &&
      /<StepTrail\b/.test(page) &&
      (page.match(/buildStepTrail\(/g) ?? []).length === 1,
  ),
);
ok(
  "iz etiketi önce karttan, sonra kanonik etiket çözücüsünden gelir",
  Boolean(page && /label: row\?\.label \?\? humanLabel\(key(, \{[^}]*\})?\)/.test(page)),
);
ok(
  "kategori izi yalnız kullanıcı o adımı kapattıktan sonra doğar",
  Boolean(
    page &&
      /category:\s*\n?\s*categoryUserChoice &&\s*\n?\s*categoryConfident &&\s*\n?\s*schemaCategory\.displayLabelSafe/.test(
        page,
      ),
  ),
);
ok(
  "izler tek satırlık `button` ve erişilebilir adını modelden alır",
  Boolean(
    trail &&
      /data-testid="talep-trail-entry"/.test(trail) &&
      /type="button"/.test(trail) &&
      /aria-label=\{entry\.accessibleLabel\}/.test(trail) &&
      /truncate/.test(trail),
  ),
  trail === null ? "StepTrail.tsx yok" : undefined,
);
ok(
  "iz bir aç/kapa denetimidir (aria-expanded) ve yerinde açılır",
  Boolean(
    trail &&
      /aria-expanded=\{open\}/.test(trail) &&
      /data-testid="talep-trail-open"/.test(trail),
  ),
);
ok(
  "'+N adım' da aç/kapa denetimidir",
  Boolean(
    trail &&
      /data-testid="talep-trail-more"/.test(trail) &&
      /aria-expanded=\{expanded\}/.test(trail),
  ),
);
/*
  YAPMA LİSTESİ KAPI OLDU (kurucu): geri oku, "Geri" düğmesi, adım numaralı
  stepper, breadcrumb ve sekme çubuğu. Bunlar yokluğuyla ölçülür, çünkü ekleyen
  kişi ekleyeceğini bilerek ekler.
*/
ok(
  "izde geri oku / 'Geri' / numaralı stepper / breadcrumb / sekme YOK",
  Boolean(
    trail &&
      !/ArrowLeft|ChevronLeft|ArrowBigLeft/.test(trail) &&
      !/>\s*Geri\b|"Geri\b|Geri dön/.test(trail) &&
      !/Adım\s*\{|Adım\s*\d|aria-current="step"/.test(trail) &&
      !/role="tab(?:list)?"|breadcrumb|Breadcrumb/.test(trail),
  ),
);
ok(
  "katlanma süresi hareket tablosundan okunur (kendi sayısını uydurmaz)",
  Boolean(
    trail &&
      /@\/lib\/motion\/talep-motion/.test(trail) &&
      /FOLD_MS/.test(trail) &&
      /EASE_REVEAL/.test(trail) &&
      !/\b(?:180|200|220|240)ms\b/.test(trail),
  ),
);
ok(
  "hareket tablosunda katlanma süresi var ve ~200 ms",
  Boolean(motion && /export const FOLD_MS = 200;/.test(motion)),
);
ok(
  "azaltılmış harekette iz anında katlanır (animasyon kurulmaz)",
  Boolean(
    trail &&
      /@media \(prefers-reduced-motion: reduce\)/.test(trail) &&
      /\[data-trail-fold\]\{animation:none !important\}/.test(trail),
  ),
);
/*
  SOLMA VE KATLANMA AYRI KATLARDA (tarayıcıda ölçüldü, `sonuc8/m-8b` ilk
  koşum). Katlanma animasyonu düğmenin kendisinde `fill-mode: both` ile
  duruyordu; son karesi `opacity:1` olduğu için solma sınıfını sürekli eziyordu
  ve solgun iz ölçülen opaklıkta 1 çıkıyordu. Kapı iki kararın aynı elemana
  binmesini engeller.
*/
ok(
  "solma düğmede, katlanma içteki katta — biri diğerini ezemez",
  (() => {
    if (!trail) return false;
    if (!/data-trail-fold=""/.test(trail)) return false;
    if (!/dimmed \? "opacity-40" : "opacity-100"/.test(trail)) return false;
    /* Düğmenin açılışı ile iç katın arasında `animation:` bildirimi olmamalı. */
    const acilis = trail.indexOf("aria-expanded={open}");
    const icKat = trail.indexOf('data-trail-fold=""');
    if (acilis < 0 || icKat < acilis) return false;
    return !trail.slice(acilis, icKat).includes("animation:");
  })(),
);
/*
  ADIM BLOĞU İKİ YERDE BİRDEN DURMAZ. Aynı düğüm ya izin içinde ya akıştadır;
  ikinci bir kategori/soru çizimi eklenirse bu kapı kırmızı olur.
*/
ok(
  "adım bloğu ya izde ya akışta durur — ikisinde birden değil",
  Boolean(
    page &&
      /trailOpenNode === categoryStepBlock\s*\n?\s*\? null\s*\n?\s*: categoryStepBlock/.test(
        page,
      ) &&
      /!\(trailOpenKeyForRender && trailOpenNode === questionPanel\)/.test(page) &&
      (page.match(/<CategoryConfirmationCard/g) ?? []).length === 1 &&
      (page.match(/<FocusedQuestionsPanel/g) ?? []).length === 1,
  ),
);
ok(
  "iz 'açık' derken altında gerçekten bir blok vardır",
  Boolean(
    page &&
      /const trailOpenKeyForRender = trailOpenNode \? trailOpenKey : null;/.test(
        page,
      ) &&
      /openKey=\{trailOpenKeyForRender\}/.test(page),
  ),
);
ok(
  "kart satırı ve iz AYNI fonksiyonu çağırır (tek geri dönüş yolu)",
  Boolean(
    page &&
      /function askCardField\(fieldKey: string\) \{/.test(page) &&
      /askCardField\(fieldKey\);/.test(page) &&
      /askCardField\(entry\.key\);/.test(page),
  ),
);
ok(
  "cümle izi yeni bir yeniden-anlama mantığı yazmaz",
  Boolean(
    page &&
      /function editSentence\(\) \{\s*setTrailOpenKey\(null\);\s*setIntroDecided\(false\);\s*setReadingPhase\("quote"\);\s*\}/.test(
        page,
      ) &&
      /* Tanım, cümle izi ve sorusu olmayan kart satırı (2026-11-30): üçü de
         AYNI fonksiyonu çağırır, yeni bir yeniden-anlama yolu açılmaz. */
      (page.match(/editSentence\(\)/g) ?? []).length === 3,
  ),
);
ok(
  "katlanınca odak ize döner, iz yoksa D-0047 yoluna düşer",
  Boolean(
    page &&
      /const iz = document\.querySelector<HTMLElement>\(\s*`\[data-testid="talep-trail-entry"\]\[data-trail-key="\$\{CSS\.escape\(returnFocusTo\)\}"\]`/.test(
        page,
      ) &&
      /\(iz \?\? hedef \?\? yedek\)\?\.focus\(\{ preventScroll: true \}\)/.test(
        page,
      ),
  ),
);
ok(
  "katlanma ekran okuyucuya duyurulur (iki kapanış yolunun ikisinde de)",
  Boolean(
    page &&
      (page.match(/adım katlandı/g) ?? []).length >= 3 &&
      /olarak kaydedildi ve adım katlandı/.test(page) &&
      /kartta güncellendi ve adım katlandı/.test(page),
  ),
);
ok(
  "iz modeli karar taşımaz (soru/yayın/kategori otoritesini çağırmaz)",
  Boolean(
    trailModelSrc &&
      !/scheduleComposerQuestions|computeComposerPublishReadiness|understandRequest|requestPublishDisposition|buildCategoryConfirmation/.test(
        trailModelSrc,
      ) &&
      !/^import /m.test(trailModelSrc),
  ),
);

/*
  KURUCU BİLDİRİMİ 2026-11-30. Ana sayfadan cümleyle gelen kişi /talep'te
  aynı cümleyi ikinci kez göndermeye zorlanıyordu.
*/
ok(
  "ana sayfadan gelen cümle başlangıç ekranını atlar, doğrudan okuma anı açılır",
  Boolean(
    page &&
      /const \[introDecided, setIntroDecided\] = useState\(\(\) => queryFromHome\.length > 0\);/.test(page) &&
      /useState<"reading" \| "quote">\(\(\) =>\s*queryFromHome\.length > 0 \? "reading" : "quote",?\s*\)/.test(page) &&
      /hybrid\.resetWithText\(queryFromHome\);[\s\S]{0,1500}?setIntroDecided\(true\);\s*setReadingPhase\("reading"\);/.test(page),
  ),
);
/*
  KURUCU BİLDİRİMİ 2026-11-30. Yazdığı cümleyi değiştireceği iz soluk tek
  satırdı ve dokunulabilir görünmüyordu.
*/
ok(
  "cümle izi çerçeveli düzenleme alanıdır ve görünür bir Düzenle etiketi taşır",
  Boolean(
    trail &&
      /if \(entry\.kind === "sentence"\) \{[\s\S]*?data-testid="talep-trail-sentence-edit"[\s\S]*?Düzenle/.test(trail) &&
      /entry\.kind === "sentence"[\s\S]*?className=\{`(?=[^`]*\bborder\b)(?=[^`]*\brounded-xl\b)[^`]*`/.test(trail) &&
      /entry\.kind === "sentence"[\s\S]*?onClick=\{\(\) => onOpen\(entry\)\}/.test(trail),
  ),
);

/*
  KURUCU BİLDİRİMİ 2026-11-30 (canlı site, "Mercedes C200 arıyorum"). Model
  yılı sorusuna "Henüz bilmiyorum" diyen kişinin talep başlığı "Henüz
  bilmiyorum Mercedes C200 siyah Sedan" oluyordu. Yıl alanı yalnız yıl taşır.
*/
{
  const titleWith = (yearValues: Record<string, string>) =>
    resolveSuggestedRequestTitle({
      categoryId: "automotive",
      rawText: "Mercedes C200 arıyorum",
      composedText: "Mercedes C200 siyah Sedan",
      autoTitle: "Mercedes C200",
      yearValues,
    });
  const escapes = [
    titleWith({ modelYear: "Henüz bilmiyorum" }),
    titleWith({ yearMin: "Henüz bilmiyorum" }),
    titleWith({ yearMin: "Fark etmez" }),
    titleWith({ yearMax: "Esnek" }),
  ];
  ok(
    "yıl sorusuna verilen kaçış cevabı talep başlığına girmez",
    escapes.every((title) => !/bilmiyorum|fark etmez|esnek/i.test(title)),
    escapes.join(" · "),
  );
  ok(
    "gerçek yıl başlıkta kalır",
    titleWith({ modelYear: "2018" }).startsWith("2018 model") &&
      titleWith({ yearMin: "2022" }).startsWith("2022 ve üzeri"),
    `${titleWith({ modelYear: "2018" })} · ${titleWith({ yearMin: "2022" })}`,
  );
}

/*
  KURUCU BİLDİRİMİ 2026-11-30. "Renk yazdım ama gözükmüyor": kart altı dolu
  satırla sınırlıydı ve sonradan verilen renk, kasa, yakıt karttan düşüyordu.
  Kart kullanıcının verdiği hiçbir bilgiyi saklamaz.
*/
{
  const facts = [
    { key: "brand", label: "Marka", displayValue: "Mercedes" },
    { key: "model", label: "Model", displayValue: "C200" },
    { key: "condition", label: "Durum", displayValue: "İkinci el" },
    { key: "needType", label: "Talep türü", displayValue: "Aracın kendisi" },
    { key: "budget", label: "Bütçe", displayValue: "1.500.000 TL" },
    { key: "city", label: "Şehir", displayValue: "Türkiye geneli" },
    { key: "color", label: "Renk", displayValue: "Siyah" },
    { key: "bodyType", label: "Kasa", displayValue: "Sedan" },
  ];
  const full = buildRequestCardModel({ facts, questions: [] });
  ok(
    "kullanıcının verdiği hiçbir bilgi karttan düşmez",
    full.rows.length === facts.length &&
      full.rows.some((r) => r.key === "color" && r.value === "Siyah"),
    full.rows.map((r) => r.key).join(","),
  );
  ok(
    "kart sütunu masaüstünde ekrana sığar ve kendi içinde kayar",
    Boolean(
      page &&
        /data-testid="talep-card-column"[\s\S]{0,200}?lg:max-h-\[calc\(100dvh-96px\)\][^"]*lg:overflow-y-auto/.test(
          page,
        ),
    ),
  );
}

/*
  KURUCU EKRAN GÖRÜNTÜSÜ 2026-11-30: "Detay ekle" kutusunda Yakıt, Vites ve
  Renk ikişer, üçer kez görünüyordu. Aynı anahtar iki kaynaktan farklı
  etiketle geliyordu ("Yakıt" ve "Yakıt türü") ve düğmeler aynı React
  anahtarını taşıyordu. Her alan tek düğmedir.
*/
{
  const model = buildRequestCardModel({
    facts: [{ key: "brand", label: "Marka", displayValue: "Mercedes" }],
    questions: [],
    optionalFields: [
      { key: "fuel", label: "Yakıt" },
      { key: "transmission", label: "Vites" },
      { key: "fuel", label: "Yakıt türü" },
      { key: "transmission", label: "Vites tipi" },
      { key: "color", label: "Renk" },
    ],
  });
  const keys = model.extras.map((e) => e.key);
  ok(
    "detay düğmeleri alan anahtarına göre tekildir",
    keys.length === new Set(keys).size && keys.length === 3,
    model.extras.map((e) => `${e.key}:${e.label}`).join(","),
  );
  ok(
    "aynı alanın ilk gelen etiketi kalır",
    model.extras.find((e) => e.key === "fuel")?.label === "Yakıt",
    JSON.stringify(model.extras),
  );
}

/*
  KURUCU BİLDİRİMİ 2026-11-30: talep hazırken "Detay ekle" kutusundan bir alan
  seçilince soru yayın butonunun üstünde açılıyor, soru, buton ve alan kutusu
  birbirine giriyor gibi görünüyordu. Yayını kilitlemeyen soru kutunun içinde,
  alan düğmelerinin altında açılır; seçili düğme dolu görünür.
*/
ok(
  "isteğe bağlı soru Detay ekle kutusunda açılır, yayın butonunun üstüne çıkmaz",
  Boolean(
    page &&
      /const askedOptional = Boolean\(\s*(?:!isAssistantQuestionActive &&\s*)?askingFieldKey &&\s*composerReadiness\.canReview &&[\s\S]{0,200}?!publishBlockingKeys\.has\(askingFieldKey\)/.test(page) &&
      /const showQuestionAboveCta = Boolean\([\s\S]{0,200}?!askedOptional &&/.test(page) &&
      /const showQuestionInDetails = Boolean\([\s\S]{0,250}?\(askedOptional \|\| !askingFieldKey\) &&\s*optionalOpen/.test(page) &&
      /data-testid="talep-card-extra"[\s\S]{0,300}?onClick=\{\(\) => askCardField\(extra\.key\)\}/.test(page) &&
      /if \(!publishBlockingKeys\.has\(fieldKey\)\) setOptionalOpen\(true\);/.test(page) &&
      /data-testid="composer-optional-question"[\s\S]{0,200}?\{questionPanel\}/.test(page),
  ),
);

/*
  KURUCU BİLDİRİMİ 2026-11-30: "Talebi yayınlamadan önce önizleme olması
  lazım." Yayın penceresi yalnız acil sorusunu soruyordu. Pencere artık
  tedarikçinin göreceği başlığı, bilgileri ve açıklamayı yayına giden
  değerlerin kendisinden gösterir ve onaydan önce gelir.
*/
{
  const facts = uniqueFacts([
    { label: "Ölçü", value: "25x35 cm" },
    { label: "Çanta ölçüsü", value: "25x35 cm" },
    { label: "Baskı alanı", value: "25x35 cm" },
    { label: "Çanta ölçüsü", value: "30x40 cm" },
    { label: "Konum", value: "İstanbul" },
    { label: "Bütçe", value: "₺12.000" },
  ]);
  ok("yalnız eşdeğer ölçü birleşir", facts.length === 5);
  ok("ayrı teslim yeri, farklı fiyat ve serbest metin korunur",
    previewDescription("İstanbul için.\n• Şehir / Teslimat yeri: İstanbul\n• Bütçe: 12.000 TL\n• Konum: Kadıköy\n• Bütçe: 13.000 TL", facts)
      === "İstanbul için.\n• Konum: Kadıköy\n• Bütçe: 13.000 TL");
  ok("satıcı özeti fiyat ve ürün öncesinde dört temel alanı gösterir",
    offerFacts(facts, ["Satın alma miktarı ve birimi: 500 adet", "Baskı: Tek renk"], "İstanbul")
      .map(item => item.value).join("|") === "500 adet|25x35 cm|Tek renk|İstanbul");
  ok("boş talebe özellik eklenmez", offerFacts([], [], null).length === 0);
}
ok(
  "yayın penceresi onaydan önce talebin önizlemesini gösterir",
  Boolean(
    page &&
      (() => {
        const dialog = page.indexOf('aria-labelledby="urgency-prompt-title"');
        const preview = page.indexOf('data-testid="publish-preview"', dialog);
        const confirm = page.indexOf("onClick={() => confirmPublish()}", dialog);
        return dialog >= 0 && preview > dialog && confirm > preview;
      })() &&
      /data-testid="publish-preview-title"[\s\S]{0,200}?\{mergedCommonDraft\.title\}/.test(page) &&
      page.includes("uniqueFacts(requestCard.rows") &&
      /data-testid="publish-preview-facts"[\s\S]{0,300}?previewFacts\.map/.test(page) &&
      page.includes("previewDescription(professionalText, previewFacts)") &&
      /data-testid="publish-preview-description"[\s\S]{0,200}?\{previewText\}/.test(page) &&
      /data-testid="publish-preview-back"[\s\S]{0,300}?Düzenlemeye dön/.test(page),
  ),
);

/*
  KURUCU BİLDİRİMİ 2026-11-30: "Mercedes C200 siyah sedan" kartında hem
  "Ürün: Sedan" hem "Kasa tipi: Sedan" vardı. 588 cümlelik ölçümde aynı sınıf
  64 cümlede çıktı (emlakta Ürün/Konut tipi, parçada Ürün/Parça, lastikte
  Talep türü/Ürün, araçta Model/Nesil). Aynı bilgi kartta iki satır olmaz.
*/
{
  const cardRowsOf = (raw: string) => {
    const state = createTextOnlyState(raw);
    const facts = enrichUnderstoodFacts({
      facts: buildUnderstoodFacts(state),
      understanding: state.understanding,
      categoryId: state.categoryId,
    });
    return buildRequestCardModel({ facts, questions: [] }).rows;
  };
  const duplicates = [
    "Mercedes C200 siyah sedan arıyorum",
    "Kadıköy'de kiralık 2+1 daire arıyorum",
    "Renault Clio için ön far arıyorum",
    "arabama 4 tane kışlık lastik bakıyorum 195 65 15",
    "togg t10x sıfır teslim almak istiyorum",
  ].flatMap((raw) => {
    const values = cardRowsOf(raw).map((r) => (r.value ?? "").toLocaleLowerCase("tr-TR"));
    return values.length === new Set(values).size ? [] : [raw];
  });
  ok(
    "aynı bilgi kartta iki ayrı satır olarak görünmez",
    duplicates.length === 0,
    duplicates.join(" · "),
  );
  /* Canlı kartta "Kasa tipi" satırı cevap satırlarından gelir; birleşik hâl burada kurulur. */
  const sedanRows = buildRequestCardModel({
    facts: [
      { key: "productType", label: "Ürün", displayValue: "Sedan" },
      { key: "brand", label: "Marka", displayValue: "Mercedes" },
      { key: "model", label: "Model", displayValue: "C200" },
      { key: "color", label: "Renk", displayValue: "Siyah" },
      { key: "bodyType", label: "Kasa tipi", displayValue: "Sedan" },
    ],
    questions: [],
  }).rows;
  ok(
    "kalan satır daha belirli olandır (Kasa tipi, Ürün değil)",
    sedanRows.some((r) => r.key === "bodyType" && r.value === "Sedan") &&
      !sedanRows.some((r) => r.key === "productType"),
    sedanRows.map((r) => `${r.label}=${r.value}`).join(", "),
  );
  const anyTwice = buildRequestCardModel({
    facts: [
      { key: "productType", label: "Ürün", displayValue: "Fark etmez" },
      { key: "transmission", label: "Vites", displayValue: "Fark etmez" },
      { key: "fuel", label: "Yakıt", displayValue: "Fark etmez" },
    ],
    questions: [],
  });
  ok(
    "değer olmayan cevaplar birleştirilmez (iki alan da 'Fark etmez' olabilir)",
    anyTwice.rows.length === 3,
    anyTwice.rows.map((r) => r.key).join(","),
  );
}

/*
  KURUCU BİLDİRİMİ 2026-11-30 (devamı): kart ve yayın başlığı tek kaynaktan
  gelince yayın başlığının özneyi kaybettiği cümleler görünür oldu:
  "ahşap kitaplık" → "Ahşap", "koltuk değneği" → "Koltuk değ ği". Başlık
  anlaşılmış ürünü kaybederse kısa başlığa düşer; araç, model, emlak tipi ve
  parça taşıyan doğru başlıklar korunur.
*/
{
  const guardedTitleOf = (raw: string) => {
    const state = createTextOnlyState(raw);
    const categoryId = state.categoryId ?? "";
    const values: Record<string, string> = {};
    for (const [key, field] of Object.entries(state.fields ?? {})) {
      const value = (field as { value?: string } | undefined)?.value;
      if (value) values[key] = value;
    }
    return resolveSuggestedRequestTitle({
      categoryId,
      rawText: raw,
      composedText: (state.lastComposedText ?? composeNaturalRequestText(state)).trim(),
      autoTitle: composeRequestTitle({
        categoryId,
        rawText: raw,
        attributes: values,
        fieldValues: values,
        city: values.city ?? "",
        fields: resolveRequestCategory(categoryId, undefined)?.fields,
      }),
      yearValues: { yearMin: values.yearMin, yearMax: values.yearMax, modelYear: values.modelYear },
      resolvedPlace: values.city ?? values.location ?? "",
      subject: titleSubjectFromFields(state.fields),
    });
  };
  const lost = [
    ["ahşap kitaplık", /kitaplık/i],
    ["koltuk değneği", /değneği/i],
    ["baskılı kraft çanta 2000 adet", /çanta/i],
  ].flatMap(([raw, head]) =>
    (head as RegExp).test(guardedTitleOf(raw as string)) ? [] : [`${raw} → ${guardedTitleOf(raw as string)}`],
  );
  ok("yayın başlığı anlaşılmış ürünü kaybetmez", lost.length === 0, lost.join(" · "));
  const kept = [
    ["transit minibüs 16+1 arıyorum", /Transit/],
    ["stüdyo daire kiralık beşiktaş", /stüdyo/i],
    ["doblo arka cam silecek motoru", /silecek motoru/i],
    ["Mercedes C200 siyah sedan arıyorum", /Mercedes C200/],
  ].flatMap(([raw, expected]) =>
    (expected as RegExp).test(guardedTitleOf(raw as string)) ? [] : [`${raw} → ${guardedTitleOf(raw as string)}`],
  );
  ok("araç, model, emlak tipi ve parça taşıyan başlık korunur", kept.length === 0, kept.join(" · "));
}

/*
  KURUCU BİLDİRİMİ 2026-11-30: kart "Mercedes sedan" derken yayınlanacak
  başlık "Mercedes C200 siyah Sedan" idi; 588 cümlenin 112'sinde iki başlık
  ayrışıyordu. Kartın başlığı yayına giden başlığın kendisidir.
*/
ok(
  "kart başlığı yayın başlığının kendisidir",
  Boolean(
    page &&
      /<RequestCardPanel[\s\S]{0,1600}?title=\{\s*mergedCommonDraft\.title\.trim\(\) \|\|/.test(page) &&
      !/composeRequestCardTitle\(/.test(page) &&
      /subject: titleSubjectFromFields\(hybrid\.state\?\.fields\)/.test(page),
  ),
);

/*
  ÖLÇÜLDÜ 2026-11-30: başlık temizliği dolgu sözcüklerini ASCII sözcük
  sınırıyla arıyordu; Türkçe harf sınır sayıldığı için "değneği" içindeki
  "ne" ve "güneş" içindeki "ne" siliniyordu ("Koltuk değ ği", "Gü ş
  paneli"). Dolgu sözcüğü yalnız kendi başına duruyorsa düşer.
*/
{
  const broken = [
    ["koltuk değneği", "koltuk değneği"],
    ["güneş paneli 5 kw", "güneş paneli 5 kw"],
    ["güneş gözlüğü arıyorum", "güneş gözlüğü"],
    ["şöne bakış", "şöne bakış"],
  ].flatMap(([raw, expected]) => {
    const got = toRequestTitle(raw as string).toLocaleLowerCase("tr-TR");
    return got === expected ? [] : [`${raw} → ${got}`];
  });
  ok("başlık temizliği Türkçe sözcüğün içinden harf koparmaz", broken.length === 0, broken.join(" · "));
  ok(
    "dolgu sözcüğü kendi başına durduğunda yine düşer",
    toRequestTitle("buzdolabı arıyorum lütfen acil").toLocaleLowerCase("tr-TR") === "buzdolabı",
    toRequestTitle("buzdolabı arıyorum lütfen acil"),
  );
}

/*
  ÖLÇÜLDÜ 2026-11-30 (aynı 588 cümle): ürün kimliği dışında da aynı bilgi iki
  satır oluyordu: "6 kişilik" hem "Kişi sayısı" hem "Kişi", "mat selefon" hem
  "Kaplama" hem "Selefon", "256 GB" iki ayrı "Depolama" satırında. Aynı
  değeri taşıyan bu çiftler tek satır olur; değerleri farklıysa ikisi durur.
*/
{
  const rowsOf = (facts: Array<{ key: string; label: string; displayValue: string }>) =>
    buildRequestCardModel({ facts, questions: [] }).rows.map((r) => `${r.label}=${r.value}`);
  const seats = rowsOf([
    { key: "seatingCapacity", label: "Kişi sayısı", displayValue: "6 kişilik" },
    { key: "diningSeats", label: "Kişi", displayValue: "6 kişilik" },
  ]);
  const coat = rowsOf([
    { key: "cardCoating", label: "Kaplama", displayValue: "Mat selefon" },
    { key: "lamination", label: "Selefon", displayValue: "mat selefon" },
  ]);
  const storage = rowsOf([
    { key: "storage", label: "Depolama", displayValue: "256 GB" },
    { key: "storageCapacity", label: "Depolama", displayValue: "256 GB" },
  ]);
  ok(
    "aynı ölçüyü taşıyan iki şema alanı tek satır olur",
    seats.length === 1 && coat.length === 1 && storage.length === 1 && coat[0] === "Kaplama=Mat selefon",
    [...seats, ...coat, ...storage].join(", "),
  );
  const differ = rowsOf([
    { key: "seatingCapacity", label: "Kişi sayısı", displayValue: "6 kişilik" },
    { key: "diningSeats", label: "Kişi", displayValue: "8 kişilik" },
  ]);
  ok("değerleri farklıysa iki satır da durur", differ.length === 2, differ.join(", "));
}

/*
  KURUCU BİLDİRİMİ 2026-11-30: "Nereye teslim edilecek? konusu garip,
  hepimizin alışkanlığı nerede arıyorsun." Ürün arayana konum "Nerede
  arıyorsunuz?" diye sorulur; matbaa işi ve makine parçası teslim dilini,
  hizmet ve emlak kendi cümlelerini korur.
*/
{
  const promptFor = (categoryId: string, needType?: string) =>
    globalCoreQuestionProfiles(categoryId, needType ? { needType } : undefined).find((q) => q.fieldKey === "city")
      ?.prompt ?? "";
  const products = ["appliances", "technology", "furniture", "automotive", "home-kitchen"].map((c) => promptFor(c));
  ok(
    "ürün arayana konum 'Nerede arıyorsunuz?' diye sorulur",
    products.every((p) => p === "Nerede arıyorsunuz?"),
    products.join(" · "),
  );
  ok(
    "matbaa teslim, hizmet ve emlak kendi cümlesini korur",
    promptFor("printing") === "Nereye teslim edilecek?" &&
      promptFor("services") === "Hizmet nerede verilecek?" &&
      promptFor("real-estate") === "Hangi il ve ilçede arıyorsunuz?",
    `${promptFor("printing")} · ${promptFor("services")} · ${promptFor("real-estate")}`,
  );
}

/* ------------------------------------------------------------------ */
console.log("Q) Miktar kutucukları (kurucu, 2026-11-30)");
{
  /* "1-2-3-4-5-6-7-8-9 ya da özel adet girin": kutucuk tek dokunuşla
     "N adet" kaydeder; alttaki alan özel adet alır; panel kontrolün
     seçeneklerini bileşene geçirir (matbaada baskı adetleri). */
  const panel = strip(read("src/components/request/v2/FocusedQuestionsPanel.tsx")) ?? "";
  ok(
    "miktar kutucukları kontrolün seçeneklerinden çizilir",
    /<PurchaseQuantityControl[^>]*options=\{control\.options\}/.test(panel) &&
      /data-testid="purchase-quantity-preset"[\s\S]{0,120}onClick=\{\(\) => props\.onAnswer\(option\.value\)\}/.test(panel),
  );
  ok("özel adet yolu açık: 'ya da özel adet girin'", /ya da özel adet girin/.test(panel));
  const general = purchaseQuantityOptions("appliances").map((o) => o.value).join(",");
  const printing = purchaseQuantityOptions("printing").map((o) => o.value).join(",");
  ok("kutucuklar 1..9 adet", general === "1 adet,2 adet,3 adet,4 adet,5 adet,6 adet,7 adet,8 adet,9 adet", general);
  ok("matbaada baskı adetleri", printing.startsWith("100 adet,250 adet,500 adet"), printing);
  ok("her kutucuk tek başına yayın kapısını açar", purchaseQuantityOptions().every((o) => isPurchaseQuantityComplete(o.value)));
}

/* ------------------------------------------------------------------ */
console.log("R) Bütçe yazılırken binlik nokta (kurucu, 2026-11-30)");
{
  const cases: Array<[string, string]> = [
    ["35000", "35.000"],
    ["3500", "3.500"],
    ["350", "350"],
    ["1250000", "1.250.000"],
    ["35.0000", "350.000"],
    ["50 bin", "50 bin"],
    ["", ""],
  ];
  for (const [input, want] of cases) {
    ok(`bütçe '${input}' yazılırken '${want}' görünür`, groupBudgetTyping(input) === want, groupBudgetTyping(input));
  }
  const panel = strip(read("src/components/request/v2/FocusedQuestionsPanel.tsx")) ?? "";
  ok(
    "bütçe kutusu yazarken gruplar",
    /id="budget-amount"[\s\S]{0,400}onChange=\{\(e\) => setAmount\(groupBudgetTyping\(e\.target\.value\)\)\}/.test(panel),
  );
}

/* ------------------------------------------------------------------ */
console.log("S) Boş açılan çip yok (kurucu, 2026-11-30)");
{
  /* "Kullanım alanı" çipi dokununca hiçbir şey açmıyordu: eski şema alanı
     çip oluyor, soru köprüsü ona soru üretemiyordu. Çip yalnız sorusu
     açılabilen alana konur; usageArea hiç çip olmaz. */
  ok(
    "şema alanı çipi yalnız sorusu açılabiliyorsa gösterilir",
    /optionalDynamicFields\s*\.filter\([\s\S]{0,200}resolveAnswerEditQuestion\(field\.key\) !== null/.test(page ?? ""),
  );
  ok(
    "'Kullanım alanı' (usageArea) çip olmaz",
    /CARD_CHIP_EXCLUDED_KEYS = new Set\(\["usageArea"\]\)/.test(page ?? "") &&
      /!CARD_CHIP_EXCLUDED_KEYS\.has\(field\.key\)/.test(page ?? ""),
  );
}

/* ------------------------------------------------------------------ */
console.log("T) Yalnız marka ürün değildir (kurucu, 2026-11-30)");
{
  /* "Dyson yazmışım ... dysonun neyini istediğimi yazmamışım ama yine de
     talebi onaylıyorsun." Marka var, ürün ve model yoksa ürün sorusu yayın
     kapısıdır ve ilk sorulur; seçenekler pazar verisinden gelir. */
  const scheduleText = (text: string, answeredKeys: string[] = []) => {
    const { state } = syncFromText(null, text);
    return scheduleComposerQuestions({
      categoryId: state.categoryId ?? "unknown",
      needType:
        state.fields.needType?.kind === "VALUE" ? String(state.fields.needType.value ?? "") : null,
      rawText: text,
      candidates: [],
      values: {},
      answeredKeys,
      fieldStates: Object.fromEntries(
        Object.entries(state.fields).map(([k, f]) => [
          k,
          { kind: f?.kind, value: f?.kind === "VALUE" ? String(f.value ?? "") : null, provenance: f?.provenance ?? null },
        ]),
      ),
    });
  };
  const dyson = scheduleText("dyson");
  ok("'dyson': ürün sorusu yayını kilitler", dyson.blockingFieldKeys.includes(PRODUCT_IDENTITY_KEY), dyson.blockingFieldKeys);
  ok("'dyson': ilk soru ürün", dyson.visible[0]?.fieldKey === PRODUCT_IDENTITY_KEY, dyson.visible.map((q) => q.fieldKey));
  const dysonChoices = (dyson.visible[0]?.quickChoices ?? []).map((c) => c.label);
  ok("'dyson': seçenekler pazar verisinden (süpürge, saç kurutma)", dysonChoices.includes("Süpürge") && dysonChoices.includes("Saç kurutma makinesi"), dysonChoices);
  /* "saç düzleştirici var hava temizleyici var robot süpürge var" (kurucu,
     2026-11-30): yeniden hasattan sonra kurucunun saydığı hatlar seçenekte,
     robot süpürge süpürge hattının alt türü olarak veride. */
  const hasChoice = (re: RegExp) => dysonChoices.some((c) => re.test(c));
  ok(
    "'dyson': saç düzleştirici, hava temizleyici ve saç kurutma da seçenekte",
    hasChoice(/^saç düzleştir/i) && hasChoice(/^hava temizle/i) && hasChoice(/^saç kurutma/i),
    dysonChoices,
  );
  type LinesFile = { labels: string[]; brands: Record<string, { n: string; l: Array<[number, number, number, number[]?]> }> };
  const LINES = brandProductLines as unknown as LinesFile;
  const dysonVacuum = LINES.brands.dyson?.l.find((r) => LINES.labels[r[0]] === "Süpürge");
  ok(
    "veride Dyson süpürge hattının alt türlerinde robot süpürge var, iki sitede görülmüş",
    !!dysonVacuum && dysonVacuum[1] === 3 && (dysonVacuum[3] ?? []).some((i) => LINES.labels[i] === "Robot Süpürge"),
    dysonVacuum,
  );
  ok(
    "seçenekler uydurulmaz: her Dyson seçeneği veri etiket tablosunda var",
    dysonChoices.length > 0 && dysonChoices.every((c) => LINES.labels.some((l) => l.toLocaleLowerCase("tr-TR") === c.toLocaleLowerCase("tr-TR"))),
    dysonChoices,
  );
  const foldKey = (v: string) => v.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i").replace(/[^\p{L}\p{N}]+/gu, "");
  const catalogKeys = new Set<string>();
  for (const list of [...Object.values(brandCatalog), ...Object.values(technologyBrands)]) {
    if (!Array.isArray(list)) continue;
    for (const e of list as Array<string | { canonical?: string; aliases?: string[] }>) {
      const names = typeof e === "string" ? [e] : [e?.canonical, ...(e?.aliases ?? [])];
      for (const name of names) if (typeof name === "string") catalogKeys.add(foldKey(name));
    }
  }
  /* Veri dosyasındaki marka anahtarı ekrana çıkmaz, yalnız kullanıcının
     yazdığı markayı bulmak için aranır; yine de katalog ya da mevcut
     MediaMarkt pazar verisi dışından gelemez. */
  for (const entry of Object.values((mediamarktProductBrands as { productTypes: Record<string, { brands: string[] }> }).productTypes)) {
    for (const name of entry.brands) catalogKeys.add(foldKey(name));
  }
  const outside = Object.keys(LINES.brands).filter((k) => !catalogKeys.has(k));
  ok("veri kuralı 3: veri dosyasındaki her marka katalogda ya da mevcut pazar verisinde", outside.length === 0, outside.slice(0, 10));
  const arcelik = scheduleText("arçelik");
  const arcelikChoices = (arcelik.visible.find((q) => q.fieldKey === PRODUCT_IDENTITY_KEY)?.quickChoices ?? []).map((c) => c.label);
  ok(
    "'arçelik': yeni hasatla ürün sorusu seçenekli (kahve makinesi, çamaşır makinesi)",
    arcelik.blockingFieldKeys.includes(PRODUCT_IDENTITY_KEY) && arcelikChoices.includes("Kahve makinesi") && arcelikChoices.includes("Çamaşır makinesi"),
    arcelikChoices,
  );
  const bellona = scheduleText("bellona");
  ok(
    "'bellona': pazar verisi yoksa ürün yine sorulur, seçenek uydurulmaz",
    bellona.blockingFieldKeys.includes(PRODUCT_IDENTITY_KEY) &&
      (bellona.visible.find((q) => q.fieldKey === PRODUCT_IDENTITY_KEY)?.quickChoices ?? []).length === 0,
    bellona.blockingFieldKeys,
  );
  for (const text of ["dyson süpürge", "iphone 15", "mercedes c200", "heidelberg sm 74 nemlendirme pompası", "buzdolabı arıyorum"]) {
    const sch = scheduleText(text);
    ok(`'${text}': ürün belli, ürün sorusu yok`, !sch.blockingFieldKeys.includes(PRODUCT_IDENTITY_KEY), sch.blockingFieldKeys);
  }
  ok("ürün cevaplandıysa soru dönmez", !scheduleText("dyson", [PRODUCT_IDENTITY_KEY]).blockingFieldKeys.includes(PRODUCT_IDENTITY_KEY));
  const plan = planAnswerApplication({ fieldKey: PRODUCT_IDENTITY_KEY, rawValue: "süpürge", currentText: "dyson" });
  ok(
    "ürün cevabı cümleyi tamamlar ('dyson' → 'dyson süpürge')",
    plan.effects.length === 1 && plan.effects[0]?.kind === "appendText" && (plan.effects[0] as { value: string }).value === "dyson süpürge",
    plan.effects,
  );
  ok("pazar verisinde olmayan markaya seçenek uydurulmaz", marketProductTypesForBrand("Nike").length === 0);
  /* "Ankastre seçince tekrardan tıklayıp değiştiremiyorum" (kurucu, 2026-11-30):
     karttaki Ürün satırı ürün sorusunu yeniden açar, cevap cümledeki eski
     ürün sözcüğünün yerine yazılır. */
  {
    const { state } = syncFromText(null, "Arçelik ankastre");
    const edit = resolveEditQuestion({
      state: state as never,
      fieldKey: "productType",
      categoryId: state.categoryId ?? "unknown",
    });
    const editChoices = edit.status === "ready" ? (edit.question.quickChoices ?? []).map((c) => c.label) : [];
    ok(
      "Ürün satırı ürün sorusunu açar (Arçelik seçenekleriyle)",
      edit.status === "ready" &&
        edit.question.fieldKey === PRODUCT_IDENTITY_KEY &&
        /Arçelik markasından hangi ürünü/.test(`${edit.question.humanPrompt ?? ""} ${edit.question.label ?? ""}`) &&
        editChoices.includes("Ankastre") &&
        editChoices.length >= 3,
      edit.status === "ready" ? [edit.question.humanPrompt, editChoices] : edit,
    );
    const swap = planAnswerApplication({
      fieldKey: PRODUCT_IDENTITY_KEY,
      rawValue: "buzdolabı",
      currentText: "Arçelik ankastre",
      replaceText: "ankastre",
    });
    ok(
      "ürün değişince eski ürün sözcüğü yerini verir ('Arçelik ankastre' → 'Arçelik buzdolabı')",
      swap.effects.length === 1 && (swap.effects[0] as { value: string }).value === "Arçelik buzdolabı",
      swap.effects,
    );
    const noMatch = planAnswerApplication({
      fieldKey: PRODUCT_IDENTITY_KEY,
      rawValue: "süpürge",
      currentText: "dyson",
      replaceText: null,
    });
    ok(
      "değiştirilecek ürün yoksa cevap sona eklenir ('dyson' → 'dyson süpürge')",
      (noMatch.effects[0] as { value: string } | undefined)?.value === "dyson süpürge",
      noMatch.effects,
    );
    ok(
      "sorusu olmayan kart satırı cümle düzenlemeye götürür, ürün satırı ürün sorusunu kendi anahtarıyla açar",
      /const edit = resolveAnswerEditQuestion\(fieldKey\);[\s\S]{0,240}askCardField\(edit\.fieldKey === PRODUCT_IDENTITY_KEY \? PRODUCT_IDENTITY_KEY : fieldKey\);\s*else editSentence\(\);/.test(page ?? ""),
    );
    ok(
      "yalnız marka yazılmışsa marka 'eski ürün' sayılmaz",
      /subjectIsBrand = !!brandFold && subjectName/.test(page ?? "") && /replaceText: currentProduct/.test(page ?? ""),
    );
  }
  ok(
    "ürün sorusu açıkken kategori adımı sırayı ürüne bırakır",
    /const categoryConfirmation = useMemo\(\(\) => \{\s*if \(productIdentityPending\) return null;/.test(page ?? "") &&
      /const categoryChoice = useMemo\(\(\) => \{\s*if \(productIdentityPending\) return null;/.test(page ?? ""),
  );
}

console.log(`\nkapi=${kapi} sorun=${sorun}`);
console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
process.exit(sorun === 0 ? 0 : 1);
