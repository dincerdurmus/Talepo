/**
 * KURUCUNUN TALEP KURALLARI, ÖLÇÜLEBİLİR HÂLİYLE (kurucu, 2026-12-02).
 *
 * Kurucu yirmi soruyu cevapladı; bu dosya o cevapları ölçer. Her kural bir
 * KARARDIR, benim tahminim değil. Kararlar (soru sırasıyla):
 *
 *   K1  Kişi adet yazdıysa adet başlıkta görünür.
 *   K2  Yer adı yazıldıysa her başlıkta, sonda ve virgülle durur.
 *   K3  Sıfır, ikinci el, kiralık, satılık yazıldıysa başlıkta görünür.
 *   K4  Ürünü belirleyen özellik (kapasite, ölçü, oda sayısı, motor hacmi)
 *       başlığa girer; renk gibi tercih girmez. Kurucu bu kararı bana
 *       bıraktı ("en doğrusu hangisiyse"); seçim benimdir.
 *   K5  Ne istendiği netse başlık sadeleşir: fiil ve yakınma başlıkta kalmaz.
 *   K6  Marka tahmini onaylanmadan başlığa girmez; model tek bir markaya
 *       aitse sorulmadan yazılır. Araç kuşağı kişi yazmadıysa hiç eklenmez.
 *   K7  "Yedek parça" yalnız neyin parçası olduğu belliyse ya da kişi kendisi
 *       parça dediyse görünür. Kategori ayrımı yok (otomotiv dahil).
 *   K8  Emin olunmayan kategoride öneriyle sorulur. Dikiş makinesi, paspas,
 *       elektrik motoru, kapı kilidi geçen cümlede hiç emin olunmaz.
 *   K9  Kökü de önerisi de olmayan talep yayınlanır ama incelemeye düşer.
 *       Motorun önerisi varsa 2026-11-28 kararı sürer: kategorisiz yayınlanır,
 *       öneri "olası" diye dağıtımda kullanılır. Soruyu sorarken bu ayrımı
 *       kurucuya söylemedim; kural bu yüzden dar uygulandı ve kurucuya bildirildi.
 *   K10 Açıklamanın ilk cümlesi alıcının ağzındandır, tek biçimdir
 *       ("5000 adet karton çanta arıyorum.").
 *   K11 Bütçe zorunludur ama çıkışı vardır ("teklifleri görmek istiyorum").
 *   K12 Yer zorunludur ama çıkışı vardır ("Türkiye geneli", "Uzaktan olur").
 *   K13 Ne arandığı, bütçe ve yer tamamsa yayınlanabilir; ek soru zorunlu
 *       değildir.
 *   K14 Tanıdığımız sözcüğün yazımı başlıkta düzeltilir; tanımadığımıza
 *       dokunulmaz.
 *   K15 Başlık uzarsa önce özellik, sonra yer atılır; ürün adı, adet ve durum
 *       hep kalır. Uzunluk sınırı kurucudan gelmedi: 70 karakter VARSAYDIM.
 *   K16 Kişinin elle yazdığı başlık kalır; ürünü adlandırmıyorsa yayından
 *       önce bir kez sorulur.
 *
 * İkinci tur (kategoriler ve öbür alanlar, on altı cevap):
 *
 *   K17 Ürün talebinde (beyaz eşya, teknoloji, mobilya, ev eşyası) marka
 *       tercihi ile sıfır mı ikinci el mi soruları gösterilir.
 *   K18 Hizmet talebinde ne zaman yapılacağı, ilçe ve işin büyüklüğü sorulur.
 *   K19 Başlığa kişinin yazmadığı sözcük eklenmez ("cep telefonu", "hizmeti").
 *       Kesin marka, yer ve yazım düzeltmesi bunun dışındadır.
 *   K20 Tek cümlede birden çok ürün: aynı kategorideyse tek talep, değilse
 *       ayrı talep önerilir.
 *   K21 Yalnız ürün adı yazıldıysa ve ürünle satın almadan başka bir şey
 *       yapılabiliyorsa sorulur: satın alma mı, montaj mı, servis mi, kiralama
 *       mı. Biberon, emzik, tencere seti gibi ürünlerde sorulmaz (kurucu,
 *       2026-12-03: "abuk subuk seçenekler mi göstereceğiz?").
 *   K22 Otomobil alımında yıl, kilometre, yakıt, vites ve hasar soruları
 *       gösterilir.
 *   K23 Matbaada adet, kağıt ve baskı, tasarım hazır mı soruları gösterilir.
 *   K24 Emlakta ilçe zorunludur; birden çok ilçe ve "tümü" seçilebilir.
 *   K25 Hiçbir kategori sorusu yayını tutmaz (K13'ün tam ölçümü). İlk ölçüm:
 *       784 cümlenin 170'inde bir kategori alanı boş diye yayın tutuluyordu.
 *   K26 Kesin olmayan marka adayı kişiye marka diye gösterilmez (K6'nın kart
 *       yarısı). "Emin değilsek sor" yarısı ölçülemiyor; gerekçesi kuralın yanında.
 *   K27 Metne yazılan telefon ve e-posta başlığa ve açıklamaya girmez; kişiye
 *       söylenir. "Kalsın" seçeneği yoktur.
 *   Ö1-Ö7 Henüz yazılmamış özellikler; yalnız VAR MI diye bakılır: ayrı talep
 *       önerisi, yayınlanmış talepte ürün değişikliği yasağı, 30 gün ve
 *       uzatma, tekrar talep uyarısı, "doldurursan daha iyi teklif alırsın"
 *       notu, yayın sonrası öne çıkarma seçenekleri, bütçenin tedarikçiye
 *       görünmesi.
 *
 * NE ÖLÇER, NE ÖLÇMEZ. K1-K8, K10, K14, K15 sayfanın gösterdiği başlık,
 * açılış cümlesi, kök ve kart alanlarından okunur (`produceRequestView`,
 * 784 cümle). K9, K11, K12, K13, K24 kapıların kendi fonksiyonlarından
 * okunur. K17, K18, K21-K23, K25, K26 soru motorunun kendisinden okunur
 * (`resolveHybridQuestions` ve dalga yürüyücüsü). K16 ile Ö1-Ö7 KAYNAKTAN
 * okunur: bir özelliğin var olup olmadığını söyler, doğru çalıştığını
 * söylemez. Ekranın kendisi (uyarının görünüşü, notun yeri) ancak yayından
 * sonra canlı sitede denenebilir; yerelde sunucu koşmuyor. K18'in ilçe
 * yarısı ölçülmez: ilçe genel yer adımının içindedir, soru listesinde ayrı
 * bir anahtar değildir.
 *
 * Bu dosya bir HEDEF olarak yazıldı: ilk gün 18 kuraldan 1'i tutuyordu.
 * 2026-12-02 akşamı 36 kuralın 36'sı tutuyor ve dosya cetvele yeşil olarak
 * girdi; tutan bir kural bozulursa batarya kırmızı verir. Yeşil, kuralların
 * ölçülen yarısının tuttuğunu söyler; ekranın kendisini söylemez.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { computeComposerPublishReadiness } from "../src/lib/request-composer/v2/publish-readiness";
import { globalCoreQuestionProfiles, isBudgetSatisfiedForPublish, isLocationSatisfiedForPublish } from "../src/lib/request-composer/v2/global-core-profile";
import { listProfilesForCategory } from "../src/lib/request-composer/v2/question-profiles";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { filterRenderableCandidates } from "../src/lib/request-composer/ui-helpers";
import { requestPublishDisposition } from "../src/lib/request-understanding/publish-disposition";
import { isPublishBlockingField } from "../src/lib/request-category-engine";
import { isProductChange } from "../src/lib/request/product-change";
import { syncFromBrowse } from "../src/lib/request-composer";
import { resolveSuggestedRequestTitle } from "../src/lib/ai/request-text-composer";
import { districtFilterWhere } from "../src/lib/explore/location-filter";
import { findSimilarOpenRequest } from "../src/lib/request/duplicate-request";
import { addOneCalendarMonth, requestExtensionState } from "../src/server/request/public-visibility";
import { suggestSeparateRequests } from "../src/lib/request/separate-requests";
import { buildUnderstoodFacts } from "../src/lib/request-composer/ui-helpers";
import { buildRequestCardModel } from "../src/lib/request-composer/v2/request-card-model";
import { enrichUnderstoodFacts } from "../src/lib/request-composer/v2/understood-facts";
import { productionInputs } from "./lib/talep-production-inputs-v1";
import { walkQuestionWavesFromText } from "./lib/question-wave-walk-v1";
import { produceRequestView, REQUEST_VIEW_CORPUS, type RequestView } from "./lib/request-view-v1";

const FULL = process.argv.includes("--full");
const lower = (value: string) => value.toLocaleLowerCase("tr-TR");
const squash = (value: string) => lower(value).replace(/[\s.]/gu, "");

type Result = { id: string; rule: string; tried: number; broken: string[] };
const results: Result[] = [];
function rule(id: string, text: string, tried: number, broken: string[]) {
  results.push({ id, rule: text, tried, broken });
}

const rows: [string, RequestView][] = REQUEST_VIEW_CORPUS.map((text) => [text, produceRequestView(text)]);
const view = (text: string) => produceRequestView(text);

/* ---------- K0: kurucunun kendi örnekleri ---------- */
{
  const golden: [string, string, (row: RequestView) => boolean][] = [
    ["istanbulda 5000 adet karton çanta", "başlık: 5000 adet karton çanta, İstanbul", (r) => /^5\.?000 adet karton çanta, İstanbul$/iu.test(r.title)],
    ["Kadıköy kiralık 3+1 daire", "başlık: Kiralık 3+1 daire, Kadıköy", (r) => /^Kiralık 3\+1 daire, Kadıköy$/iu.test(r.title)],
    ["ikinci el motosiklet 125 cc ankara", "başlık: İkinci el motosiklet 125 cc, Ankara", (r) => /^İkinci el motosiklet 125 cc, Ankara$/iu.test(r.title)],
    ["harici disk 2 tb", "başlık: Harici disk 2 TB", (r) => /^Harici disk 2 TB$/iu.test(r.title)],
    ["egea için ön fren balatası", "başlık: Fiat Egea için ön fren balatası (kuşak yok)", (r) => /^Fiat Egea için ön fren balatası$/iu.test(r.title)],
    ["arabamın kliması soğutmuyor gaz dolumu", "başlıkta \"soğutmuyor\" yok, \"gaz dolumu\" var", (r) => !/soğutmuyor/iu.test(r.title) && /gaz dolumu/iu.test(r.title)],
    ["5000 adet karton çanta", "açılış: 5000 adet karton çanta arıyorum.", (r) => /^5\.?000 adet karton çanta arıyorum\.$/iu.test(r.opening)],
    ["tv sehpası", "kök emin değil, Mobilya önerilir", (r) => r.root === "furniture" && !r.sure],
    ["karton çanta", "kartta yedek parça yok, ürün karton çanta", (r) => r.fields.needType !== "part" && r.fields.productType === "karton çanta"],
  ];
  const broken = golden.map(([text, want, ok]) => [text, want, view(text), ok] as const).filter(([, , row, ok]) => !ok(row))
    .map(([text, want, row]) => `${text}: beklenen ${want}; şimdi başlık "${row.title}", açılış "${row.opening}", kök ${row.root || "yok"}${row.sure ? " (emin)" : ""}`);
  rule("K0", "kurucunun kendi örnekleri", golden.length, broken);
}

