/**
 * TALEP YANLIŞ KİŞİYE EMİN GİTMEZ, YANLIŞ ETİKET TAŞIMAZ (kurucu, 2026-12-01).
 *
 * Canlı kartta iki şey görüldü: "tv sehpası" Teknoloji'ye EMİN düşüyor ve
 * kartta ürün "Televizyon" yazıyordu (talep mobilyacıya değil teknoloji
 * satıcısına gider); "karton çanta" kartında "Talep türü: Yedek parça"
 * yazıyordu. Bu doğrulayıcı ikisinin sınıfını ölçer: EMİN ve yanlış kök
 * (güven sözleşmesi 2: ücretli tedarikçi uygun talebi sessizce kaçırmaz) ve
 * neyin parçası olduğu bilinmeyen şeye "yedek parça" denmesi.
 *
 * Ölçüm kaynağı 473 taze cümledir (`fresh-holdout-2026-11-27`); beklenen
 * kökler orada yazılıdır. Karar, sayfanın sorduğu aynı fonksiyondan okunur
 * (`resolveSchemaCategory`). Cümleler ekranın yazdığı biçimde okunur.
 *
 * Tavanlar onaylanmış hedef değildir; ölçümdür ve yalnız kötüleşmeyi yakalar.
 * EMİN yanlış 8'den 5'e (2026-12-01), sonra 1'e (2026-12-02, "dört adda hep
 * sor"), parçasız "yedek parça" 10'dan 3'e indi; kalanlar KB-29'da adlarıyla
 * kayıtlıdır. P6 ve P7 2026-12-02 kararlarını ölçer.
 */

import { syncFromText } from "../src/lib/request-composer/sync";
import { syncFromBrowse } from "../src/lib/request-composer";
import { buildUnderstoodFacts } from "../src/lib/request-composer/ui-helpers";
import { buildRequestCardModel } from "../src/lib/request-composer/v2/request-card-model";
import { enrichUnderstoodFacts } from "../src/lib/request-composer/v2/understood-facts";
import { formatBudgetNumbersInText } from "../src/lib/request-composer/v2/answer-apply-plan";
import { resolveSchemaCategory } from "../src/lib/request-understanding/activation-bridge";
import { FRESH_HOLDOUT_2026_11_27 } from "./fixtures/fresh-holdout-2026-11-27";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: unknown, detail = "") {
  if (ok) passed++;
  else failures.push(detail ? `${name}: ${detail}` : name);
}

/** Sayfanın gördüğü karar: kök, emin mi, alanlar. `chosen` kişinin seçtiği köktür. */
function read(typed: string, chosen?: string) {
  const text = formatBudgetNumbersInText(typed);
  const state = chosen
    ? syncFromText(null, text, { force: true, structured: { categoryId: chosen } }).state
    : syncFromText(null, text).state;
  const schema = resolveSchemaCategory(state.understanding);
  const values: Record<string, string> = {};
  for (const [key, field] of Object.entries(state.fields ?? {})) {
    if (field?.kind === "VALUE" && field.value) values[key] = String(field.value);
  }
  const evidence = (state.understanding.category?.evidence ?? []).join(" ");
  return { root: chosen ?? schema.categoryId ?? null, sure: schema.confident, values, evidence,
    alternatives: (state.understanding.category?.alternatives ?? []).map((a) => String(a.value)) };
}

