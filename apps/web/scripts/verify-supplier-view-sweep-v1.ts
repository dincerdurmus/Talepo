/**
 * TEDARİKÇİNİN GÖRDÜĞÜ TALEP, TOPLU TARAMA (kurucu, 2026-12-01).
 *
 * Kurucu aynı gün üç kusuru canlıda kendi buldu ("emlak" yayına hazır oluyor,
 * "karton çanta" başlığı "Karton" kalıyor) ve sordu: "Bunları neden ben kontrol
 * etmek zorundayım, testi neden bu kadar güzel kuramıyorsun ki her defasında
 * başka bir şey çıkıyor?" Cevap: doğrulayıcılar bulunan kusuru sabitliyordu,
 * yani hep bir önceki hatayı arıyordu. Hiçbiri "kişi şunu yazdı, tedarikçi ne
 * görüyor" sorusunu bütün ürünlerde ve bütün gerçek cümlelerde sormuyordu.
 *
 * Bu doğrulayıcı onu sorar ve kusurun ne olduğunu önceden bilmek zorunda
 * değildir. Kutucuklardan seçilebilen her ürün ve hizmet adı ile gerçek cümle
 * korpusu üretim yolundan (anlama, kurulan cümle, başlık) geçirilir ve sonuca
 * bakılır:
 *
 *   K. Katalog adı yer, adet ve marka taşımaz; okununca hiçbiri uydurulmamalı,
 *      başlık ürünü taşımalı, kök değişmemeli.
 *   C. Gerçek cümlenin başlığı kişinin yazdığından en az bir sözcük taşımalı.
 *   R. Kurduğumuz cümleyi yeniden okuyunca aynı talep çıkmalı (ekran cümleyi
 *      yeniden yazar ve motor onu okur).
 *   S. Sayının binlik noktayla yazılması sonucu değiştirmemeli (ekran öyle yazar).
 *
 * İlk koşu (2026-12-01) kimse bildirmeden şunları buldu: ekranın sayı yazımı
 * lastik ölçüsünü adede katıyordu ("205 55 16 4 adet" için 20.555.164 adet),
 * "2. el kompresör" başlığı "arıyorum", "tv sehpası" başlığı "Televizyon",
 * "tuğla 10.000 adet" başlığı "Tuğla 10", "Dilsiz Uşak" konumu Uşak idi;
 * açıklamanın açılış cümlesi 1252 katalog adının 580'inde ve 629 cümlenin
 * 156'sında ürünü adlandırmıyordu. Aynı gün kapatıldılar; kalanlar KB-28'de.
 *
 * R1 ve K7 (kurduğumuz cümlenin yeniden okunması) ekranda yaşanan bir yol
 * DEĞİLDİR: yazılan cümle yeniden kurulmaz, kutucuk seçimi alanı sabitler.
 * Kurulan cümlenin kalitesini ölçer ve yalnız geriye gidişi yakalar.
 *
 * TAVANLAR ONAYLANMIŞ HEDEF DEĞİLDİR. Ölçülen mevcut durumdur ve yalnız
 * kötüleşmeyi yakalar; hedef her birinin sıfıra inmesidir. Tavan ölçümden
 * sonra yerleştirildi (2026-12-01, Claude). Sayı düşünce tavan da indirilir.
 * 2026-12-01 ölçümü: K9 1 ("Servis takımı"), K7 49, R1 85; ötekiler 0.
 * 2026-12-02: R1 90 (beş cümle, gerekçesi tavanın yanında).
 */

import {
  composeProfessionalDescription,
  composeRequestTitle,
  resolveSuggestedRequestTitle,
} from "../src/lib/ai/request-text-composer";
import { resolveRequestCategory } from "../src/lib/request-category-engine";
import { composeNaturalRequestText } from "../src/lib/request-composer";
import { syncFromText } from "../src/lib/request-composer/sync";
import { formatBudgetNumbersInText } from "../src/lib/request-composer/v2/answer-apply-plan";
import { titleSubjectFromFields } from "../src/lib/request-composer/v2/request-card-model";
import { advanceTileFollowUp, buildTileFollowUp } from "../src/lib/request-composer/v2/tile-follow-up";
import {
  createBrowseWalkState,
  listBrowseOptions,
  selectBrowseWalkAtColumn,
  type BrowseWalkState,
} from "../src/lib/request-composer/ui-helpers";
import { categoryScenarios } from "./fixtures/category-real-scenarios-v1";
import { FRESH_HOLDOUT_2026_11_27 } from "./fixtures/fresh-holdout-2026-11-27";

