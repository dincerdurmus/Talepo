/**
 * ÜRÜN REHBERİ SÖZLEŞMESİ (kurucu, 2026-12-03).
 *
 * Kurucu: "Biberon arayan kişiye montaj/kurulum gibi abuk subuk seçenekler mi
 * göstereceğiz? İnsanlara aradıkları şeyde hangi özelliklere bakmaları
 * gerektiğini bizim karşılarına çıkarmamız gerekiyor; gerekiyorsa yapay
 * zekâya bağla."
 *
 * Ölçüm (438 cümle): "Talep türü" sorusu 136 cümlenin ilk ekranındaydı, 105'i
 * "Satın almak mı, montaj mı, servis mi, kiralama mı?" biçimindeydi; sonra
 * 64, kalanlar kurulumu ya da servisi olan ürünler ve otomotiv. Ürüne özgü
 * soru içeren akış 62'den 138'e çıktı. Biberonda "Hacim" ve "Malzeme"
 * cevapları yayınlanan açıklamaya hiç girmiyordu.
 *
 * Model çağrılmaz. Run: npx tsx scripts/verify-product-guide-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { composeProfessionalDescription } from "../src/lib/ai/request-text-composer";
import { resolveCategoryQuestionContract } from "../src/lib/request-category-engine";
import { productAnswerLines } from "../src/lib/request-composer/v2/product-answer-lines";
import {
  allowedNeedTypeValues,
  cleanProductGuide,
  clearProductGuides,
  intentQuestionApplies,
  PRODUCT_GUIDE_PAGE_ENABLED,
  setProductGuide,
} from "../src/lib/request-composer/v2/product-guide";
import { listProfilesForCategory } from "../src/lib/request-composer/v2/question-profiles";
import { scheduleNextQuestions } from "../src/lib/request-composer/v2/question-scheduler";
import { resolveQuestionControl } from "../src/lib/request-composer/v2/question-control-registry";
import { isGuideableProduct, productGuideRequest, readProductGuideResponse } from "../src/server/ai/product-guide-core";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) {
    pass += 1;
    console.log(`PASS — ${label}`);
  } else {
    fail += 1;
    console.log(`FAIL — ${label}${detail ? `: ${detail}` : ""}`);
  }
}

const asksIntent = (categoryId: string, productType: string) =>
  listProfilesForCategory({ categoryId, productType }).some((p) => p.fieldKey === "needType" && p.importance === "quote_critical");
const needOptions = (categoryId: string, productType: string) =>
  resolveQuestionControl({ categoryId, fieldKey: "needType", productType }).options.map((o) => o.value).join(",");

console.log("\n=== PRODUCT GUIDE V1 ===\n");
clearProductGuides();

/* 1. Talep türü yalnız anlamlıysa. */
const never: Array<[string, string]> = [["baby", "biberon"], ["baby", "emzik"], ["baby", "bebek maması"], ["home-kitchen", "tencere seti"],
  ["home-kitchen", "çay bardağı"], ["furniture", "masa örtüsü"], ["technology", "telefon kılıfı"]];
const asked: Array<[string, string]> = [["appliances", "klima"], ["appliances", "buzdolabı"], ["furniture", "koltuk takımı"], ["furniture", "dosya dolabı"],
  ["furniture", "yemek masası"], ["technology", "televizyon"], ["technology", "cep telefonu"], ["home-kitchen", "mutfak bataryası"]];
const wronglyAsked = never.filter(([c, p]) => asksIntent(c, p)).map(([, p]) => p);
const wronglySilent = asked.filter(([c, p]) => !asksIntent(c, p)).map(([, p]) => p);
check("the purchase, installation, service or rental question never comes for products that are only bought", wronglyAsked.length === 0, wronglyAsked.join(", "));
check("it still comes for products with real installation, service or rental", wronglySilent.length === 0, wronglySilent.join(", "));
check("the head noun is read at the end: a tablecloth is not a table, a file cabinet is a cabinet", !intentQuestionApplies("furniture", "masa örtüsü") && intentQuestionApplies("furniture", "dosya dolabı"));
check("other roots keep their own request type question", asksIntent("automotive", "triger seti") || listProfilesForCategory({ categoryId: "automotive", productType: "triger seti" }).some((p) => p.fieldKey === "needType"));