/* ---------- P1: tamlamanın baş ismi başka kökü gösteriyorsa emin olunmaz ---------- */
{
  const stand = read("tv sehpası");
  check("P1a a TV stand is not sent to technology with certainty", !(stand.root === "technology" && stand.sure), `${stand.root} ${stand.sure}`);
  check("P1b the head noun's root is proposed and the old winner stays an option",
    stand.root === "furniture" && !stand.sure && stand.alternatives.includes("technology") && /compound-head-points-elsewhere/.test(stand.evidence),
    `${stand.root} ${stand.sure} ${stand.alternatives.join(",")} ${stand.evidence}`);
  const controls: [string, string][] = [
    /* "bulaşık makinesi tamiri": kurucu kararı 2026-12-06, beyaz eşya tamiri Hizmetler'e gider. */
    ["bebek arabası", "baby"], ["telefon kılıfı", "technology"], ["bulaşık makinesi tamiri", "services"], ["tv ünitesi", "furniture"],
    ["yatırımlık arsa çanakkale", "real-estate"], ["tadilat komple daire", "services"], ["laptop çantası", "technology"], ["tv askısı", "technology"],
  ];
  const moved = controls.map(([text, root]) => [text, root, read(text)] as const).filter(([, root, r]) => r.root !== root || !r.sure);
  check("P1c compounds whose head does not point elsewhere keep their certain root", moved.length === 0, moved.map(([t, root, r]) => `${t}: ${r.root} ${r.sure} (beklenen ${root})`).join(" | "));
}

/* ---------- P1d-e: niteleyen sözcük ürün değildir ---------- */
{
  const typed = read("tv sehpası").values;
  const chosen = read("tv sehpası", "furniture").values;
  check("P1d the card does not call a TV stand a television, before or after the person picks furniture",
    !typed.productType && !typed.solutionType && !typed.needType && !chosen.productType && !chosen.solutionType,
    `${JSON.stringify(typed)} | ${JSON.stringify(chosen)}`);
  const kept: [string, string, RegExp][] = [
    ["telefon kılıfı", "productType", /telefon/iu], ["telefon kılıfı", "part", /telefon kılıfı/iu], ["bebek arabası", "productType", /bebek arabası/iu],
    ["bulaşık makinesi tamiri", "productType", /bulaşık makinesi/iu], ["oyuncu koltuğu", "productType", /oyuncu koltuğu/iu],
    ["laptop çantası", "part", /laptop çantası/iu], ["kahve makinesi", "productType", /kahve makinesi/iu],
  ];
  const lostProduct = kept.map(([text, key, pattern]) => [text, key, read(text).values[key] ?? "", pattern] as const).filter(([, , value, pattern]) => !pattern.test(value));
  check("P1e a compound whose head is carried by a field keeps its product", lostProduct.length === 0, lostProduct.map(([t, key, value]) => `${t}: ${key}=${value}`).join(" | "));
  /* İlk yazımda kural her tamlamaya uygulanıyordu ve 734 cümlelik
     karşılaştırmada on ürünü siliyordu; niteleyenin ürünün kendisi olduğu
     tamlamalar burada sabitlenir. */
  const own: [string, RegExp][] = [
    ["Lazer kesim makinesi arıyorum", /lazer kesim/iu], ["yatay paketleme makinesi", /yatay paketleme/iu], ["biberon seti", /biberon/iu],
    ["Süpürge robotu arıyorum", /süpürge/iu], ["makyaj masası aynalı", /makyaj masası/iu], ["tekerlekli sandalye akülü", /tekerlekli sandalye/iu],
    ["Fayans döşeme ustası arıyorum", /fayans döşeme/iu], ["ekskavatör kiralık operatörlü", /ekskavatör/iu], ["masa örtüsü", /masa/iu],
  ];
  const lostOwn = own.map(([text, pattern]) => [text, read(text).values.productType ?? "", pattern] as const).filter(([, value, pattern]) => !pattern.test(value));
  check("P1f a modifier that is the product itself stays the product", lostOwn.length === 0, lostOwn.map(([t, value]) => `${t}: ${value}`).join(" | "));
}

