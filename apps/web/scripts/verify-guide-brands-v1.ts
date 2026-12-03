/**
 * YAZILAN MARKAYI TANIMA SÖZLEŞMESİ (kurucu, 2026-12-03).
 *
 * Kurucu: "İnsan oraya yazdığı zaman marka olarak bilelim, yazmadıkları
 * zaman da marka sorduğumuzda orada gözüksün." Ölçüm: yapay zekânın 159
 * üründe saydığı 477 markanın 358'i katalogda yoktu; "omron tansiyon aleti",
 * "vaillant kombi", "medela göğüs pompası", "hikvision güvenlik kamerası"
 * yazınca marka tanınmıyordu.
 *
 * Model ve veritabanı çağrılmaz. Run: npx tsx scripts/verify-guide-brands-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { cleanBrandList } from "../src/lib/request-composer/v2/product-guide";
import { guideBrandCount, isRecognizableGuideBrand, matchGuideBrand, setGuideBrands } from "../src/lib/request-understanding/guide-brands";
import { understandRequest } from "../src/lib/request-understanding/understand-request";
import { produceRequestView } from "./lib/request-view-v1";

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

const R = (name: string, ...roots: string[]) => ({ name, roots });
const LIST = [R("Omron", "health"), R("Hikvision", "technology"), R("Dr. Brown's", "baby"), R("Medela", "baby"), R("Vaillant", "appliances"), R("Nurus", "furniture"),
  R("Logo", "technology"), R("Mikro", "technology"), R("Jumbo", "home-kitchen"), R("Borcam", "home-kitchen"), R("Wee Baby", "baby"), R("Toyota", "machinery"),
  R("Emsan", "home-kitchen"), R("Baby Plus", "baby"), R("LG", "appliances"), R("Vitrin", "furniture"), R("Tommee Tippee", "baby")];
const brandOf = (text: string) => String(understandRequest({ rawInput: text }).identity.brand?.value ?? "");
const rootOf = (text: string) => understandRequest({ rawInput: text }).category.value;

console.log("\n=== GUIDE BRANDS V1 ===\n");

/* 1. Liste boşken motor değişmez. */
setGuideBrands([]);
const samples = ["omron tansiyon aleti", "vaillant kombi 24 kw", "medela göğüs pompası", "hikvision güvenlik kamerası", "nurus ofis koltuğu 10 adet", "emsan tencere seti"];
const before = samples.map((text) => `${brandOf(text)}|${rootOf(text)}`);
check("with an empty list no typed brand outside the catalog is recognised", before.every((row) => row.startsWith("|")), before.join(" ; "));

/* 2. Liste yüklenince yazılan marka tanınır; kök değişmez. */
setGuideBrands(LIST);
const after = samples.map((text) => `${brandOf(text)}|${rootOf(text)}`);
check(
  "a typed guide brand is recognised in its own root and the root does not change",
  after.join(";") === "Omron|health;Vaillant|appliances;Medela|baby;Hikvision|technology;Nurus|furniture;Emsan|home-kitchen" &&
    after.every((row, index) => row.split("|")[1] === before[index]!.split("|")[1]),
  after.join(" ; "),
);
const omron = produceRequestView("omron tansiyon aleti");
const omronBrand = (omron.state.fields as Record<string, { kind?: string; value?: unknown; provenance?: string }>).brand;
check(
  "the brand reaches the card as the person's own answer and the title carries it",
  omronBrand?.kind === "VALUE" && omronBrand.value === "Omron" && omronBrand.provenance === "EXPLICIT_TEXT" && /^Omron tansiyon aleti$/iu.test(omron.title),
  `${JSON.stringify(omronBrand)} ${omron.title}`,
);

/* 3. Yalnız sayıldığı kökte. */
check(
  "a brand is recognised only in the root where the guide names it",
  matchGuideBrand("omron tansiyon aleti", "health") === "Omron" && matchGuideBrand("omron tansiyon aleti", "technology") === null &&
    brandOf("toyota forklift 3 ton") === "Toyota" && rootOf("toyota forklift 3 ton") === "machinery" && rootOf("toyota corolla 2020") === "automotive",
);

/* 4. Günlük sözcükler ve ürün ağacı sözcükleri tanınmaz. */
check(
  "everyday words and product words are never read as a brand",
  !isRecognizableGuideBrand("Jumbo") && !isRecognizableGuideBrand("Mikro") && !isRecognizableGuideBrand("Logo") && !isRecognizableGuideBrand("Borcam") &&
    !isRecognizableGuideBrand("Baby Plus") && !isRecognizableGuideBrand("LG") && isRecognizableGuideBrand("Wee Baby") && isRecognizableGuideBrand("Omron") &&
    guideBrandCount() === LIST.length - 7 && brandOf("jumbo boy tencere") === "" && brandOf("borcam fırın kabı") === "" && rootOf("logo tasarımı yaptırmak istiyorum") === "services",
  `${guideBrandCount()} ${brandOf("jumbo boy tencere")}`,
);
check(
  "a name that is a word of the product tree is not read as a brand even when the curated list does not hold it",
  !isRecognizableGuideBrand("Vitrin") && matchGuideBrand("vitrin dolap", "furniture") === null && brandOf("cam vitrin 2 adet") === "",
  brandOf("cam vitrin 2 adet"),
);
check(
  "two different guide brands in one sentence are not reduced to one",
  matchGuideBrand("wee baby veya tommee tippee biberon", "baby") === null && matchGuideBrand("tommee tippee biberon", "baby") === "Tommee Tippee" &&
    matchGuideBrand("dr brown's biberon dr browns olsun", "baby") === "Dr. Brown's" && brandOf("wee baby veya tommee tippee biberon") === "",
  brandOf("wee baby veya tommee tippee biberon"),
);