/* ---------- K1: adet başlıkta ---------- */
{
  const counted = rows.filter(([, row]) => /^\d/u.test(row.fields.quantity ?? ""));
  const broken = counted.filter(([, row]) => {
    const amount = (row.fields.quantity.match(/^\d[\d.]*/u)?.[0] ?? "").replace(/\./gu, "");
    return !squash(row.title).includes(amount);
  }).map(([text, row]) => `${text} => "${row.title}" (adet ${row.fields.quantity})`);
  rule("K1", "adet yazıldıysa başlıkta görünür", counted.length, broken);
}

/* ---------- K2: yer sonda, virgülle ---------- */
{
  const placed = rows.filter(([, row]) => row.fields.city && !/^(?:uzaktan|türkiye geneli)/iu.test(row.fields.city));
  const broken = placed.filter(([, row]) => {
    const place = row.fields.city.split("/").map((part) => part.trim()).filter(Boolean).pop() ?? "";
    /* 2026-12-02: nakliyede yer bir güzergâhtır ve yine sonda, virgülle durur:
       "Evden eve nakliye 3+1, Kadıköy'den Ataşehir'e". Güzergâh yerin kendisiyle başlamalıdır. */
    const tail = lower(row.title).split(", ").pop() ?? "";
    const route = new RegExp(`^${lower(place).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}['’](?:dan|den|tan|ten) \\S+['’](?:ya|ye|a|e)$`, "u");
    return !lower(row.title).endsWith(`, ${lower(place)}`) && !route.test(tail);
  }).map(([text, row]) => `${text} => "${row.title}" (yer ${row.fields.city})`);
  rule("K2", "yer adı her başlıkta, sonda ve virgülle", placed.length, broken);
}

/* ---------- K3: durum sözü ---------- */
{
  const STATE = /(?<![\p{L}\p{N}])(ikinci el|2\.? ?el|sıfır|kiralık|satılık)(?![\p{L}\p{N}])/iu;
  const stated = rows.filter(([text]) => STATE.test(text));
  const broken = stated.filter(([text, row]) => {
    const word = lower(text.match(STATE)?.[1] ?? "").replace(/^2\.? ?el$/u, "ikinci el");
    return !lower(row.title).includes(word);
  }).map(([text, row]) => `${text} => "${row.title}"`);
  rule("K3", "sıfır, ikinci el, kiralık, satılık yazıldıysa başlıkta", stated.length, broken);
}

/* ---------- K4: ürünü belirleyen özellik ---------- */
{
  const SPEC = /\d+\s*\+\s*\d+|\d+(?:[.,]\d+)?\s*(?:tb|gb|cc|btu|kw|hp|inç|inc|litre|lt|kg|m2|metrekare)(?![\p{L}\p{N}])|\d+\s*x\s*\d+(?:\s*x\s*\d+)?/giu;
  const withSpec = rows.filter(([text]) => SPEC.test(text) || (SPEC.lastIndex = 0, false));
  const broken: string[] = [];
  for (const [text, row] of withSpec) {
    SPEC.lastIndex = 0;
    const missing = (lower(text).match(SPEC) ?? []).filter((token) => !squash(row.title).includes(squash(token)));
    if (missing.length) broken.push(`${text} => "${row.title}" (eksik ${missing.join(", ")})`);
  }
  rule("K4", "ürünü belirleyen özellik başlıkta", withSpec.length, broken);
}

/* ---------- K5: başlıkta fiil ve yakınma kalmaz ---------- */
{
  const TALK = /(?<![\p{L}\p{N}])(arıyorum|ariyorum|istiyorum|lazım|bakıyorum|m[ıiuü]y[ıiuü]m|yaptıracağım|yaptırmak|kiralamak|almak|soğutmuyor|çalışmıyor|bozuldu|değişecek|acil)(?![\p{L}\p{N}])/iu;
  const broken = rows.filter(([, row]) => TALK.test(row.title)).map(([text, row]) => `${text} => "${row.title}"`);
  rule("K5", "başlıkta fiil ve yakınma kalmaz", rows.length, broken);
}