/* ---------- P2: neyin parçası olduğu bilinmeyen şey "yedek parça" değildir ---------- */
{
  /* 2026-12-02: "akü lazım 72 amper" listeden çıktı. Cümle kökü olmadığı için parça etiketi taşımıyordu,
     yani satır bir şey ölçmüyordu; ölçü artık ürünü örtmeyince yalın "akü lazım" ile aynı okunur
     (otomotiv, emin). Otomotivde parça etiketi "hangi araç?" sorusunu açar ve yalın cümlede bu
     yayındaki kodda da böyledir. */
  const orphans = ["karton çanta", "okul çantası", "sırt çantası", "harici disk 2 tb", "1000 parça puzzle"];
  const labelled = orphans.map((text) => [text, read(text).values] as const).filter(([, v]) => v.needType === "part" || v.part);
  check("P2a a thing with no named parent carries no spare part label", labelled.length === 0, labelled.map(([t, v]) => `${t}: ${v.needType}/${v.part}`).join(" | "));
  const bag = read("5000 adet karton çanta").values;
  const guessed = [read("1000 parça puzzle").values, read("halı 160x230 salon için gri").values, read("nakliye parça eşya").values];
  check("P2a2 its name moves to the product field, unless the name is a guess",
    bag.productType === "karton çanta" && read("okul çantası").values.productType === "okul çantası" &&
    guessed.every((v) => !/parça|^gri$/iu.test(v.productType ?? "")),
    `${bag.productType} | ${guessed.map((v) => v.productType).join(",")}`);
  const battery = read("akü lazım 72 amper", "automotive").values;
  check("P2b the label returns when the person chooses automotive", battery.needType === "part" && /akü/iu.test(battery.part ?? ""), JSON.stringify(battery));
  const pad = read("ön fren balatası");
  check("P2b2 in automotive a part with no named vehicle is still a part", pad.root === "automotive" && pad.values.needType === "part" && /balata/iu.test(pad.values.part ?? ""), `${pad.root} ${JSON.stringify(pad.values)}`);
  const named: [string, RegExp][] = [
    ["çamaşır makinesi pompa motoru bosch", /pompa motoru/iu], ["100 adet telefon kılıfı", /telefon kılıfı/iu], ["egea için ön fren balatası", /fren balatası/iu],
    ["Heidelberg SM 74 nemlendirme pompası", /nemlendirme pompası/iu],
  ];
  const lost = named.map(([text, pattern]) => [text, read(text).values, pattern] as const).filter(([, v, pattern]) => !pattern.test(v.part ?? ""));
  check("P2c a part whose parent is named stays a part", lost.length === 0, lost.map(([t, v]) => `${t}: ${v.part}`).join(" | "));
  /* Sonuncusunda kök de, ait olduğu şey de bilinmez; etiketi tutan tek şey kişinin kendi sözüdür. */
  const called = ["Torna tezgahı için yedek parça arıyorum", "Jeneratör için yedek parça arıyorum", "CNC tezgahı için yedek parça arıyorum",
    "yedek parça arıyorum", "kapak parçası"]
    .map((text) => [text, read(text)] as const).map(([text, r]) => [text, r.values, r.root] as const)
    .filter(([, v]) => v.needType !== "part" || !/parça/iu.test(v.part ?? ""));
  check("P2d what the person calls a spare part stays one", called.length === 0, called.map(([t, v]) => `${t}: ${v.needType}/${v.part}`).join(" | "));
  const picked = syncFromText(null, "karton çanta", { structured: { fieldValues: { needType: "part" } } }).state.fields as Record<string, { value?: unknown } | undefined>;
  check("P2e a spare part choice the person made is not undone", String(picked.needType?.value ?? "") === "part", String(picked.needType?.value ?? ""));
  const bearing = read("100 adet Rulman arıyorum").values;
  check("P2g a name that is already the product keeps its part field", bearing.part === "rulman" && bearing.productType === "Rulman", JSON.stringify(bearing));
  const backpack = read("sırt çantası 30 litre").values;
  check("P2h with no root a lexicon name becomes the product even when the reading is unsure", backpack.productType === "sırt çantası" && !backpack.needType, JSON.stringify(backpack));
  const softwareModule = read("Logo yazılımı için e-fatura modülü arıyorum").values;
  check("P2f in a known root an uncertain name is not erased", /e-fatura modülü/iu.test(`${softwareModule.part ?? ""} ${softwareModule.productType ?? ""}`), JSON.stringify(softwareModule));
}