/* 2. Yalnız ürüne uyan seçenekler. */
check(
  "only the options that fit the product are shown",
  needOptions("appliances", "klima") === "product,installation,service,part" &&
    needOptions("appliances", "su sebili") === "product,installation,service,rental,part" &&
    needOptions("furniture", "koltuk takımı") === "product,service,part" &&
    needOptions("technology", "cep telefonu") === "hardware,service",
  `${needOptions("appliances", "klima")} | ${needOptions("appliances", "su sebili")} | ${needOptions("furniture", "koltuk takımı")} | ${needOptions("technology", "cep telefonu")}`,
);
check("roots outside the decision keep every option", allowedNeedTypeValues("automotive", "triger seti") === null && needOptions("automotive", "triger seti").includes("vehicle"));

/* 3. Rehber süzgeci. */
const cleaned = cleanProductGuide({
  intents: ["rental", "teleport", "rental"],
  features: [
    { label: "Marka", prompt: "Hangi marka?", choices: ["A", "B"] },
    { label: "Durum", prompt: "Sıfır mı?", choices: ["Sıfır", "İkinci el"] },
    { label: "Ölçü", prompt: "Hangi ölçü", choices: ["50 cm", "60 cm", "60 cm", "1.500 TL"] },
    { label: "Malzeme", prompt: "Malzeme?", choices: ["Ahşap"] },
    { label: "Kapak", prompt: "Kaç kapak?", choices: ["İki", "Üç", "Fark etmez"] },
    { label: "Ayak", prompt: "Ayak?", choices: ["Metal", "Ahşap"] },
    { label: "Renk", prompt: "Renk?", choices: ["Beyaz", "Siyah"] },
  ],
});
check(
  "the guide drops brand, condition, prices and thin questions, keeps at most three features",
  JSON.stringify(cleaned?.intents) === JSON.stringify(["rental"]) &&
    cleaned?.features.map((f) => f.label).join(",") === "Ölçü,Kapak,Ayak" &&
    cleaned?.features[0]?.prompt === "Hangi ölçü?" && cleaned?.features[0]?.choices.join(",") === "50 cm,60 cm" &&
    cleaned?.features[1]?.choices.join(",") === "İki,Üç" && cleaned?.features[0]?.key === "pg_olcu",
  JSON.stringify(cleaned),
);
const ranges = cleanProductGuide({ intents: [], features: [{ label: "Ürün sayısı", prompt: "Kaç ürün?", choices: ["1–50", "51 — 500", "Yatak, gardırop, çalışma masası ve komodin takımı", "500 üzeri"] }] });
check(
  "a range keeps its short dash and a too long choice is dropped, not cut",
  ranges?.features[0]?.choices.join("|") === "1-50|51-500|500 üzeri",
  ranges?.features[0]?.choices.join("|"),
);
check(
  "the model reply is read from its own field names",
  readProductGuideResponse({ diger_isler: ["installation"], ozellikler: [{ ad: "Kapak sayısı", soru: "Kaç kapaklı?", secenekler: ["2", "3", "4"] }] })?.features[0]?.key === "pg_kapak_sayisi",
);
check(
  "the model sees only the product name and the category",
  JSON.stringify(Object.keys(JSON.parse(productGuideRequest("Mobilya ve Ofis", "zigon sehpa")))) === JSON.stringify(["urun", "kategori"]) &&
    isGuideableProduct("zigon sehpa") && !isGuideableProduct("12") && !isGuideableProduct("bir iki üç dört beş altı ürün"),
);