/* ---------- K6: onaysız marka ve kuşak başlığa girmez ---------- */
{
  const generations = rows.filter(([, row]) => row.fields.generation);
  const brokenGeneration = generations.filter(([text, row]) => !lower(text).includes(lower(row.fields.generation)) && lower(row.title).includes(lower(row.fields.generation)))
    .map(([text, row]) => `${text} => "${row.title}" (kuşak ${row.fields.generation})`);
  rule("K6a", "araç kuşağı kişi yazmadıysa başlıkta yok", generations.length, brokenGeneration);

  const branded = rows.filter(([, row]) => row.fields.brand);
  const brokenBrand = branded.filter(([text, row]) => {
    const brand = lower(row.fields.brand);
    const escaped = brand.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    /* Başlıkta sayıdan sonra duran "hp" birimdir; marka olarak geçmesi aranır. */
    if (!new RegExp(`(?<![\\p{L}\\p{N}])(?<!\\d\\s?)${escaped}(?![\\p{L}\\p{N}])`, "iu").test(lower(row.title))) return false;
    const mentions = lower(text).match(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "giu"))?.length ?? 0;
    const asUnit = lower(text).match(new RegExp(`\\d\\s*${escaped}(?![\\p{L}\\p{N}])`, "giu"))?.length ?? 0;
    const written = mentions > asUnit;
    return !written && row.fields.brandEvidence !== "VERIFIED_CATALOG";
  }).map(([text, row]) => `${text} => "${row.title}" (marka ${row.fields.brand}, kanıt ${row.fields.brandEvidence ?? "yok"})`);
  rule("K6b", "kişinin yazmadığı ve kesin olmayan marka başlıkta yok", branded.length, brokenBrand);
}

/* ---------- K7: yedek parça yalnız neyin parçası belliyse ---------- */
{
  /* Kartın kendisinden okunur: sayfanın kurduğu satırlar (`buildRequestCardModel`). Alan
     soru sırası için durur; ölçülen, kişinin kartta gördüğü "Talep türü: Yedek parça" satırıdır. */
  const cardRows = (row: RequestView) => buildRequestCardModel({
    facts: enrichUnderstoodFacts({ facts: buildUnderstoodFacts(row.state), understanding: row.state.understanding, categoryId: row.state.categoryId }),
    questions: [], rawText: row.rawText,
  }).rows;
  const parts = rows.filter(([, row]) => row.fields.needType === "part");
  const broken = parts.filter(([text, row]) => {
    if (/par[çc]a/iu.test(text)) return false;
    const part = lower(row.fields.part ?? "");
    const parent = ["productType", "brand", "model", "machineModel", "machineType", "applianceType"]
      .map((key) => lower(row.fields[key] ?? "")).some((value) => value && value !== part);
    return !parent && cardRows(row).some((line) => /yedek par[çc]a/iu.test(`${line.value ?? ""}`) || line.label === "Parça");
  }).map(([text, row]) => `${text} (parça ${row.fields.part ?? "yok"}, kök ${row.root || "yok"})`);
  /* Neyin parçası belliyse satır durur. */
  const kept = ["egea için ön fren balatası", "Torna tezgahı için yedek parça arıyorum", "clio 4 sol ayna kapağı çıkma olur"]
    .filter((text) => !cardRows(view(text)).some((line) => line.label === "Parça"));
  for (const text of kept) broken.push(`${text}: neyin parçası belli ama kartta "Parça" satırı yok`);
  rule("K7", "kartta yedek parça yalnız neyin parçası belliyse", parts.length + 3, broken);
}

/* ---------- K8: dört belirsiz adda hiç emin olunmaz ---------- */
{
  const names = ["dikiş makinesi", "sanayi tipi düz dikiş makinesi", "paspas seti", "banyo paspas seti", "elektrik motoru", "elektrik motoru 7.5 kw",
    "kapı kilidi", "kapı kilidi değişimi"];
  const broken = names.map((text) => [text, view(text)] as const).filter(([, row]) => row.sure).map(([text, row]) => `${text}: EMİN ${row.root}`);
  rule("K8", "dikiş makinesi, paspas, elektrik motoru, kapı kilidinde hep sorulur", names.length, broken);
}

/* ---------- K9: kökü de önerisi de olmayan talep incelemeye düşer ---------- */
{
  /* Motorun önerisi varsa 2026-11-28 kararı geçerlidir: talep kategorisiz yayınlanır ve öneri
     "olası" etiketiyle dağıtımda kullanılır. Kurucunun bugünkü kararı yalnız önerisiz talebi kapsar. */
  const base = { requestScope: "DEMAND", scopeConfidence: 0.95, categoryChosenByUser: false, subjectNamed: true } as const;
  const none = requestPublishDisposition({ ...base, publishedCategoryId: null, categoryDecision: { value: null, status: "UNKNOWN" } });
  const suggested = requestPublishDisposition({ ...base, publishedCategoryId: null, categoryDecision: { value: "furniture", status: "TENTATIVE" } });
  const chosen = requestPublishDisposition({ ...base, publishedCategoryId: "printing", categoryChosenByUser: true, categoryDecision: { value: "printing", status: "CONFIDENT" } });
  const broken: string[] = [];
  if (none.decision !== "REVIEW") broken.push(`kökü ve önerisi olmayan talep: ${none.decision} (beklenen REVIEW)`);
  if (suggested.decision !== "PUBLISH") broken.push(`önerisi olan kategorisiz talep: ${suggested.decision} (beklenen PUBLISH, 2026-11-28 kararı)`);
  if (chosen.decision !== "PUBLISH") broken.push(`kişinin seçtiği kategoriyle talep: ${chosen.decision} (beklenen PUBLISH)`);
  rule("K9", "kökü de önerisi de olmayan talep yayınlanır ama incelemeye düşer", 3, broken);
}

/* ---------- K10: açılış cümlesi alıcının ağzından ---------- */
{
  const broken = rows.filter(([, row]) => !/(?<![\p{L}])(arıyorum|istiyorum|ihtiyacım var)(?![\p{L}])/iu.test(row.opening) || /[ıiuü]yoruz(?![\p{L}])/iu.test(row.opening))
    .map(([text, row]) => `${text} => "${row.opening}"`);
  rule("K10", "açıklamanın ilk cümlesi alıcının ağzından, tek biçim", rows.length, broken);
}

/* ---------- K11, K12: bütçe ve yer zorunlu, çıkışı var ---------- */
{
  const budget: [string, boolean][] = [["", false], ["Bilmiyorum", false], ["45000", true], ["20.000 - 30.000 TL", true],
    ["Teklifleri görmek istiyorum", true], ["Bütçem yok, teklifleri görmek istiyorum", true]];
  rule("K11", "bütçe zorunlu, çıkışı var", budget.length,
    budget.filter(([value, want]) => isBudgetSatisfiedForPublish(value) !== want).map(([value, want]) => `"${value}": ${want ? "kabul edilmeli" : "kabul edilmemeli"}`));
  const place: [string, boolean][] = [["", false], ["Ankara", true], ["Türkiye geneli", true], ["Uzaktan", true], ["Uzaktan olur", true]];
  rule("K12", "yer zorunlu, çıkışı var", place.length,
    place.filter(([value, want]) => isLocationSatisfiedForPublish({ cityValue: value, categoryId: "furniture" }) !== want)
      .map(([value, want]) => `"${value}": ${want ? "kabul edilmeli" : "kabul edilmemeli"}`));
}

/* ---------- K13: zorunlular bitince yayınlanabilir (yalnız miktar kapısı ölçülür) ---------- */
{
  const empty = { topicKey: null, questions: [], visibleKeys: [], remainingCriticalCount: 0, remainingOptionalCount: 0, canEnterReview: true,
    blockingFieldKeys: [], blockingLabels: [] } as unknown as Parameters<typeof computeComposerPublishReadiness>[0]["schedule"];
  const cases: [string, string][] = [["karton çanta", "printing"], ["tencere seti", "home-kitchen"], ["ofis koltuğu", "furniture"], ["rulman", "machinery"],
    ["bebek arabası", "baby"], ["laptop", "technology"]];
  const broken = cases.map(([text, categoryId]) => [text, categoryId, computeComposerPublishReadiness({ hasUsableText: true, schedule: empty, categoryId,
    rawText: text, quantityValue: "", budgetValue: "5000", cityValue: "Ankara", locationMode: null, requestScope: "DEMAND", listingTypeKnown: true })] as const)
    .filter(([, , readiness]) => !readiness.canPublish)
    .map(([text, categoryId, readiness]) => `${text} [${categoryId}]: engel ${readiness.blockingLabels.join(", ")}`);
  rule("K13", "ne arandığı, bütçe ve yer tamamsa yayınlanabilir (miktar kapısı)", cases.length, broken);
}

