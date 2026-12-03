/**
 * MARKA SEÇENEKLERİ SÖZLEŞMESİ (kurucu, 2026-12-03).
 *
 * Kurucu: "Markalara bir bak, abuk subuk yerlerde çıkmasın; çıkması gereken
 * yerde çıkmıyorsa o da sıkıntı. Biberon ve mama markalarını ayır." Sonra:
 * "Yapay zekâ söylediği her markayı göstersin."
 *
 * Ölçüm (159 ürün, 2026-12-03): 49 üründe kategorinin bütün marka torbası
 * çıkıyordu (oyuncak ayıya Aptamil, kilime Arçelik, rulmana Caterpillar,
 * playstation'a A4-Tech); biberona Mamamil ve Hipp, mama sandalyesine
 * Philips Avent, alçıpan tavana Karaca ("tava"), hasta karyolasına ev
 * mobilyası, süt sağım makinesine traktör, güvenlik kamerasına Fujifilm ve
 * DJI çıkıyordu; sağlık ürünlerinin hiçbirinde marka yoktu.
 *
 * Model çağrılmaz. Run: npx tsx scripts/verify-brand-options-v1.ts
 */
import assert from "node:assert/strict";

import { brandsForProductName } from "../src/lib/knowledge/product-brands";
import { matchesHeadNoun } from "../src/lib/knowledge/head-noun";
import { popularBrandOptions } from "../src/lib/request-composer/v2/option-providers";
import { listProfilesForCategory } from "../src/lib/request-composer/v2/question-profiles";
import { cleanBrandList, cleanProductGuide, clearProductGuides, setProductGuide } from "../src/lib/request-composer/v2/product-guide";
import { readProductGuideResponse } from "../src/server/ai/product-guide-core";
import { understandRequest } from "../src/lib/request-understanding/understand-request";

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

const brands = (categoryId: string, productType: string) =>
  popularBrandOptions({ categoryId, fieldKey: "brand", productType })
    .filter((o) => !o.soft && !(o as { opensCustom?: boolean }).opensCustom)
    .map((o) => o.value);

console.log("\n=== BRAND OPTIONS V1 ===\n");
clearProductGuides();

/* 1. Kategori torbası yok. */
const noBag: Array<[string, string]> = [["baby", "oyuncak ayı"], ["home-kitchen", "kilim"], ["machinery", "Rulman"], ["technology", "playstation"],
  ["appliances", "Ütü Masası"], ["furniture", "Dosya Dolabı"], ["baby", "çocuk bakıcısı"]];
const bagged = noBag.filter(([c, p]) => brands(c, p).length > 0).map(([, p]) => `${p}: ${brands(...([...noBag.find(([, q]) => q === p)!] as [string, string])).slice(0, 3).join(",")}`);
check("a product without its own list gets no category bag; the person writes the brand", bagged.length === 0, bagged.join(" | "));
check("vehicles keep the car brand list", brands("automotive", "triger seti").includes("Renault") || brands("automotive", "triger seti").length > 20, String(brands("automotive", "triger seti").length));

/* 2. Aile listeleri. */
const biberon = brands("baby", "Biberon");
const mama = brands("baby", "bebek maması");
const chair = brands("baby", "Mama sandalyesi");
check("bottle and formula brands are separate", !biberon.some((b) => ["Mamamil", "Hipp", "Aptamil"].includes(b)) && biberon.includes("Philips Avent") &&
  !mama.some((b) => ["Philips Avent", "Lansinoh"].includes(b)) && mama.includes("Mamamil"), `${biberon} | ${mama}`);