/* ---------- P3: sayıdan sonra gelen "hp" beygir gücüdür ---------- */
{
  const pump = read("dalgıç pompa 2 hp");
  check("P3a horsepower does not send a pump to technology", !(pump.root === "technology" && pump.sure) && !pump.values.brandEvidence, `${pump.root} ${pump.sure} ${pump.values.brandEvidence}`);
  const laptop = read("hp laptop 16 gb");
  check("P3b the brand HP is still read where it is a brand", laptop.root === "technology" && laptop.sure && laptop.values.brand === "HP" && laptop.values.brandEvidence === "VERIFIED_CATALOG", JSON.stringify(laptop.values).slice(0, 160));
}

/* ---------- P4: araç üzerindeki hizmet otomotivde kalır ---------- */
{
  const stays: [string, string][] = [["oto ekspertiz yaptıracağım", "automotive"], ["araba yıkama yaptıracağım", "automotive"],
    ["bebek arabası tamiri", "services"], ["ekspertiz yaptırmak istiyorum", "services"], ["ev temizliği yaptırmak istiyorum", "services"]];
  const wrong = stays.map(([text, root]) => [text, root, read(text)] as const).filter(([, root, r]) => r.root !== root);
  check("P4 a service on a named vehicle stays in automotive, other services do not move", wrong.length === 0, wrong.map(([t, root, r]) => `${t}: ${r.root} (beklenen ${root})`).join(" | "));
  for (const text of ["oto döşeme deri koltuk kaplama", "araba koltuk kaplama", "oto koltuk deri kaplama"]) {
    const row = read(text);
    check("P4 upholstery " + text, row.root === "automotive" && row.values.needType === "service" &&
      /döşeme/iu.test(row.values.serviceType ?? "") && !/ppf|koruma filmi/iu.test(JSON.stringify(row.values)), JSON.stringify(row.values));
  }
  const seat = syncFromText(null, "oto döşeme deri koltuk kaplama").state;
  const seatValues = Object.values(seat.fields ?? {}).map((field) => String((field as { value?: unknown } | undefined)?.value ?? "")).join(" ");
  check("P4b seat upholstery is not turned into paint protection film", !/koruma filmi|ppf/iu.test(seatValues), seatValues);
}

/* ---------- P6: kurucunun "hep sor" dediği dört ad (2026-12-02) ---------- */
{
  /* Kart yalnız adın arandığı kökleri önerir; tek seçenekle "emin misiniz" diye sormaz. */
  const names: [string, string[]][] = [
    ["sanayi tipi düz dikiş makinesi", ["appliances", "machinery"]],
    ["banyo paspas seti", ["automotive", "furniture", "home-kitchen"]],
    ["elektrik motoru 7.5 kw", ["automotive", "machinery"]],
    ["kapı kilidi değişimi", ["automotive", "home-kitchen"]],
  ];
  const wrong = names.map(([text, roots]) => [text, roots, read(text)] as const)
    .filter(([, roots, r]) => r.sure || !/founder-always-ask-name/.test(r.evidence) ||
      [r.root ?? "", ...r.alternatives].sort().join(",") !== [...roots].sort().join(","));
  check("P6a the four names always ask and offer the roots the name is sought in", wrong.length === 0,
    wrong.map(([t, roots, r]) => `${t}: ${r.root} emin=${r.sure} adaylar=${r.alternatives.join(",")} (beklenen ${roots.join(",")})`).join(" | "));
  const table = read("Dikiş Makinesi Masaları arıyorum");
  check("P6b a different product that only carries the name is not asked about", table.root === "furniture" && table.sure, `${table.root} ${table.sure}`);
}