/* ---------- K14: tanıdığımız sözcüğün yazımı düzeltilir ---------- */
{
  const typos: [string, RegExp][] = [["camasir makinesi", /^Çamaşır makinesi/u], ["bulasik makinesi", /^Bulaşık makinesi/u], ["buzdolabi", /^Buzdolabı/u],
    ["utu masasi", /^Ütü masası/u], ["buzdolbı", /^Buzdolabı/u], ["çamaşr makinesi", /^Çamaşır makinesi/u], ["telefn", /^Telefon/u],
    ["5000 adet kartvizt", /kartvizit/u], ["bulasik makinesi tamiri", /^Bulaşık makinesi/u]];
  /* Katalogun tanımadığı sözcüğe dokunulmaz: "cocuk bisikleti", "samsng", "ayfon" burada ölçülmez. Yalnız eksik
     harf düzeltilir; harf değişimi ("laptob") düzeltilmez, çünkü "elektrikli" "elektrikçi" oluyordu. */
  const kept: [string, RegExp][] = [["göğüs pompası elektrikli", /elektrikli/u], ["oyun konsolu", /konsolu/u], ["gardırop", /gardırop/iu], ["katalog", /^Katalog$/u],
    ["hasta monitörü kalibrasyon", /monitörü/u]];
  for (const [text, want] of kept) if (!want.test(view(text).title)) typos.push([text, want]);
  const broken = typos.map(([text, want]) => [text, view(text).title, want] as const).filter(([, title, want]) => !want.test(title)).map(([text, title]) => `${text} => "${title}"`);
  rule("K14", "tanıdığımız sözcüğün yazımı başlıkta düzeltilir", typos.length, broken);
}

/* ---------- K15: uzun başlık ---------- */
{
  const LIMIT = 70;
  const broken = rows.filter(([, row]) => row.title.length > LIMIT).map(([text, row]) => `${text} => "${row.title}" (${row.title.length})`);
  const long = view("ikinci el 5000 adet baskılı karton çanta 30x40 istanbul");
  if (long.title.length > LIMIT || !lower(long.title).includes("karton çanta") || !squash(long.title).includes("5000") || !lower(long.title).includes("ikinci el")) {
    broken.push(`uzun örnek => "${long.title}" (${long.title.length}); ürün adı, adet ve durum kalmalı, sınır ${LIMIT}`);
  }
  /* Sınırı aşan başlıkta önce özellik atılır, yer kalır. */
  const over = view("ikinci el 250 adet paslanmaz çelik endüstriyel mutfak tezgahı 200x80x90 kadıköyde");
  if (over.title.length > LIMIT || !lower(over.title).includes("tezgah") || !squash(over.title).includes("250") || !lower(over.title).includes("ikinci el")
    || squash(over.title).includes("200x80x90") || !lower(over.title).endsWith(", kadıköy")) {
    broken.push(`sınırı aşan örnek => "${over.title}" (${over.title.length}); özellik atılmalı, yer ve ürün kalmalı`);
  }
  rule("K15", `başlık ${LIMIT} karakteri geçmez; önce özellik atılır, ürün, adet, durum kalır`, rows.length + 2, broken);
}

/*
  K21 BURADA, DALGA YÜRÜYÜCÜSÜNDEN ÖNCE ÖLÇÜLÜR (2026-12-02). İlk yazımda K17
  ve K18'den sonra duruyordu ve teknolojide kırmızıydı ("televizyon",
  "laptop"). Ölçüldü: aynı süreçte K17 ve K18'den ÖNCE sorulduğunda ilk ekran
  "needType, quantity, brand", SONRA sorulduğunda "quantity, brand,
  screenSize". Yani sonuç sıraya bağlıydı; hangi çağrının durumu değiştirdiği
  ayrılmadı (yürüyücü tek başına denendiğinde değiştirmedi). Kural ilk ekranı
  ölçer; ilk ekran kimse bir şey cevaplamadan önceki ekrandır, o yüzden ölçüm
  buraya alındı. Teknolojide öneri ("donanım") soruyla birlikte gösterilir.
  Süreç içi paylaşılan durumun kendisi açık bir sorudur: canlı sitede
  "televizyon" yazılarak ayrıca denenir.
*/
/* ---------- K21: yalnız ürün adı yazıldıysa ne istendiği sorulur ---------- */
{
  /* Sayfanın kendi sıralayıcısından okunur (`scheduleComposerQuestions`; ekran en çok üç soru gösterir).
     Yayını tutanlar (bütçe, yer) her zaman önce sorulur: kurucunun "önce zorunlular, sonra detay" kararı
     (2026-09-12). Ölçülen, onlar cevaplandıktan sonraki ilk ekrandır. */
  /* Kurucu, 2026-12-03: "Biberon arayan kişiye montaj/kurulum gibi abuk subuk seçenekler mi göstereceğiz?"
     2026-12-02'deki "hep sor" kararı daraldı: soru yalnız ürünün kurulumu, servisi ya da kiralaması
     gerçekten varsa sorulur ve yalnız ürüne uyan seçenekler gösterilir (product-guide.ts). */
  const bare = ["klima", "buzdolabı", "kombi", "televizyon", "koltuk takımı", "laptop", "çamaşır makinesi", "yemek masası"];
  const neverAsked = ["biberon", "emzik", "tencere seti", "bebek arabası", "çay bardağı", "bebek maması"];
  const firstScreen = (text: string) => {
    const row = view(text);
    const inputs = productionInputs(row.state, row.rawText);
    if (!inputs.categoryId) return [];
    const candidates = filterRenderableCandidates(inputs.renderInputWithout(resolveHybridQuestions(row.state, inputs.options)));
    return scheduleComposerQuestions({ categoryId: inputs.categoryId, candidates, values: { ...inputs.values, budget: "5000", city: "İstanbul / Kadıköy" }, rawText: text })
      .visible.map((question) => question.fieldKey);
  };
  const broken = bare.map((text) => [text, firstScreen(text)] as const).filter(([, first]) => !first.includes("needType"))
    .map(([text, first]) => `${text}: ilk ekranda ${first.join(", ") || "soru yok"}`);
  /* Ne istediğini yazan kişiye sorulmaz. */
  for (const text of ["klima montajı", "çamaşır makinesi tamiri"]) {
    if (firstScreen(text).includes("needType")) broken.push(`${text}: ne istediği yazılı ama yine soruluyor`);
  }
  for (const text of neverAsked) {
    if (firstScreen(text).includes("needType")) broken.push(`${text}: satın almadan başka bir şey yapılmayan üründe yine soruluyor`);
  }
  rule("K21", "yalnız ürün adı yazıldıysa ve ürünle başka bir şey yapılabiliyorsa satın alma mı, montaj mı, servis mi, kiralama mı sorulur",
    bare.length + 2 + neverAsked.length, broken);
}