/* 4. Rehber soruları: yalnız hazır liste yokken, yalnız ürünün kendisi istenirken. */
const sehpaGuide = cleanProductGuide({ intents: [], features: [{ label: "Ölçü", prompt: "Hangi ölçü?", choices: ["50 cm", "80 cm"] }, { label: "Malzeme", prompt: "Hangi malzeme?", choices: ["Ahşap", "Metal", "Cam"] }] })!;
setProductGuide("furniture", "Zigon Sehpa", sehpaGuide);
const sehpaKeys = listProfilesForCategory({ categoryId: "furniture", productType: "zigon sehpa" }).filter((p) => p.productGuide).map((p) => p.fieldKey);
const sehpaService = listProfilesForCategory({ categoryId: "furniture", productType: "zigon sehpa", needType: "service" }).filter((p) => p.productGuide).length;
setProductGuide("baby", "biberon", sehpaGuide);
const biberonGuide = listProfilesForCategory({ categoryId: "baby", productType: "biberon" }).filter((p) => p.productGuide).length;
check("guide questions are added for a product without a ready list", sehpaKeys.join(",") === "pg_olcu,pg_malzeme", sehpaKeys.join(","));
check("a ready list always wins over the guide, and a repair request gets no product questions", biberonGuide === 0 && sehpaService === 0);
setProductGuide("baby", "biberon", null);
setProductGuide("baby", "emzik", cleanProductGuide({ intents: ["rental"], features: [] }));
check("the guide's own answer decides the request type question", asksIntent("baby", "emzik") && needOptions("baby", "emzik") === "product,rental");
setProductGuide("appliances", "klima", cleanProductGuide({ intents: [], features: [] }));
setProductGuide("technology", "e-ticaret sitesi", cleanProductGuide({ intents: ["installation", "service"], features: [] }));
check(
  "a guide can add a request type but cannot remove a listed one, and is not read in technology",
  asksIntent("appliances", "klima") && needOptions("appliances", "klima") === "product,installation,service,part" && !asksIntent("technology", "e-ticaret sitesi"),
);
setProductGuide("appliances", "klima", null);
setProductGuide("technology", "e-ticaret sitesi", null);
setProductGuide("baby", "emzik", null);

/* 5. Öne çıkarılan sorular: ürünün kendi özellikleri, en çok üç. */
const recommend = (categoryId: string, productType: string, skipped: string[] = []) =>
  scheduleNextQuestions({ categoryId, hybridCandidates: [], values: { productType, budget: "5000", city: "İstanbul / Kadıköy", quantity: "1 adet" }, optionalSkippedKeys: skipped, rawText: productType })
    .recommended.map((q) => q.fieldKey);
const walk = (categoryId: string, productType: string) => {
  const seen: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    const next = recommend(categoryId, productType, seen)[0];
    if (!next) break;
    seen.push(next);
  }
  return seen;
};
const sehpaWalk = walk("furniture", "zigon sehpa");
const washerWalk = walk("appliances", "çamaşır makinesi");
const washerFeatures = washerWalk.filter((key) => !["needType", "brand", "condition"].includes(key));
check("the guide's features are put in front for a product without a ready list", sehpaWalk.includes("pg_olcu") && sehpaWalk.includes("pg_malzeme") && sehpaWalk.includes("brand"), sehpaWalk.join(","));
check("at most three product features are put in front over the whole flow", washerFeatures.length === 3, washerWalk.join(","));
const printWalk = walk("printing", "kartvizit");
check("printing keeps its own list without the feature cap", printWalk.some((key) => /design/iu.test(key)), printWalk.join(","));
clearProductGuides();

