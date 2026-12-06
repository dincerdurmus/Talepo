/**
 * /TALEP: EMİN OLUNAN KATEGORİ SORULMAZ, "DONANIM" YAZILMAZ, SORU TELEFONDA
 * ÜSTTE (kurucu, 2026-12-06).
 *
 * Kurucu canlıda "İstanbul'da 55 inç Arçelik televizyon arıyorum" yazdı ve üç
 * kusur gördü:
 *   1. Kategori yine soruldu: "daha ne olabilir? Nasıl emin olamıyoruz."
 *   2. Kategori "Teknoloji › Donanım" yazdı: "donanım olarak bilinmez."
 *   3. Telefonda soru kartın altında kaldı ve sayfa sağdan kesildi.
 *
 * Ölçüm (2026-12-06, canlı, 390 genişlik): kart 228. pikselde başlıyor, soru
 * 1161. pikselde; iz satırı kolonu 419 piksele genişletiyor. Yerelde: örnek
 * cümlelerin hepsinde kural motoru emin, yani onay adımı her talepte
 * soruluyordu.
 *
 * Her kapı kaynağı ya da gerçek motoru ölçer; ardından kusur üretilir ve
 * kapının kırmızıya döndüğü gösterilir.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ensureAutomotiveCatalogRegistered } from "../src/lib/catalog";
import { ensureTaxonomyLoaded } from "../src/lib/taxonomy";
import { getCategoryById } from "../src/lib/request-category-engine";
import { createTextOnlyState, resolveBrowsePath } from "../src/lib/request-composer";
import { displaySubcategoryLabel } from "../src/lib/request-composer/display-subcategory";
import { shouldAskCategoryUnprompted } from "../src/lib/request-composer/v2/category-confirmation";
import { resolveSchemaCategory } from "../src/lib/request-understanding/activation-bridge";
import { understandRequest } from "../src/lib/request-understanding/understand-request";

ensureAutomotiveCatalogRegistered();
ensureTaxonomyLoaded();

const ROOT = join(__dirname, "..");
const strip = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (p: string) => strip(readFileSync(join(ROOT, p), "utf8"));

let kapi = 0;
let sorun = 0;
function ok(ad: string, kosul: boolean, detay?: unknown) {
  kapi++;
  if (kosul) console.log(`  ✓ ${ad}`);
  else {
    sorun++;
    console.log(`  ✗ ${ad}${detay === undefined ? "" : ` — ${JSON.stringify(detay).slice(0, 200)}`}`);
  }
}

const page = read("src/app/talep/page.tsx");
const trail = read("src/components/request/talep/StepTrail.tsx");

/* ------------------------------------------------------------------ */
console.log("A) Emin olunan kategori kendiliğinden sorulmaz");

ok("kural motoru eminse sorulmaz", shouldAskCategoryUnprompted({ ruleConfident: true }) === false);
ok("kural motoru emin değilse sorulabilir", shouldAskCategoryUnprompted({ ruleConfident: false }) === true);
ok("yapay zekâ kural motorunun kökünü aynen söylüyorsa sorulmaz", shouldAskCategoryUnprompted({ ruleConfident: false, aiAgrees: true }) === false);
ok("yapay zekâ çok emin ve imzalıysa sorulmaz", shouldAskCategoryUnprompted({ ruleConfident: false, aiDecides: true }) === false);

const SENTENCES = [
  "İstanbul'da 55 inç Arçelik televizyon arıyorum.",
  "Arçelik 55 ekran tv arıyorum",
  "Samsung buzdolabı arıyorum",
  "Macbook Air M2 arıyorum",
  "Kadıköy'de 2+1 kiralık daire",
];
for (const text of SENTENCES) {
  const schema = resolveSchemaCategory(understandRequest({ rawInput: text } as never) as never);
  ok(
    `"${text}" için onay adımı davetsiz açılmaz`,
    shouldAskCategoryUnprompted({ ruleConfident: Boolean(schema.confident) }) === false,
    schema,
  );
}