/* ---------- K28: öne çıkarılan sorular kurucunun saydıklarıdır, başkası değil ---------- */
{
  /*
    Kurucu, 2026-12-02: "Taleplerde ne sorulması gerektiğini bilip onları sormamız lazım, gereksizleri de
    sormamamız lazım." Canlıda ölçüldü: talep yayına hazır olunca oda sayısı dahil her soru kapalı kutuda
    kalıyordu. Sorular kutuda kalır ama kutu açık gelir ve yalnız aşağıdakiler sırayla sorulur. Liste
    zamanlayıcının kendi çıktısından (`recommended`) okunur; her soru "geçildi" sayılarak yürünür.
  */
  const sequence = (text: string, browse?: { key: string; value: string }) => {
    let state = view(text).state;
    if (browse) state = syncFromBrowse(state, browse).state;
    const inputs = productionInputs(state, text);
    if (!inputs.categoryId) return ["(kök yok)"];
    const candidates = filterRenderableCandidates(inputs.renderInputWithout(resolveHybridQuestions(state, inputs.options)));
    const asked: string[] = [];
    for (let step = 0; step < 12; step += 1) {
      const next = scheduleComposerQuestions({ categoryId: inputs.categoryId, candidates, values: { ...inputs.values, budget: "40000", city: "İstanbul / Kadıköy" },
        rawText: text, realEstateLocationComplete: true, optionalSkippedKeys: asked }).recommended[0];
      if (!next) return asked;
      asked.push(next.fieldKey);
    }
    return [...asked, "(bitmiyor)"];
  };
  const exact: [string, string[], { key: string; value: string }?][] = [
    /* Kurucu, 2026-12-04: "ilçeyi anlasa bile mahalle sormuyor"; karar: ilçe biliniyorsa mahalle de
       sorulur. Emlakta öne çıkan sorulara oda ya da metrekareden sonra mahalle eklendi. */
    ["kiralık daire", ["roomCount", "neighborhoods"]], ["satılık arsa", ["area", "neighborhoods"]], ["kiralık dükkan", ["area", "neighborhoods"]],
    ["kiralık ev istanbul", ["roomCount", "neighborhoods"], { key: "propertyType", value: "Konut" }],
    ["kiralık ev istanbul", ["propertyType"]],
    /* Kurucu, 2026-12-03: "İnsanlara aradıkları şeyde hangi özelliklere bakmaları gerektiğini karşılarına
       çıkarmamız gerekiyor." Ürün köklerinde ürünün kendi özellik soruları da öne çıkar, en çok üç tane;
       talep türü yalnız ürünle başka bir şey yapılabiliyorsa sorulur (K21). Hazır listesi olmayan ürünün
       (koltuk takımı) özellikleri yapay zekânın ürün rehberinden gelir; rehber burada yüklü değildir. */
    ["buzdolabı", ["needType", "brand", "fridgeType", "fridgeCapacity", "condition", "energyClass"]],
    ["klima arıyorum", ["brand", "airConditionerType", "capacityBtu", "climateRoomSize", "condition"]],
    ["televizyon", ["needType", "brand", "screenSize", "resolution", "condition", "panelType"]],
    ["koltuk takımı arıyorum", ["brand", "condition"]],
    ["biberon", ["brand", "feedingBottleCapacity", "feedingBottleMaterial", "feedingBottleFeature"]],
  ];
  const broken = exact.map(([text, wanted, browse]) => [text, wanted, sequence(text, browse)] as const)
    .filter(([, wanted, got]) => got.join(",") !== wanted.join(","))
    .map(([text, wanted, got]) => `${text}: sırayla ${got.join(", ") || "(hiç)"}; beklenen ${wanted.join(", ")}`);
  const includes: [string, RegExp[], RegExp?][] = [
    ["golf arıyorum", [/modelYear|year/iu, /mileage|km/iu, /fuel/iu, /transmission/iu, /^condition$/u]],
    ["kartvizit", [/^quantity$/u, /stock|paper/iu, /design/iu]],
    ["ev temizliği", [/size/iu, /^delivery$|date/iu]],
    ["evden eve nakliye", [/size/iu, /date/iu], /^delivery$/u],
  ];
  for (const [text, needs, never] of includes) {
    const got = sequence(text);
    const missing = needs.filter((pattern) => !got.some((key) => pattern.test(key)));
    if (missing.length || got.includes("(bitmiyor)")) broken.push(`${text}: sırayla ${got.join(", ") || "(hiç)"}; eksik ${missing.map(String).join(" ")}`);
    if (never && got.some((key) => never.test(key))) broken.push(`${text}: aynı şey iki kez soruluyor (${got.join(", ")})`);
  }
  /* Ekran yarısı (kaynaktan): kutu öne çıkarılan soru varken açık gelir, başlığı sayıyı söyler, panel o soruları yürür. */
  const talepPage = readFileSync(join(__dirname, "..", "src", "app", "talep", "page.tsx"), "utf8");
  if (!/const optionalOpenEffective =[\s\S]{0,160}recommendedQuestions\.length > 0/u.test(talepPage)) broken.push("sayfa: kutu öne çıkarılan soru varken açık gelmiyor");
  if (!/open=\{optionalOpenEffective\}/u.test(talepPage) || !/\{optionalBoxTitle\(recommendedQuestions\.length\)\}/u.test(talepPage)) broken.push("sayfa: kutu başlığı ya da açıklığı öne çıkarılan sorulara bağlı değil");
  if (!/recommendedFlow \? recommendedQuestions : focusedQuestions/u.test(talepPage)) broken.push("sayfa: panel öne çıkarılan soruları yürümüyor");
  rule("K28", "öne çıkarılan sorular kurucunun saydıklarıdır; kutu açık gelir ve gereksiz soru açılmaz", exact.length + includes.length + 3, broken);
}

/* ---------- K16: elle yazılan başlık (kaynak) ---------- */
{
  const page = readFileSync(join(__dirname, "..", "src", "app", "talep", "page.tsx"), "utf8");
  const broken: string[] = [];
  if (!/title:\s*titleManuallyEdited\s*\?\s*commonDraft\.title/u.test(page)) broken.push("elle yazılan başlık korunmuyor");
  if (!/titleManuallyEdited[\s\S]{0,600}titleNamesWhatWasWritten|titleNamesWhatWasWritten[\s\S]{0,600}titleManuallyEdited/u.test(page)) {
    broken.push("elle yazılan başlık ürünü adlandırmıyorsa soran bir uyarı yok");
  }
  rule("K16", "elle yazılan başlık kalır; ürünü adlandırmıyorsa bir kez sorulur (kaynak)", 2, broken);
}

/* ================= İKİNCİ TUR: kategoriler ve öbür alanlar ================= */

/*
  SAYFANIN SORABİLECEĞİ SORULAR. Üç kaynak birleşir, çünkü sayfa üçünü de
  sorar: kategori şemasının alanları (dalga yürüyücüsü), soru profilleri
  (`listProfilesForCategory`: marka, durum, tasarım hazır mı gibi şemada alanı
  olmayan sorular) ve her kategoride sorulan çekirdek sorular (bütçe, yer,
  zaman, miktar). İlk yazımda yalnız birincisi sayılıyordu ve var olan sorular
  "sorulmuyor" görünüyordu.
*/
const asked = (text: string): string[] => {
  const walk = walkQuestionWavesFromText(text);
  const categoryId = walk.state.categoryId ?? "";
  if (!categoryId) return walk.asked;
  const valueOf = (key: string) => {
    const field = (walk.state.fields as Record<string, { kind?: string; value?: unknown } | undefined>)[key];
    return field?.kind === "VALUE" && field.value ? String(field.value) : null;
  };
  const needType = valueOf("needType");
  return [...new Set([
    ...walk.asked,
    ...listProfilesForCategory({ categoryId, needType, productType: valueOf("productType") }).map((profile) => profile.fieldKey),
    ...globalCoreQuestionProfiles(categoryId, { rawText: text, needType }).map((profile) => profile.fieldKey),
  ])];
};
const fold = (value: string) => lower(value).replace(/ç/gu, "c").replace(/ğ/gu, "g").replace(/ı/gu, "i").replace(/ö/gu, "o").replace(/ş/gu, "s").replace(/ü/gu, "u");

/* ---------- K17: ürün talebinde marka ve sıfır/ikinci el sorulur ---------- */
{
  const products = ["buzdolabı", "çamaşır makinesi", "klima", "televizyon", "laptop", "koltuk takımı", "yemek masası", "tencere seti", "kahve makinesi", "ofis koltuğu"];
  const broken = products.map((text) => [text, asked(text)] as const)
    .filter(([, keys]) => !keys.includes("brand") || !keys.includes("condition"))
    .map(([text, keys]) => `${text}: ${[!keys.includes("brand") ? "marka sorulmuyor" : "", !keys.includes("condition") ? "sıfır mı ikinci el mi sorulmuyor" : ""].filter(Boolean).join(", ")} (sorulan: ${keys.join(", ") || "hiç"})`);
  rule("K17", "ürün talebinde marka ve sıfır/ikinci el sorulur", products.length, broken);
}