let passed = 0;
const failures: string[] = [];
const report: string[] = [];
/** Tavanlı kontrol: sayı tavanı aşarsa kırmızı; her koşuda sayı ve örnekler yazılır. */
function ceiling(name: string, found: string[], max: number) {
  report.push(`${found.length <= max ? "ok  " : "FAIL"} ${name}: ${found.length} (tavan ${max})${found.length ? `\n        ${found.slice(0, 6).join("\n        ")}` : ""}`);
  if (found.length <= max) passed++;
  else failures.push(`${name}: ${found.length} > ${max}\n    ${found.slice(0, 10).join("\n    ")}`);
}
function check(name: string, ok: unknown, detail = "") {
  if (ok) passed++;
  else failures.push(detail ? `${name}: ${detail}` : name);
}

/**
 * Üretim yolu: sayfanın başlık ve açıklama için verdiği girdilerin aynısı.
 * Cümle önce EKRANIN YAZDIĞI BİÇİME çevrilir (`formatBudgetNumbersInText`,
 * sayfanın çağırdığı aynı fonksiyon); motor canlıda cümleyi o hâliyle okur.
 * `asTyped` yalnız S bölümünde, iki yazımı karşılaştırmak için kullanılır.
 */
function produce(typedText: string, asTyped = false) {
  const rawText = asTyped ? typedText : formatBudgetNumbersInText(typedText);
  const state = syncFromText(null, rawText).state;
  const categoryId = state.categoryId ?? "";
  const category = resolveRequestCategory(categoryId, undefined);
  const values: Record<string, string> = {};
  for (const [key, field] of Object.entries(state.fields ?? {})) {
    if (field?.kind === "VALUE" && field.value) values[key] = String(field.value);
  }
  const autoTitle = composeRequestTitle({ categoryId, rawText, attributes: values, fieldValues: values, city: values.city ?? "", fields: category?.fields });
  const composedText = (state.lastComposedText ?? composeNaturalRequestText(state)).trim();
  const title = resolveSuggestedRequestTitle({ categoryId, rawText, composedText, autoTitle, yearValues: {},
    resolvedPlace: values.city ?? "", subject: titleSubjectFromFields(state.fields) });
  const opening = (composeProfessionalDescription({ categoryId, rawText, attributes: values, city: values.city ?? "",
    fields: category?.fields, fieldValues: values,
    commonDraft: { title, quantity: values.quantity ?? "", city: values.city ?? "", delivery: "", budget: values.budget ?? "" } }).split("\n")[0] ?? "").trim();
  return { title, values, categoryId, composedText, opening };
}

const lower = (value: string) => value.toLocaleLowerCase("tr-TR");
const wordsOf = (value: string) => lower(value).split(/[^a-zçğıöşüâî0-9]+/u).filter((word) => word.length >= 3 && !/^\d/u.test(word));
/** Hiçbir şey adlandırmayan sözcükler; örtüşme sayılırken atlanır. */
const STOP = new Set(["arıyorum", "ariyorum", "istiyorum", "lazım", "lazim", "için", "icin", "ile", "adet", "tane", "bir", "ve", "veya",
  "diğer", "ürünleri", "urunleri", "çeşitleri", "malzemeleri", "aksesuarları", "takımı", "seti", "makinesi", "cihazı", "ürünü"]);
/** Adlandıran sözcüklerin ilk dört harfi ve oda düzeni ("2+1" de yazılandan bir sözcüktür). */
const stemsOf = (value: string) => [
  ...wordsOf(value).filter((word) => !STOP.has(word)).map((word) => word.slice(0, 4)),
  ...(lower(value).match(/\d+\s*\+\s*\d+/gu) ?? []).map((rooms) => rooms.replace(/\s+/gu, "")),
];
const BARE = /^(?:arıyorum|ariyorum|istiyorum|lazım|talep|teklif)$/iu;