/* ---------- P7: ev köklerinde parça ve kurulum (2026-12-02) ---------- */
{
  const whole = ["göğüs pompası elektrikli", "mutfak bataryası spiralli", "tencere kapağı", "baza başlık yatak seti 160x200"]
    .map((text) => [text, read(text)] as const).filter(([, r]) => r.values.needType === "part");
  check("P7a in the home roots a thing with no named parent is not closed as a spare part", whole.length === 0, whole.map(([t]) => t).join(" | "));
  const hosted = ["Bebek arabası için tekerlek arıyorum", "düdüklü tencere contası", "Masa için özel bağlantı aparatı arıyorum"]
    .map((text) => [text, read(text)] as const).filter(([, r]) => r.values.needType !== "part");
  check("P7b a part whose parent is named stays a part there", hosted.length === 0, hosted.map(([t, r]) => `${t}: ${r.values.needType ?? "(boş)"}`).join(" | "));
  const called = ["koltuk için yedek parça", "göğüs pompası aksesuar", "tencere yedek parça"]
    .map((text) => [text, read(text)] as const).filter(([, r]) => r.values.needType !== "part");
  check("P7c what the person calls a spare part or an accessory stays one there", called.length === 0, called.map(([t, r]) => `${t}: ${r.values.needType ?? "(boş)"}`).join(" | "));
  const chosen = syncFromText(null, "göğüs pompası elektrikli", { structured: { fieldValues: { needType: "part" } } }).state.fields as Record<string, { value?: unknown } | undefined>;
  check("P7e a spare part choice the person made there is not undone", String(chosen.needType?.value ?? "") === "part", String(chosen.needType?.value ?? ""));
  /* Cümlede geçen "montaj" ya da "servis" sözcüğü, ürünü satın alan kişinin talep türü değildir. */
  const bound = ["klima montaj dahil 12000 btu", "servis garantili buzdolabı", "montaj dahil 3 kapaklı gardırop"]
    .map((text) => [text, read(text)] as const).filter(([, r]) => r.values.needType && r.values.needType !== "product");
  check("P7g a word in the sentence that matches an option label does not become the need type", bound.length === 0, bound.map(([t, r]) => `${t}: ${r.values.needType}`).join(" | "));
  const rent = read("kiralık klima");
  const rentTech = read("kiralık laptop");
  check("P7h a rental sentence closes as rental where the root has that option", rent.values.needType === "rental" && rentTech.values.needType === "hardware", `${rent.values.needType} / ${rentTech.values.needType}`);
  /* Göz atarak verilen cevap, kişi metne bir sözcük eklediğinde de durur (durum yeniden kurulur). */
  const browsedState = syncFromBrowse(syncFromText(null, "göğüs pompası elektrikli").state, { key: "needType", value: "part" }).state;
  const browsed = syncFromText(browsedState, "göğüs pompası elektrikli sessiz").state.fields as Record<string, { value?: unknown } | undefined>;
  check("P7f nor is the same choice made by browsing, even after the text is edited", String(browsed.needType?.value ?? "") === "part", String(browsed.needType?.value ?? ""));
  const fit = read("Klima montajı yaptırmak istiyorum");
  const repair = read("Buzdolabı tamiri arıyorum");
  /* Kurucu kararı 2026-12-06 ("Hizmet'e gitsin"): beyaz eşyanın montajı ve tamiri Hizmetler'e gider.
     Hizmet şemasında "kurulum" seçeneği yoktur; iki cümle de hizmet köküne ve "service" türüne kapanır,
     montaj bilgisi hizmet türünde ("montaj") kalır. Eski beklenti Beyaz Eşya şemasındaki kurulum seçeneğiydi. */
  check("P7d appliance installation and repair both close as a service in the services root",
    fit.root === "services" && repair.root === "services" && fit.values.needType === "service" && repair.values.needType === "service",
    `${fit.root}:${fit.values.needType} / ${repair.root}:${repair.values.needType}`);
}