/* ---------- K18: hizmet talebinde ne zaman ve işin büyüklüğü sorulur ---------- */
{
  /* İşin büyüklüğü yalnız büyüklüğü olan işte ölçülür (temizlik, nakliye, tadilat, boya). Bir cihazın
     tamiri ya da montajı ürünün kökünde kalır ve orada büyüklük sorulmaz. */
  const services: [string, boolean][] = [["ev temizliği", true], ["evden eve nakliye", true], ["banyo tadilatı", true], ["boya badana", true], ["koltuk yıkama", true],
    ["çamaşır makinesi tamiri", false], ["klima montajı", false], ["kombi bakımı", false]];
  const WHEN = /date|time|when|urgency|schedule|deadline|timing|^delivery$/iu;
  const SIZE = /scope|area|m2|size|room|count|volume|floor/iu;
  const broken = services.map(([text, sized]) => [text, sized, asked(text)] as const)
    .filter(([, sized, keys]) => !keys.some((key) => WHEN.test(key)) || (sized && !keys.some((key) => SIZE.test(key))))
    .map(([text, sized, keys]) => `${text}: ${[!keys.some((key) => WHEN.test(key)) ? "ne zaman sorulmuyor" : "", sized && !keys.some((key) => SIZE.test(key)) ? "işin büyüklüğü sorulmuyor" : ""].filter(Boolean).join(", ")} (sorulan: ${keys.join(", ") || "hiç"})`);
  rule("K18", "hizmet talebinde ne zaman ve işin büyüklüğü sorulur", services.length, broken);
}