/* 6. Cevaplar tedarikçiye gider. */
const lines = productAnswerLines({
  categoryId: "baby",
  productType: "biberon",
  fields: {
    feedingBottleCapacity: { kind: "VALUE", value: "240-260 ml", provenance: "EXPLICIT_BROWSE" },
    feedingBottleMaterial: { kind: "VALUE", value: "Cam", provenance: "INFERRED" },
    brand: { kind: "VALUE", value: "Chicco", provenance: "EXPLICIT_TEXT" },
    condition: { kind: "VALUE", value: "Sıfır", provenance: "EXPLICIT_BROWSE" },
  },
  formKeys: ["needType", "condition"],
});
check(
  "the person's own product answers become lines; guesses and form fields do not",
  lines.map((l) => `${l.label}=${l.value}`).join(" | ") === "Marka=Chicco | Hacim=240-260 ml",
  lines.map((l) => `${l.label}=${l.value}`).join(" | "),
);
const description = composeProfessionalDescription({ categoryId: "baby", rawText: "biberon", answerLines: [{ label: "Hacim", value: "240-260 ml" }], fields: [] });
check("the published description carries the answers", description.includes("• Hacim: 240-260 ml"), description);

/* 7. Kısa ürün işareti sözcük içinde eşleşmez. */
const camera = resolveCategoryQuestionContract({ categoryId: "technology", productType: "güvenlik kamerası", needType: "hardware" });
check("a security camera does not get the television questions", !camera?.questions.some((q) => q.fieldKey === "screenSize"), camera?.questions.map((q) => q.fieldKey).join(","));
check("a television still does", Boolean(resolveCategoryQuestionContract({ categoryId: "technology", productType: "akıllı tv", needType: "hardware" })?.questions.some((q) => q.fieldKey === "screenSize")));

/* 8. Uç, sayfa ve tablo. */
const route = read("src/app/api/product-guide/route.ts");
const store = read("src/server/ai/product-guide.ts");
const page = read("src/app/talep/page.tsx");
const hook = read("src/hooks/useProductGuide.ts");
const migration = read("prisma/migrations/20261203260000_product_guide/migration.sql");
check(
  "the endpoint checks the origin, limits each source and accepts only product roots and short product names",
  route.includes("origin.host !== request.headers.get(\"host\")") && route.includes("\"product.guide.min\"") && route.includes("\"product.guide.day\"") &&
    route.includes("PRODUCT_GUIDE_CATEGORIES.has(categoryId)") && route.includes("isGuideableProduct(product)"),
);
check(
  "a guide is written once per product and read back before the model is asked",
  store.indexOf("SELECT \"guide\"::text") < store.indexOf("writeProductGuideWith(") && store.includes("ON CONFLICT (\"categoryId\", \"productKey\", \"version\") DO NOTHING") &&
    /* Maliyeti günlük yazım tavanı sınırlar; okuma tavana sayılmaz. */
    store.indexOf("spendWrite();\n    const guide = await writeProductGuideWith(") > store.indexOf("SELECT \"guide\"::text") && store.includes("PRODUCT_GUIDE_DAILY_WRITE_CAP = 5_000"),
);
check(
  "the talep page loads the guide, recomputes questions when it arrives and sends the answers",
  page.includes("useProductGuide(activeCategoryId, guideProduct.productType, !hybrid.isSyncing)") && page.includes("    productGuideRevision,\n  ]);") &&
    page.includes("    answerLines,\n  });") && hook.includes("PRODUCT_GUIDE_PAGE_ENABLED && enabled"),
);
console.log(`(bilgi) sayfa rehberi yüklüyor mu: ${PRODUCT_GUIDE_PAGE_ENABLED ? "evet" : "hayır, önce kapalı yayın"}`);
check(
  "the guide table adds only a new table and is closed to the data API",
  migration.includes("CREATE TABLE \"ProductGuide\"") && migration.includes("ALTER TABLE \"ProductGuide\" ENABLE ROW LEVEL SECURITY") &&
    migration.includes("REVOKE ALL ON TABLE \"ProductGuide\" FROM anon, authenticated") &&
    !/^\s*(?:DROP|UPDATE|DELETE|INSERT)\b|ALTER TABLE "(?!ProductGuide")/mu.test(migration),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