/* ---------- P8: kart aynı etiketle bir adın parçasını ikinci kez yazmaz (2026-12-02) ---------- */
{
  /* Canlı kartta "Ürün: Göğüs pompası" altında "Ürün: göğüs" yazıyordu; 785 cümlenin 52'sinde, hepsi bebek kategorisinde. */
  const echoes = ["göğüs pompası elektrikli", "bebek arabası", "Oto koltuğu arıyorum 9-36 kg", "çocuk bisikleti"].flatMap((text) => {
    const state = syncFromText(null, text).state;
    const rows = buildRequestCardModel({
      facts: enrichUnderstoodFacts({ facts: buildUnderstoodFacts(state), understanding: state.understanding, categoryId: state.categoryId }),
      questions: [], rawText: text,
    }).rows.filter((row) => row.value);
    const low = (value: unknown) => String(value ?? "").trim().toLocaleLowerCase("tr-TR");
    return rows.filter((a) => rows.some((b) => a !== b && low(a.label) === low(b.label) && low(b.value).length > low(a.value).length && ` ${low(b.value)} `.includes(` ${low(a.value)} `)))
      .map((row) => `${text}: ${row.label} "${row.value}"`);
  });
  check("P8 the card does not repeat a word of the product under the same label", echoes.length === 0, echoes.join(" | "));
  const kept = (() => {
    const state = syncFromText(null, "Bosch çamaşır makinesi 9 kg").state;
    return buildRequestCardModel({
      facts: enrichUnderstoodFacts({ facts: buildUnderstoodFacts(state), understanding: state.understanding, categoryId: state.categoryId }),
      questions: [], rawText: "Bosch çamaşır makinesi 9 kg",
    }).rows.filter((row) => row.value).map((row) => row.label);
  })();
  check("P8b rows with different labels are all kept", kept.includes("Marka") && kept.some((label) => /ürün/iu.test(label)), kept.join(","));
  /* 2026-12-02 canlıda görüldü: lastik kartında "Miktar: 4 adet" ve lastik alanının "Adet: 4" satırı
     alt alta yazıyordu. Metinden okunan durum bu ikisini birlikte taşımadığı için kart doğrudan ölçülür:
     aynı sayı bir kez yazılır, farklı sayı iki satırda kalır. */
  const countLines = (tireCount: string) => buildRequestCardModel({
    facts: [
      { key: "productType", label: "Ürün", displayValue: "Lastik" },
      { key: "quantity", label: "Satın alma miktarı ve birimi", displayValue: "4 adet" },
      { key: "tireQuantity", label: "Adet", displayValue: tireCount },
    ],
    questions: [], rawText: "4 adet 205 55 R16 lastik",
  }).rows.filter((row) => /^\d/u.test(String(row.value ?? "").trim())).map((row) => `${row.label}: ${row.value}`);
  const same = countLines("4");
  const different = countLines("2");
  check("P8c the count is written once on the card", same.length === 1 && different.length === 2, `${same.join(", ")} / ${different.join(", ")}`);
}