/* 5. Bütün sözcük, kesme işareti, çok sözcüklü ad. */
check(
  "the name matches as a whole word, with an apostrophe suffix or an apostrophe of its own",
  matchGuideBrand("omronlu bir şey", "health") === null && matchGuideBrand("omron'un tansiyon aleti", "health") === "Omron" &&
    matchGuideBrand("dr brown's biberon", "baby") === "Dr. Brown's" && matchGuideBrand("dr browns biberon", "baby") === "Dr. Brown's",
);
const wee = produceRequestView("wee baby emzik");
const brown = produceRequestView("dr brown's biberon 250 ml");
check(
  "a multi word name is kept whole and written the way the brand writes it",
  brandOf("wee baby emzik") === "Wee Baby" && /^Wee Baby emzik$/iu.test(wee.title) && brandOf("dr brown's biberon 250 ml") === "Dr. Brown's" && brown.title.startsWith("Dr. Brown's"),
  `${brandOf("wee baby emzik")} | ${wee.title} | ${brown.title}`,
);
check("a brand the person declared with 'marka' takes the guide's spelling", brandOf("omron marka tansiyon aleti") === "Omron", brandOf("omron marka tansiyon aleti"));

/* 6. Katalog markası üstündür. */
setGuideBrands([...LIST, R("Arçelik Pro", "appliances"), R("Philips Avent", "baby")]);
check(
  "a catalog brand is never replaced by a longer guide brand that contains it",
  brandOf("arçelik pro buzdolabı") === "Arçelik" && brandOf("philips avent biberon") === "Philips",
  `${brandOf("arçelik pro buzdolabı")} | ${brandOf("philips avent biberon")}`,
);
setGuideBrands([]);
check("clearing the list returns the engine to its old reading", samples.map((text) => `${brandOf(text)}|${rootOf(text)}`).join(";") === before.join(";"));

/* 6b. Taramada görülen marka olmayan adlar ve iki anlamlı adlar. */
check(
  "names from the sweep that are not brands are dropped from the options and from recognition",
  cleanBrandList(["İTHALATÇI", "MOBİLİYA", "Masajkoltuklari.com", "Supplementler.com", "Vantilatör", "Kaymaz Halı Altı", "Omron"]).join("|") === "Omron" &&
    ["İthalatçı", "Mobiliya", "Vantilatör", "Kaymaz Halı Altı", "Çelik Halat", "Garden Life", "Open Data"].every((name) => !isRecognizableGuideBrand(name)) &&
    read("src/server/ai/guide-brands-store.ts").includes("cleanBrandList([row.name]).length === 1 ? guideBrandKey(row.name) : \"\""),
);
check(
  "brand names from the sweep that mean something else in a sentence are not read as a brand",
  ["Kare", "Mobil", "Ünlü", "Üniversal", "Mikron", "Zoom", "Seni", "Ona", "Kum", "Minder", "Kafa", "Kama", "SMA", "Uğur", "Çelik"].every((name) => !isRecognizableGuideBrand(name)) &&
    ["Siesta", "Linde", "Yale", "Monster", "Tilia", "Beta Trafo", "Kale Kilit", "Tommee Tippee", "Hikvision"].every((name) => isRecognizableGuideBrand(name)),
);

/* 7. Sunucu, uç ve sayfa. */
const store = read("src/server/ai/guide-brands-store.ts");
const route = read("src/app/api/guide-brands/route.ts");
const requests = read("src/app/api/requests/route.ts");
const page = read("src/app/talep/page.tsx");
const engine = read("src/lib/request-understanding/understand-request.ts");
check(
  "the list is read from the stored guides of the current rule version and loaded on the server before a request is parsed",
  store.includes(`FROM "ProductGuide" g, jsonb_array_elements_text(g."guide"->'brands') AS b`) && store.includes(`WHERE g."version" = \${PRODUCT_GUIDE_VERSION}`) &&
    requests.indexOf("await loadGuideBrands();") > 0 && requests.indexOf("await loadGuideBrands();") < requests.indexOf("parseAvailableRequestInput(body"),
);
check(
  "the page loads the list and the public endpoint returns only names and roots",
  page.includes('fetch("/api/guide-brands")') && page.includes("setGuideBrands(value.brands.map(([name, roots]) => ({ name, roots })))") &&
    route.includes("brands.map((brand) => [brand.name, brand.roots])"),
);
check(
  "the guide brand is looked up only after the root is decided and never feeds the category decision",
  engine.includes("matchGuideBrand(normalizedInput, category.value)") && !read("src/lib/ai/parser/category.ts").includes("guide-brands") &&
    engine.indexOf("matchGuideBrand(normalizedInput, category.value)") > engine.indexOf("let category = decisions.decideRequestCategory("),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