const confirmGate = (src: string) =>
  /const categoryConfirmation = useMemo\(\(\) => \{\s*if \(productIdentityPending\) return null;\s*if \(!shouldAskCategoryUnprompted\(\{ ruleConfident: schemaCategory\.confident, aiAgrees: categoryAgreedByAi, aiDecides: categoryDecidedByAi \}\)\) return null;/.test(
    src,
  );
ok("sayfa davetsiz onayı bu kurala bağlıyor", confirmGate(page));
ok(
  "\"Değiştir\" ile geri açılan adım kurala takılmıyor (davetli soru)",
  /const categoryReopenModel = useMemo\(\(\) => \{(?:(?!shouldAskCategoryUnprompted)[\s\S]){0,900}?buildCategoryConfirmation\(/.test(page),
);

/* ------------------------------------------------------------------ */
console.log("B) \"Donanım\" ara katmanı kullanıcıya yazılmaz");

const technology = getCategoryById("technology");
const techSubs = technology?.subcategories ?? [];
const labelFor = (text: string) => {
  const state = createTextOnlyState(text);
  return displaySubcategoryLabel({
    categoryId: state.categoryId,
    subcategorySlug: state.subcategorySlug,
    subcategories: getCategoryById(state.categoryId ?? "")?.subcategories ?? [],
    browsePath: resolveBrowsePath(state),
  });
};
ok("televizyon \"TV ve görüntü\" olarak yazılır", labelFor("Arçelik 55 ekran tv arıyorum") === "TV ve görüntü", labelFor("Arçelik 55 ekran tv arıyorum"));
ok("MacBook \"Bilgisayar\" olarak yazılır", labelFor("Macbook Air M2 arıyorum") === "Bilgisayar", labelFor("Macbook Air M2 arıyorum"));
ok(
  "grup bilinmiyorsa alt kategori hiç yazılmaz",
  displaySubcategoryLabel({ categoryId: "technology", subcategorySlug: "donanim", subcategories: techSubs, browsePath: [] }) === null,
);
ok(
  "başka köklerde şema adı aynen kalır",
  labelFor("Dyson süpürge") === "Küçük Ev Aletleri",
  labelFor("Dyson süpürge"),
);
const pageUsesHelper = (src: string) =>
  (src.match(/displaySubcategoryLabel\(\{/g) ?? []).length >= 4 &&
  !/subcategories\.find\(\s*\(label\) => subcategorySlug\(label\) === slug/.test(src);
ok("sayfadaki dört yüz de aynı yardımcıyı okuyor, ham slug araması kalmadı", pageUsesHelper(page));

/* ------------------------------------------------------------------ */
console.log("C) Telefonda soru kartın üstünde, sayfa ekrana sığar");

const mobileOrder = (src: string) =>
  /data-testid="talep-card-column"\s*className="min-w-0 max-lg:order-\[3\]/.test(src) &&
  /className="grid min-w-0 grid-cols-\[minmax\(0,1fr\)\] gap-4 max-lg:contents lg:col-start-1 lg:row-start-2"/.test(src) &&
  /data-testid="talep-secondary-zone"[\s\S]{0,120}?max-lg:order-\[4\]/.test(src);
ok("kart telefonda sorunun altına, ikincil alanın üstüne iner", mobileOrder(page));
const fits = (pageSrc: string, trailSrc: string) =>
  /grid items-start gap-\[22px\] max-lg:grid-cols-\[minmax\(0,1fr\)\]/.test(pageSrc) &&
  /className="relative order-first min-w-0 basis-full"/.test(trailSrc);
ok("ızgara ve iz satırı uzun cümleyle genişlemiyor", fits(page, trail));

/* ------------------------------------------------------------------ */
console.log("M) Mutasyonlar kapıyı kırmızıya çeviriyor");

ok(
  "kural bağlantısı silinirse A kırmızı",
  !confirmGate(page.replace(/\s*if \(!shouldAskCategoryUnprompted\([^\n]*\n/, "\n")),
);
ok(
  "ham slug araması geri gelirse B kırmızı",
  !pageUsesHelper(
    `${page}\nselectedCategory.subcategories.find(\n (label) => subcategorySlug(label) === slug)`,
  ),
);
ok("kart sırası geri alınırsa C kırmızı", !mobileOrder(page.replace("max-lg:order-[3]", "")));
ok("iz satırı min-w-0 kaybederse C kırmızı", !fits(page, trail.replace("order-first min-w-0 basis-full", "order-first basis-full")));

console.log(`\nkapi=${kapi} sorun=${sorun}`);
console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
process.exit(sorun === 0 ? 0 : 1);