/* ---------- P9: şehir ve bütçe eklemek kökü değiştirmez (2026-12-02) ---------- */
{
  /*
    Canlı sitede ölçüldü: "buzdolabı" emin Beyaz Eşya'ya gidiyor, "buzdolabı istanbul 30000 tl" ise
    "Hangi alanda arayalım?" diye soruyordu; "tv sehpası istanbul 3000 tl" emin Teknoloji'ye gidiyordu.
    784 cümlelik korpustan 400 cümleye " istanbul 30000 tl" eklenince yayındaki kodda 21 cümlenin
    kararı değişiyordu (9'unda kök), bugün 7'sinde; kalan yedisinin hepsi eminden soruya döner, hiçbiri
    yeni bir emin kök üretmez.
  */
  const pairs: [string, string][] = [
    ["buzdolabı", "buzdolabı istanbul 30000 tl"], ["koltuk takımı", "koltuk takımı kadıköy 40.000 tl"],
    ["buzdolabı", "buzdolabı istanbulda bütçem 30 bin"], ["tv sehpası", "tv sehpası istanbul 3000 tl"],
    ["dikiş makinesi", "dikiş makinesi istanbul 5000 tl"], ["çamaşır makinesi", "çamaşır makinesi ankara 20000 tl"],
  ];
  const moved = pairs.map(([bare, full]) => [bare, full, read(bare), read(full)] as const)
    .filter(([, , a, b]) => a.root !== b.root || a.sure !== b.sure)
    .map(([bare, full, a, b]) => `${bare} (${a.root} ${a.sure}) / ${full} (${b.root} ${b.sure})`);
  check("P9 adding a city and a budget does not change the root or its certainty", moved.length === 0, moved.join(" | "));
  /* Tek başına sayı ve kanıtsız ilçe adı düşmez: bunlar ürünün parçası olabilir. */
  const kept = [["rulman 6205 100 adet", ""], ["araç kiralık", "automotive"]] as const;
  const keptWrong = kept.map(([text, root]) => [text, root, read(text)] as const).filter(([, root, r]) => root && r.root !== root)
    .map(([text, root, r]) => `${text}: ${r.root} (beklenen ${root})`);
  check("P9b a bare number and a district name without evidence stay in the sentence", keptWrong.length === 0, keptWrong.join(" | "));
}

/* ---------- P10: çekişme iddianın dışından gelmelidir (2026-12-02) ---------- */
{
  /* Canlı sitede "torna tezgahı cnc" kategorisiz kalıyordu: skorlayıcı "tezgah"ı mobilya sayıyor, o sözcük
     ise iddianın ("torna tezgahı") kendi içindeydi. Kalan metin rakibi gösteriyorsa çekişme sürer. */
  const lathe = ["torna tezgahı cnc", "cnc torna tezgahı"].map((text) => [text, read(text)] as const)
    .filter(([, r]) => r.root !== "machinery" || !r.sure).map(([t, r]) => `${t}: ${r.root} ${r.sure}`);
  check("P10 a contest that comes only from the claim's own words does not hold the root", lathe.length === 0, lathe.join(" | "));
  const fan = read("Klima dış ünite fan motoru arıyorum");
  check("P10b a contest from words outside the claim still holds", !(fan.root === "automotive" && fan.sure), `${fan.root} ${fan.sure}`);
}

/* ---------- P11: konut talebi emlaktır, emin (kurucu, 2026-12-02) ---------- */
{
  /* Kurucu: "kiralık ev yazınca emin olalım, mantıken emlak zaten". Canlıda bu cümleler kategori soruyordu. */
  const homes = ["kiralık ev", "satılık ev", "kiralık ev istanbul", "eşyalı kiralık ev", "kiralık 3+1 ev", "satılık köy evi",
    "öğrenci evi", "yazlık arıyorum", "kiralık oda", "kiralık apart", "bahçeli müstakil ev", "denize sıfır yazlık",
    "Deniz manzaralı yazlık arıyorum Bodrum'da", "metroya yakın kiralık ev"];
  const unsure = homes.map((text) => [text, read(text)] as const).filter(([, r]) => r.root !== "real-estate" || !r.sure)
    .map(([text, r]) => `${text}: ${r.root || "yok"} ${r.sure}`);
  check("P11 a housing request is certain real estate", unsure.length === 0, unsure.join(" | "));
  /* Konut adını taşıyan ama konut olmayan: geriye konut adından başka sözcük kalır. */
  const lookalikes = ["kuş evi", "satılık kuş evi", "köpek evi", "ev tekstili", "ev arkadaşı", "yazlık lastik", "oyuncak ev",
    "evden eve nakliye", "ev temizliği", "oda spreyi", "kat kaloriferi", "ev aletleri"];
  const taken = lookalikes.map((text) => [text, read(text)] as const).filter(([, r]) => r.root === "real-estate" && r.sure)
    .map(([text]) => text);
  check("P11b a word of a house inside another thing is not certain real estate", taken.length === 0, taken.join(" | "));
}