check("a high chair gets nursery brands, not feeding brands", chair.includes("Chicco") && !chair.some((b) => ["Philips Avent", "Mamamil", "Hipp"].includes(b)), chair.join(","));
check("a baby bath is not a diaper", !brands("baby", "Bebek Küveti").some((b) => ["Prima", "Molfix", "Sleepy"].includes(b)), brands("baby", "Bebek Küveti").join(","));
check(
  "glasses and knives do not get cookware brands",
  !brands("home-kitchen", "çay bardağı").some((b) => ["Fissler", "Tefal", "KitchenAid"].includes(b)) &&
    !brands("home-kitchen", "Bıçak seti").some((b) => ["Bialetti", "Stanley", "Tefal"].includes(b)) && brands("home-kitchen", "Tencere seti").includes("Tefal"),
);
const plates = brands("home-kitchen", "porselen yemek takımı");
const glasses = brands("home-kitchen", "çay bardağı");
check("tableware and glass get their own makers", plates.includes("Kütahya Porselen") && plates.includes("Karaca") && glasses.includes("Paşabahçe"), `${plates} | ${glasses}`);
const city = understandRequest({ rawInput: "kütahya'da kiralık 2+1 daire arıyorum" });
check("a city name is not read as the porcelain brand", city.identity.brand?.value !== "Kütahya Porselen" && city.category.value === "real-estate", `${city.identity.brand?.value} ${city.category.value}`);
check("a medical bed gets no home furniture brands", brands("furniture", "hasta karyolası").length === 0, brands("furniture", "hasta karyolası").join(","));
check("a milking machine gets no tractor brands", !brands("machinery", "Süt Sağım Makinesi").some((b) => ["New Holland", "John Deere"].includes(b)) && brands("machinery", "Traktör").includes("New Holland"));
const camera = brandsForProductName("güvenlik kamerası", "technology") ?? [];
check("a security camera does not get photo camera brands", !camera.some((b) => ["Fujifilm", "DJI", "Zhiyun", "Canon"].includes(b)), camera.join(","));

const healthAsksBrand = ["Tansiyon aleti", "Nebulizatör", "Hasta yatağı"].every((product) =>
  listProfilesForCategory({ categoryId: "health", productType: product }).some((profile) => profile.fieldKey === "brand"));
check("health products ask for the brand", healthAsksBrand);

/* 3. "tava" "tavan" değildir. */
check("a ceiling is not a pan, a pan's own forms still match", !matchesHeadNoun("alçıpan asma tavan", ["tava"]) && matchesHeadNoun("döküm tavası", ["tava"]) &&
  matchesHeadNoun("koltuğun", ["koltuk"]) && matchesHeadNoun("masaların", ["masa"]) && matchesHeadNoun("masanın", ["masa"]) && !matchesHeadNoun("masaj", ["masa"]));

/* 4. Yapay zekânın markaları. */
check(
  "the guide's brand list drops shops, placeholders and repeats, keeps at most eight",
  cleanBrandList(["Omron", "omron", "Trendyol", "Diğer", "Beurer", "123", "Braun.", "Microlife", "Rossmax", "A", "B&D", "Sanitas", "Medisana", "Paşabahçe"]).join(",") ===
    "Omron,Beurer,Braun,Microlife,Rossmax,B&D,Sanitas,Medisana",
  cleanBrandList(["Omron", "omron", "Trendyol", "Diğer", "Beurer", "123", "Braun.", "Microlife", "Rossmax", "A", "B&D", "Sanitas", "Medisana", "Paşabahçe"]).join(","),
);
check(
  "brands from the model are spelled like the catalog when the catalog knows them",
  readProductGuideResponse({ diger_isler: [], ozellikler: [], markalar: ["philips avent", "Medela", "chicco"] })?.brands.join(",") === "Philips Avent,Medela,Chicco",
);
setProductGuide("health", "Tansiyon aleti", cleanProductGuide({ intents: [], features: [], brands: ["Omron", "Braun", "Beurer"] }));
setProductGuide("home-kitchen", "Tencere seti", cleanProductGuide({ intents: [], features: [], brands: ["Emsan", "Schafer"] }));
setProductGuide("appliances", "Buzdolabı", cleanProductGuide({ intents: [], features: [], brands: ["Arçelik", "Beko"] }));
check("a product the catalog never covered now gets the guide's brands", brands("health", "Tansiyon aleti").join(",") === "Omron,Braun,Beurer", brands("health", "Tansiyon aleti").join(","));
check("the guide's list comes before the family list", brands("home-kitchen", "Tencere seti").join(",") === "Emsan,Schafer", brands("home-kitchen", "Tencere seti").join(","));
const fridge = brands("appliances", "Buzdolabı");
check("the guide adds the brands market data misses and keeps the market's own", fridge[0] === "Arçelik" && fridge.includes("Beko") && fridge.includes("Bosch") && fridge.length <= 12, fridge.join(","));
check("the product's own name is not a brand", cleanBrandList(["Süt sağım makinesi", "Kurtsan", "Aydın"], undefined, "Süt Sağım Makinesi").join(",") === "Kurtsan,Aydın");
clearProductGuides();

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