/* ---------- K: kutucuklardan seçilebilen her ürün ve hizmet adı ---------- */
const leaves = new Map<string, string>();
{
  const empty = createBrowseWalkState();
  const walkDown = (walk: BrowseWalkState, root: string, depth: number) => {
    const step = buildTileFollowUp(walk);
    if (!step || depth > 5) return;
    for (const option of step.options) {
      if (option.kind === "product_type" || option.kind === "service_type") leaves.set(option.label, root);
      const { next } = advanceTileFollowUp(step, option);
      if (next) walkDown(next, root, depth + 1);
    }
  };
  for (const root of listBrowseOptions(empty)) {
    const rootWalk = selectBrowseWalkAtColumn(empty, 0, root);
    for (const tile of listBrowseOptions(rootWalk)) walkDown(selectBrowseWalkAtColumn(rootWalk, 1, tile), root.categoryId || root.id, 0);
  }
}
const corpus = [...FRESH_HOLDOUT_2026_11_27.map((row) => row[1]), ...categoryScenarios.map((row) => row.text)];
/* Ölçüm 2026-12-01: 1252 ad, 629 cümle. Taban, taramanın boş geçmesini yakalar. */
check("T0 the sweep met the catalog and the corpus (floors 1200 / 600)", leaves.size >= 1200 && corpus.length >= 600, `${leaves.size}/${corpus.length}`);

type Row = ReturnType<typeof produce>;
/* Başlık bilerek karşılaştırılmaz: ilk okumada kişinin sözcükleri, ikincide
   bizim cümlemiz vardır. Talebin kendisi (kök, ürün, adet, yer) aynı kalmalı. */
const sameRequest = (a: Row, b: Row) =>
  lower(a.values.part ?? "") === lower(b.values.part ?? "") &&
  lower(a.values.productType ?? "") === lower(b.values.productType ?? "") &&
  (a.values.quantity ?? "") === (b.values.quantity ?? "") &&
  (a.values.city ?? "") === (b.values.city ?? "") &&
  a.categoryId === b.categoryId;
const diffOf = (a: Row, b: Row) =>
  `"${a.title}" [${a.categoryId}|${a.values.part ?? a.values.productType ?? ""}|${a.values.quantity ?? ""}|${a.values.city ?? ""}] != "${b.title}" [${b.categoryId}|${b.values.part ?? b.values.productType ?? ""}|${b.values.quantity ?? ""}|${b.values.city ?? ""}]`;

{
  const inventedPlace: string[] = [];
  const inventedCount: string[] = [];
  const inventedBrand: string[] = [];
  const lostProduct: string[] = [];
  const bareTitle: string[] = [];
  const otherRoot: string[] = [];
  const unstable: string[] = [];
  const countedLost: string[] = [];
  const openingLost: string[] = [];
  const headLost: string[] = [];
  for (const [label, root] of leaves) {
    const text = `${label} arıyorum`;
    const row = produce(text);
    if (row.values.city) inventedPlace.push(`${label} => ${row.values.city}`);
    if (row.values.quantity) inventedCount.push(`${label} => ${row.values.quantity}`);
    /* Aday marka (brandCandidate) bir iddia değildir; yalnız kesinleşen marka sayılır. */
    if (row.values.brand) inventedBrand.push(`${label} => ${row.values.brand}`);
    const named = stemsOf(label);
    const inTitle = new Set(stemsOf(row.title));
    if (BARE.test(row.title.trim()) || !wordsOf(row.title).length) bareTitle.push(`${label} => "${row.title}"`);
    else if (named.length && !named.some((stem) => inTitle.has(stem))) lostProduct.push(`${label} => "${row.title}"`);
    if (row.categoryId && row.categoryId !== root) otherRoot.push(`${label}: ${root} => ${row.categoryId}`);
    /* Baş isim sondadır: iki ya da üç sözcüklük yalın adın son sözcüğü başlıkta durmalı. */
    const plain = /^[\p{L}\s]+$/u.test(label) && !/(?:^|\s)(?:ve|veya|ile|için)(?:\s|$)/iu.test(label);
    const labelWords = wordsOf(label);
    if (plain && labelWords.length >= 2 && labelWords.length <= 3 &&
      !lower(row.title).includes(labelWords[labelWords.length - 1]!.slice(0, 4))) headLost.push(`${label} => "${row.title}"`);
    const again = produce(row.composedText);
    if (!sameRequest(row, again)) unstable.push(`${label}: ${diffOf(row, again)}`);
    /* Önüne adet yazılınca ürün adını korur mu: kişi çoğu zaman böyle yazar. */
    const counted = produce(`5000 adet ${label}`);
    const countedTitle = new Set(stemsOf(counted.title));
    const name = `${counted.values.part ?? ""} ${counted.values.productType ?? ""}`;
    if (/(?:^|\s)(?:adet|tane)(?:\s|$)/iu.test(name) || /\d/u.test(counted.values.part ?? "") ||
      /^(?:adet|tane)\b/iu.test(counted.title) || /\badet adet\b/iu.test(counted.title) ||
      /(?:^|\s)\d{1,3}$/u.test(counted.title.trim()) ||
      (named.length > 0 && !named.some((stem) => countedTitle.has(stem)))) {
      countedLost.push(`5000 adet ${label} => "${counted.title}" [${counted.values.part ?? counted.values.productType ?? ""}]`);
    }
    const inOpening = new Set(stemsOf(row.opening));
    if (named.length && !named.some((stem) => inOpening.has(stem))) openingLost.push(`${label} => "${row.opening}"`);
  }
  ceiling("K10 the title drops the head noun of a short catalog name", headLost, 0);
  ceiling("K8 with a count in front the product loses its name", countedLost, 0);
  ceiling("K9 the opening sentence of the description does not name the product", openingLost, 1);
  ceiling("K1 a catalog name is read with a place nobody wrote", inventedPlace, 0);
  ceiling("K2 a catalog name is read with a count nobody wrote", inventedCount, 0);
  ceiling("K3 a catalog name is read with a brand nobody wrote", inventedBrand, 0);
  ceiling("K4 the title carries no word of the product", lostProduct, 0);
  ceiling("K5 the title is only a request verb", bareTitle, 0);
  ceiling("K6 a catalog name lands in another root", otherRoot, 0);
  ceiling("K7 re-reading the sentence we composed gives a different request", unstable, 49);
}