/* ---------- P12: durum, ölçü ve adet kararı zayıflatmaz (aynı karar) ---------- */
{
  const pairs: [string, string][] = [
    ["buzdolabı", "satılık buzdolabı"], ["buzdolabı", "sıfır buzdolabı"], ["jeneratör", "kiralık jeneratör"],
    ["forklift", "ikinci el forklift"], ["termos", "termos 1 litre"], ["monitör", "monitör 27 inç 144 hz"],
    ["magnet", "magnet 1000 adet"], ["akü lazım", "akü lazım 72 amper"],
  ];
  const weaker = pairs.map(([bare, full]) => [bare, full, read(bare), read(full)] as const)
    .filter(([, , a, b]) => a.root !== b.root || a.sure !== b.sure)
    .map(([bare, full, a, b]) => `${bare} (${a.root} ${a.sure}) / ${full} (${b.root} ${b.sure})`);
  check("P12 a listing word, a measure or a count gives the same decision as the bare name", weaker.length === 0, weaker.join(" | "));
}

/* ---------- P5: 473 taze cümlede ölçüm ---------- */
{
  const sureWrong: string[] = [];
  const orphanPart: string[] = [];
  let right = 0;
  let asks = 0;
  let measured = 0;
  for (const [id, text, expected] of FRESH_HOLDOUT_2026_11_27) {
    const allowed = expected.split("|");
    if (allowed.includes("BLOCK")) continue;
    measured++;
    const row = read(text);
    const got = row.root ?? "NONE";
    if (row.values.needType === "part" && !row.root) orphanPart.push(`${id} ${text} (${row.values.part ?? ""})`);
    if (allowed.includes(got)) right++;
    else if (!row.sure) asks++;
    else sureWrong.push(`${id} ${text}: beklenen ${expected}, EMİN ${got}`);
  }
  /* Ölçüm 2026-12-02: 438 cümle ölçüldü; 277 doğru, 156 soruyor, 5 EMİN yanlış.
     Aynı gün kurucunun "dört adda hep sor" kararından sonra: 277 doğru, 160
     soruyor, 1 EMİN yanlış ("oto döşeme deri koltuk kaplama"). Dördü ("sanayi
     tipi düz dikiş makinesi", "banyo paspas seti", "elektrik motoru 7.5 kw",
     "kapı kilidi değişimi") artık soruyor. Tavan ölçülen değerdir, hedef değil. */
  check("P5a the measurement met the sentences (floor 420 measured, 260 right)", measured >= 420 && right >= 260, `${measured}/${right}/${asks}`);
  check("P5b certain and wrong must stay at zero", sureWrong.length === 0, `${sureWrong.length}\n    ${sureWrong.join("\n    ")}`);
  check("P5c a spare part label without a root stays at or under the measured 3 (was 10)", orphanPart.length <= 3, `${orphanPart.length}\n    ${orphanPart.join("\n    ")}`);
  console.log(`taze cümle: ${measured} ölçüldü, ${right} doğru, ${asks} soruyor, ${sureWrong.length} EMİN yanlış, ${orphanPart.length} köksüz yedek parça`);
  for (const line of [...sureWrong, ...orphanPart]) console.log(`  kalan: ${line}`);
}

if (failures.length) {
  console.error(`verify-request-routing-safety-v1: ${passed} passed / ${failures.length} failed`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  process.exit(1);
}
console.log(`verify-request-routing-safety-v1: ${passed} passed / 0 failed`);