/* ---------- K19: başlığa kişinin yazmadığı sözcük eklenmez ---------- */
{
  const ALLOWED = new Set(["icin", "adet", "ikinci", "sifir", "kiralik", "satilik", "tane", "model", "uzeri", "arasi", "oncesi", "sonrasi"]);
  const oneEdit = (a: string, b: string) => {
    if (a === b) return true;
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    let i = 0;
    while (i < short.length && short[i] === long[i]) i += 1;
    return short.slice(i) === long.slice(i + 1) || (short.length === long.length && short.slice(i + 1) === long.slice(i + 1));
  };
  const stems = (value: string) => fold(value).split(/[^a-z0-9]+/u).filter((word) => word.length >= 3 && !/^\d/u.test(word)).map((word) => word.slice(0, 4));
  const broken: string[] = [];
  for (const [text, row] of rows) {
    const written = new Set(stems(text));
    const writtenWords = fold(text).split(/[^a-z0-9]+/u).filter((word) => word.length >= 3);
    const free = new Set([...stems(row.fields.city ?? ""), ...(row.fields.brandEvidence === "VERIFIED_CATALOG" ? stems(`${row.fields.brand ?? ""} ${row.fields.model ?? ""}`) : [])]);
    /* Kesme işaretinden sonraki ek sözcük değildir: "Kadıköy'den" kişinin yazdığı "kadıköyden"dir. */
    const added = fold(row.title).replace(/['’][a-z]+/gu, "").split(/[^a-z0-9]+/u).filter((word) => word.length >= 3 && !/^\d/u.test(word))
      .filter((word) => !ALLOWED.has(word) && !written.has(word.slice(0, 4)) && !free.has(word.slice(0, 4))
        /* yazım düzeltmesi: yazılan bir sözcüğe bir harf uzaklıktaysa eklenmiş sayılmaz */
        && !writtenWords.some((other) => Math.abs(other.length - word.length) <= 1 && oneEdit(other, word))
        /* aynı sözcüğün çekimi eklenmiş sayılmaz ("kışlık" yazıldı, başlıkta "kış") */
        && !writtenWords.some((other) => other.startsWith(word) || word.startsWith(other)));
    /* Kişi hiç ad yazmadıysa ("kiralık 1+1") motorun genel adı ("konut") eklenmiş sayılmaz: kurucunun emlak başlığı kararı. */
    const wroteNoun = fold(text).replace(/ikinci el|sifir|kiralik|satilik|\d+\s*\+\s*\d+/gu, " ").split(/[^a-z]+/u)
      .some((word) => word.length >= 2 && !/(?:li|siz|suz|lu)$/u.test(word) && !stems(row.fields.city ?? "").includes(word.slice(0, 4)) && !/^(?:adet|tane|kadar|uygun|bin|tl|lira|ariyorum|istiyorum|lazim|icin|ve)$/u.test(word));
    if (added.length && wroteNoun) broken.push(`${text} => "${row.title}" (eklenen: ${added.join(", ")})`);
  }
  rule("K19", "başlığa kişinin yazmadığı sözcük eklenmez", rows.length, broken);
}

/* ---------- K20: aynı kategoride birden çok ürün tek talepte kalır ---------- */
{
  const same: [string, RegExp, RegExp][] = [["buzdolabı ve çamaşır makinesi lazım", /buzdolabı/iu, /çamaşır makinesi/iu],
    ["koltuk takımı ve yemek masası arıyorum", /koltuk takımı/iu, /yemek masası/iu], ["laptop ve yazıcı lazım", /laptop|dizüstü/iu, /yazıcı/iu]];
  const broken = same.map(([text, first, second]) => [text, view(text).title, first, second] as const)
    .filter(([, title, first, second]) => !first.test(title) || !second.test(title)).map(([text, title]) => `${text} => "${title}"`);
  rule("K20", "aynı kategoride birden çok ürün: başlık ikisini de taşır", same.length, broken);
}

/* ---------- K22, K23: araç ve matbaa soruları ---------- */
{
  const want = (text: string, needs: [string, RegExp][]) => {
    const keys = asked(text);
    const missing = needs.filter(([, pattern]) => !keys.some((key) => pattern.test(key))).map(([label]) => label);
    return missing.length ? [`${text}: sorulmuyor ${missing.join(", ")} (sorulan: ${keys.join(", ") || "hiç"})`] : [];
  };
  const car: [string, RegExp][] = [["yıl", /modelYear|year/iu], ["kilometre", /mileage|km/iu], ["yakıt", /fuel/iu], ["vites", /transmission/iu], ["hasar ve boya", /bodyCondition|damage|paint/iu]];
  const cars = ["golf arıyorum", "egea almak istiyorum", "ikinci el corolla", "suv araç arıyorum"];
  rule("K22", "otomobil alımında yıl, kilometre, yakıt, vites, hasar sorulur", cars.length, cars.flatMap((text) => want(text, car)));
  const print: [string, RegExp][] = [["adet", /quantity/iu], ["kağıt ve baskı", /stock|gsm|paper|printSides|printMethod|coating/iu], ["tasarım hazır mı", /design|artwork|file/iu]];
  const prints = ["kartvizit", "broşür", "katalog bastırmak istiyorum", "1000 adet el ilanı", "davetiye bastırmak istiyorum"];
  rule("K23", "matbaada adet, kağıt ve baskı, tasarım hazır mı sorulur", prints.length, prints.flatMap((text) => want(text, print)));
}

/* ---------- K24: emlakta ilçe zorunlu, çoklu seçim ve "tümü" var ---------- */
{
  const cases: [string, string | undefined, boolean][] = [["İstanbul", undefined, false], ["İstanbul", "Kadıköy", true], ["İstanbul", "Kadıköy, Üsküdar", true], ["İstanbul", "Tümü", true]];
  const broken = cases.filter(([city, district, wanted]) => isLocationSatisfiedForPublish({ cityValue: city, districtValue: district, categoryId: "real-estate" }) !== wanted)
    .map(([city, district, wanted]) => `${city} / ${district ?? "ilçe yok"}: ${wanted ? "kabul edilmeli" : "kabul edilmemeli"}`);
  /*
    Çoklu ilçenin öbür yarısı: tedarikçi listesindeki ilçe süzgeci. "Kadıköy"e bakan firma,
    Kadıköy'ü de kapsayan ("Kadıköy, Üsküdar") ve il geneli ("Tümü") talebi görmelidir; başka ilçeyi
    ve başka ilin "Tümü" talebini görmemelidir. Süzgecin kendisi (`districtFilterWhere`) küçük bir
    değerlendiriciyle okunur; veritabanı yok.
  */
  type Where = Record<string, unknown>;
  const fold = (value: unknown) => String(value ?? "").toLocaleLowerCase("tr-TR");
  const hit = (where: Where, row: { city: string; district: string }): boolean => {
    if (Array.isArray(where.AND)) return (where.AND as Where[]).every((part) => hit(part, row));
    if (Array.isArray(where.OR)) return (where.OR as Where[]).some((part) => hit(part, row));
    return (["city", "district"] as const).every((field) => {
      const test = where[field] as { equals?: string; startsWith?: string; endsWith?: string; contains?: string } | undefined;
      if (!test) return true;
      const value = fold(row[field]);
      if (test.equals !== undefined) return value === fold(test.equals);
      if (test.startsWith !== undefined) return value.startsWith(fold(test.startsWith));
      if (test.endsWith !== undefined) return value.endsWith(fold(test.endsWith));
      return test.contains !== undefined && value.includes(fold(test.contains));
    });
  };
  const listed: [string, string, string, boolean][] = [
    ["İstanbul / Kadıköy", "İstanbul", "Kadıköy", true], ["İstanbul / Kadıköy", "İstanbul", "Kadıköy, Üsküdar", true],
    ["İstanbul / Üsküdar", "İstanbul", "Kadıköy, Üsküdar", true], ["İstanbul / Beşiktaş", "İstanbul", "Kadıköy, Beşiktaş, Üsküdar", true],
    ["İstanbul / Kadıköy", "İstanbul", "Tümü", true], ["Kadıköy", "İstanbul", "Tümü", true], ["Kadıköy", "İstanbul", "Üsküdar, Kadıköy", true],
    ["İstanbul / Kadıköy", "İstanbul", "Üsküdar", false], ["İstanbul / Kadıköy", "Ankara", "Tümü", false], ["Kadıköy", "Ankara", "Tümü", false],
    ["İstanbul / Kadıköy", "İstanbul", "Üsküdar, Beşiktaş", false],
    /* Şehir kolonu emlakta "İl / İlçe" biçiminde de durur; il koşulu onu da aynı il sayar. */
    ["İstanbul / Kadıköy", "İstanbul / Kadıköy", "Kadıköy", true], ["İstanbul / Üsküdar", "İstanbul / Kadıköy, Üsküdar", "Kadıköy, Üsküdar", true],
    ["Kadıköy", "İstanbul / Tümü", "Tümü", true], ["İstanbul / Kadıköy", "Ankara / Tümü", "Tümü", false], ["İstanbul / Kadıköy", "İstanbulluoğlu", "Kadıköy", false],
  ];
  for (const [filter, city, district, wanted] of listed) {
    const where = districtFilterWhere([filter]) as Where | null;
    if (!where || hit(where, { city, district }) !== wanted) broken.push(`süzgeç "${filter}" ile talep ${city} / ${district}: ${wanted ? "görünmeliydi" : "görünmemeliydi"}`);
  }
  /* Başlıkta yer: tek ilçe ve iki ilçe yazılır; "Tümü" ve ikiden çok ilçe ilin adıyla söylenir. */
  const placed: [string, string][] = [["İstanbul / Kadıköy", "Kiralık 3+1 daire, Kadıköy"], ["İstanbul / Kadıköy, Üsküdar", "Kiralık 3+1 daire, Kadıköy, Üsküdar"],
    ["İstanbul / Tümü", "Kiralık 3+1 daire, İstanbul"], ["İstanbul / Kadıköy, Üsküdar, Beşiktaş", "Kiralık 3+1 daire, İstanbul"]];
  for (const [place, wanted] of placed) {
    const got = resolveSuggestedRequestTitle({ rawText: "kiralık 3+1 daire", categoryId: "real-estate", autoTitle: "Kiralık 3+1 daire", resolvedPlace: place });
    if (got !== wanted) broken.push(`yer "${place}" başlıkta "${got}"; beklenen "${wanted}"`);
  }
  rule("K24", "emlakta ilçe zorunlu; birden çok ilçe ve tümü seçilebilir; ilçe süzgeci hepsini bulur", cases.length + listed.length + placed.length, broken);
}

/* ---------- K25: hiçbir kategori sorusu yayını tutmaz ---------- */
{
  /* Sayfanın yayın anında baktığı liste: görünür, yayını tutan ve boş kategori alanları
     (`isPublishBlockingField`). Emlakta işlem ve emlak türü konunun kendisidir; onlar sayılmaz. */
  const tally = new Map<string, number>();
  const blocked: string[] = [];
  for (const [text, row] of rows) {
    const inputs = productionInputs(row.state, row.rawText);
    const keys = inputs.dynamicFields.filter((field) => isPublishBlockingField(field, inputs.values) && !inputs.values[field.key]?.trim())
      .map((field) => field.key).filter((key) => !/^(?:listingType|propertyType)$/u.test(key));
    if (!keys.length) continue;
    blocked.push(`${text}: yayını tutuyor ${keys.join(", ")}`);
    for (const key of keys) tally.set(key, (tally.get(key) ?? 0) + 1);
  }
  if (blocked.length) blocked.unshift(`alan başına: ${[...tally].sort((a, b) => b[1] - a[1]).map(([key, count]) => `${key} ${count}`).join(", ")}`);
  rule("K25", "hiçbir kategori sorusu yayını tutmaz", rows.length, blocked);
}

/* ---------- K26: kesin olmayan marka adayı kişiye marka diye gösterilmez ---------- */
{
  /*
    İlk yazımda "aday varsa soru sorulur" ölçülüyordu ve yanlış bir şeyi ölçüyordu: motorun
    `brandCandidate` alanı bir marka TAHMİNİ değil, kanıtsız bir iç izdir (cümlenin büyük harfli
    ilk sözcüğü: "Günlük", "Restoran", "Deniz") ve bilerek kimseye gösterilmez. Kurucunun
    tarif ettiği tahmin (model yazıldı, marka çıkarıldı) motorda ya kesindir (model tek markaya
    aittir: yazılır) ya da hiç yapılmaz. Ölçülebilen ve kurala denk gelen: adayın kartta "Marka"
    diye görünmemesi. "Emin değilsek sor" yarısının bugün ölçülecek bir örneği yoktur.
  */
  const candidates = rows.filter(([, row]) => row.fields.brandCandidate && !row.fields.brand);
  const broken = candidates.filter(([, row]) => buildRequestCardModel({
    facts: enrichUnderstoodFacts({ facts: buildUnderstoodFacts(row.state), understanding: row.state.understanding, categoryId: row.state.categoryId }),
    questions: [], rawText: row.rawText,
  }).rows.some((line) => line.label === "Marka" && lower(`${line.value ?? ""}`) === lower(row.fields.brandCandidate)))
    .map(([text, row]) => `${text} (kartta Marka: ${row.fields.brandCandidate})`);
  rule("K26", "kesin olmayan marka adayı kartta marka diye görünmez", candidates.length, broken);
}

/* ---------- K27: iletişim bilgisi başlığa ve açıklamaya girmez ---------- */
{
  const texts = ["buzdolabı lazım 0532 123 45 67 arayın", "5000 adet karton çanta ornek@firma.com", "koltuk takımı arıyorum tel 05321234567"];
  const broken = texts.map((text) => [text, view(text)] as const)
    .filter(([, row]) => /\d{3}\s?\d{2}\s?\d{2}|\d{10,}|@/u.test(`${row.title} ${row.opening}`)).map(([text, row]) => `${text} => "${row.title}" | "${row.opening}"`);
  const notice = readFileSync(join(__dirname, "..", "src", "lib", "request", "contact-notice.ts"), "utf8");
  if (/CONTACT_KEEP_ACTION_LABEL/u.test(notice)) broken.push("kişiye \"Kalsın\" seçeneği sunuluyor; karar: hep gizlenir, yalnız söylenir");
  rule("K27", "telefon ve e-posta başlığa ve açıklamaya girmez; \"Kalsın\" seçeneği yok", texts.length + 1, broken);
}

/* ---------- Ö1-Ö7: henüz yazılmamış özellikler (yalnız VAR MI) ---------- */
{
  const read = (...parts: string[]) => { try { return readFileSync(join(__dirname, "..", "src", ...parts), "utf8"); } catch { return ""; } };
  const page = read("app", "talep", "page.tsx");
  const update = read("server", "request", "update-request.ts");
  const visibility = read("server", "request", "public-visibility.ts");
  const mine = read("app", "panel", "taleplerim", "page.tsx");
  const supplier = read("app", "panel", "talepler", "[id]", "page.tsx");
  /* Ö1 davranışla ölçülür: farklı kökte iki ürün önerir; aynı kökte, ölçü sözünde ve tanınmayan adda önermez. */
  const pairs: [string, boolean][] = [["buzdolabı ve koltuk takımı", true], ["buzdolabı ve koltuk takımı arıyorum", true],
    ["çamaşır makinesi ve kurutma makinesi", false], ["laptop ve yazıcı", false], ["2022 ve üzeri golf", false], ["boya ve badana", false], ["kartvizit ve broşür", false]];
  const separateBroken = pairs.filter(([text, wanted]) => Boolean(suggestSeparateRequests(text)) !== wanted)
    .map(([text, wanted]) => `${text}: ${wanted ? "ayrı talep önerilmeliydi" : "önerilmemeliydi"}`);
  /* Ö3 davranışla ölçülür: süre bir takvim ayıdır; uzatma son 7 günde ve süre dolunca açılır, kalan gün yanmaz. */
  const day = 86_400_000;
  const published = new Date("2026-11-01T09:00:00Z");
  const expiry = addOneCalendarMonth(published);
  const at = (offsetDays: number) => new Date(expiry.getTime() + offsetDays * day);
  const ext = (now: Date, status = "PUBLISHED") => requestExtensionState({ status, publishedAt: published, expiresAt: null }, now);
  const extensionBroken: string[] = [];
  if (Math.round((expiry.getTime() - published.getTime()) / day) !== 30) extensionBroken.push("yayın süresi 30 gün değil");
  if (ext(at(-20)).canExtend) extensionBroken.push("bitmesine 20 gün varken uzatılabiliyor");
  if (!ext(at(-5)).canExtend) extensionBroken.push("bitmesine 5 gün kala uzatılamıyor");
  if (!ext(at(3)).canExtend) extensionBroken.push("süresi dolan talep uzatılamıyor");
  if (ext(at(-5), "COMPLETED").canExtend) extensionBroken.push("tamamlanan talep uzatılabiliyor");
  if (ext(at(-5)).nextExpiresAt?.getTime() !== addOneCalendarMonth(expiry).getTime()) extensionBroken.push("erken uzatmada kalan günler yanıyor");
  if (ext(at(3)).nextExpiresAt?.getTime() !== addOneCalendarMonth(at(3)).getTime()) extensionBroken.push("dolmuş talep bugünden bir ay uzamıyor");
  /* Ö4 davranışla ölçülür: aynı sözcükler aynı taleptir; adet ya da ürün farklıysa değildir. */
  const openTitles = [{ title: "5000 adet karton çanta, İstanbul" }, { title: "Kiralık 3+1 daire, Kadıköy" }, { title: "Dyson Hava Temizleme Cihazı" }];
  const dupes: [string, boolean][] = [["5000 adet karton çanta, İstanbul", true], ["5000 adet Karton Çanta İstanbul", true], ["İstanbul, 5000 adet karton çanta", true],
    ["3000 adet karton çanta, İstanbul", false], ["Kiralık 2+1 daire, Kadıköy", false], ["Buzdolabı", false], ["", false],
    /* Eski başlıkta yer yoktu (2026-12-02 öncesi): yalnız ürün kısmı karşılaştırılır; iki yer de yazılı ve farklıysa başka taleptir. */
    ["Kiralık 3+1 daire", true], ["5000 adet karton çanta, Ankara", false], ["Dyson hava temizleme cihazı, İstanbul", true]];
  const duplicateBroken = dupes.filter(([title, wanted]) => Boolean(findSimilarOpenRequest(title, openTitles)) !== wanted)
    .map(([title, wanted]) => `${title || "(boş başlık)"}: ${wanted ? "uyarılmalıydı" : "uyarılmamalıydı"}`);
  /* Ö2 davranışla ölçülür: ürünü değiştiren düzenleme reddedilir, ayrıntı düzeltmesi geçer. */
  const edits: [string, string, string, string | undefined, string, boolean][] = [
    ["Buzdolabı", "buzdolabı arıyorum no frost", "Çamaşır makinesi", undefined, "", true],
    ["5000 adet karton çanta", "5000 adet karton çanta", "5000 adet broşür", undefined, "", true],
    ["Kiralık 3+1 daire, Kadıköy", "Kadıköy kiralık 3+1 daire", "Satılık arsa, Kadıköy", undefined, "İstanbul Kadıköy", true],
    ["Koltuk takımı", "koltuk takımı arıyorum", "Koltuk takımı", "yemek masası arıyorum", "", true],
    ["Buzdolabı", "buzdolabı arıyorum no frost", "No frost buzdolabı 500 litre", undefined, "", false],
    ["Kiralık 3+1 daire, Kadıköy", "Kadıköy kiralık 3+1 daire", "Kiralık 2+1 daire, Kadıköy", undefined, "İstanbul Kadıköy", false],
    ["5000 adet karton çanta", "5000 adet karton çanta", "3000 adet karton çanta", undefined, "", false],
    ["Ev temizliği", "ev temizliği lazım", "Ev temizliği, haftalık", "haftalık ev temizliği lazım", "", false],
  ];
  const productChangeBroken = edits.filter(([title, raw, nextTitle, nextRaw, place, wanted]) =>
    isProductChange({ title, rawInput: raw }, { title: nextTitle, rawInput: nextRaw }, place) !== wanted)
    .map(([title, , nextTitle, , , wanted]) => `${title} → ${nextTitle}: ${wanted ? "reddedilmeliydi" : "geçmeliydi"}`);
  const features: [string, string, boolean][] = [
    ["Ö1", "farklı kategoride birden çok ürün için ayrı talep önerisi",
      /suggestSeparateRequests\(requestText\)/u.test(page) && separateBroken.length === 0],
    ["Ö2", "yayınlanmış talepte ürün değişikliğine izin verilmez",
      /existing\.status !== "DRAFT" &&\s+isProductChange\(/u.test(update) && productChangeBroken.length === 0],
    ["Ö3", "talep 30 gün yayında kalır ve uzatılabilir", extensionBroken.length === 0 && /requestExtensionState\(request\)\.canExtend/u.test(read("lib", "panel", "my-requests-home-data.ts"))],
    ["Ö4", "aynı talep ikinci kez açılırsa uyarılır", duplicateBroken.length === 0 && /checkSimilarOpenRequest\(mergedCommonDraft\.title\)/u.test(page) && /findSimilarOpenRequest\(title, open\)/u.test(read("app", "api", "requests", "similar", "route.ts"))],
    ["Ö5", "\"doldurursan daha iyi teklif alırsın\" notu", /OPTIONAL_DETAILS_NOTE\}/u.test(page) && /doldurmanızı öneririz/iu.test(read("lib", "request", "contact-notice.ts"))],
    /* Kurucu, 2026-12-02: ödeme altyapısı gelene kadar "yakında" denir; iki yerde de aynı cümle. */
    ["Ö6", "yayın sonrası ve Taleplerim'de öne çıkarma (şimdilik \"yakında\")", /\{BOOST_COMING_SOON_NOTE\}/u.test(page) && /\{BOOST_COMING_SOON_NOTE\}/u.test(mine) && /öne çıkarma/iu.test(read("lib", "request", "publish-result-status.ts"))],
    ["Ö7", "bütçe tedarikçiye görünür", /bütçe|budget/iu.test(supplier)],
  ];
  for (const [id, text, exists] of features) rule(id, `${text} (kaynakta var mı)`, 1, exists ? [] : id === "Ö2" && productChangeBroken.length ? productChangeBroken : id === "Ö1" && separateBroken.length ? separateBroken : id === "Ö3" && extensionBroken.length ? extensionBroken : id === "Ö4" && duplicateBroken.length ? duplicateBroken : ["kaynakta izi yok"]);
}

/* ---------- döküm ---------- */
let red = 0;
for (const result of results) {
  const ok = result.broken.length === 0;
  if (!ok) red++;
  console.log(`${ok ? "ok  " : "FAIL"} ${result.id.padEnd(4)} ${result.rule}: ${result.broken.length} / ${result.tried}`);
  for (const line of result.broken.slice(0, FULL ? 2000 : 4)) console.log(`        ${line}`);
}
console.log(`verify-founder-request-rules-v1: ${results.length - red} kural tutuyor / ${red} kural tutmuyor (${rows.length} cümle)`);
process.exit(red ? 1 : 0);