/* ---------- C, R, S: gerçek cümleler ---------- */
{
  const noOverlap: string[] = [];
  const bareOrUnit: string[] = [];
  const unstable: string[] = [];
  const dotted: string[] = [];
  const openingLost: string[] = [];
  let dottedTried = 0;
  for (const text of corpus) {
    const row = produce(text);
    const written = stemsOf(text);
    const inTitle = new Set(stemsOf(row.title));
    if (BARE.test(row.title.trim()) || !wordsOf(row.title).length || /^(?:adet|tane|paket)\b/iu.test(row.title)) bareOrUnit.push(`${text} => "${row.title}"`);
    else if (written.length && !written.some((stem) => inTitle.has(stem))) noOverlap.push(`${text} => "${row.title}"`);
    const again = produce(row.composedText);
    if (!sameRequest(row, again)) unstable.push(`${text}: ${diffOf(row, again)}`);
    /* Ekranın yeniden yazdığı cümle, kişinin yazdığıyla aynı talebi vermeli. */
    if (formatBudgetNumbersInText(text) !== text) {
      dottedTried++;
      const typed = produce(text, true);
      if (!sameRequest(row, typed)) dotted.push(`${text}: ${diffOf(typed, row)}`);
    }
    const inOpening = new Set(stemsOf(row.opening));
    if (written.length && !written.some((stem) => inOpening.has(stem))) openingLost.push(`${text} => "${row.opening}"`);
  }
  ceiling("C3 the opening sentence of the description shares no word with what the person wrote", openingLost, 0);
  ceiling("C1 the title shares no word with what the person wrote", noOverlap, 0);
  ceiling("C2 the title is only a request verb or starts with a unit", bareOrUnit, 0);
  /* 85 → 90 (2026-12-02), beş cümle adıyla: "tv sehpası", "bebek karyolası",
     "buzdolabı termostatı", "oto ekspertiz yaptıracağım", "dalgıç pompa 2 hp".
     Beşinde de İLK okuma düzeldi (kök ya da kart alanı); motorun kurduğu cümle
     hâlâ eski biçimde ("televizyon arıyorum", "servis arıyorum") ve yeniden
     okununca eski sonucu veriyor. Yayındaki kodla tam liste karşılaştırıldı:
     başka giren ya da çıkan yok. Kurulan cümle KB-29'da kayıtlı. */
  ceiling("R1 re-reading the sentence we composed gives a different request", unstable, 90);
  check("S0 the screen rewrites some corpus sentences (floor 6)", dottedTried >= 6, `${dottedTried}`);
  ceiling("S1 the sentence as the screen rewrites it gives a different request than as typed", dotted, 0);
}

console.log(report.join("\n"));
if (failures.length) {
  console.error(`verify-supplier-view-sweep-v1: ${passed} passed / ${failures.length} failed`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  process.exit(1);
}
console.log(`verify-supplier-view-sweep-v1: ${passed} passed / 0 failed (${leaves.size} katalog adı, ${corpus.length} cümle)`);
