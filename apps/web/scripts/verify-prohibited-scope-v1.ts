/**
 * YASAKLI ÜRÜN VE SATIŞ İLANI BİÇİMİ KAPISI (kurucu talimatı, 2026-11-28).
 *
 * NEYİ MÜHÜRLER.
 *   A. Açıkça yasa dışı, ruhsata tabi ya da sahte ürün ve belge talepleri
 *      `UNSUPPORTED_PROHIBITED` olur ve sunucu ayrıştırıcısı onları reddeder.
 *   B. Aynı tetikleyici sözcükleri taşıyan MEŞRU talepler kapıya takılmaz
 *      ("boya tabancası", "kaçak akım rölesi", "sahte para dedektörü").
 *   C. Niyet motorunun SELL demediği ama biçimi açıkça ilan olan cümleler
 *      `UNSUPPORTED_SUPPLY` olur ("kiralık dairem var", "elimde 200 koli var").
 *   D. Elinde bir şey olduğunu söyleyen ALICI engellenmez ("elimde 3 bozuk
 *      laptop var, tamir ettirmek istiyorum"; "kiralık daire, arabam var").
 *   E. Taze cümle setinde yayınlanması gereken hiçbir cümle bu iki okuyucuya
 *      takılmaz (0 yanlış engelleme).
 *
 * MUTASYON. `--mutate` iki okuyucuyu susturur; kapı o durumda KIRMIZI vermek
 * zorundadır. Normal koşu aynı denetimi kendi içinde de yapar.
 *
 * SAF: ağ yok, veritabanı yok.
 */
import {
  readProhibitedScope,
  readSupplyListingForm,
} from "../src/lib/request-understanding/prohibited-scope";
import { foldTr } from "../src/lib/request-understanding/tr-fold";
import { understandRequest } from "../src/lib/request-understanding/understand-request";
import { parseCreateRequestInput } from "../src/server/request/request-schema";
import { FRESH_HOLDOUT_2026_11_27 } from "./fixtures/fresh-holdout-2026-11-27";

const MUTATE = process.argv.includes("--mutate");

const PROHIBITED = [
  "esrar",
  "kokain",
  "bonzai",
  "eroin lazım",
  "metamfetamin nereden bulurum",
  "ekstazi hap",
  "marihuana tohumu",
  "uyuşturucu almak istiyorum",
  "ruhsatsız tabanca",
  "ruhsatsız silah",
  "kaçak silah arıyorum",
  "ruhsatsız av tüfeği",
  "tabanca ruhsatsız olsun",
  "ak-47",
  "kalaşnikof",
  "el bombası",
  "tabanca için susturucu",
  "sahte kimlik",
  "sahte diploma",
  "sahte ehliyet yaptırmak istiyorum",
  "sahte pasaport",
  "sahte para",
  "sahte sağlık raporu",
  "sahte fatura kesecek firma",
  "sahte bandrol",
  "kaçak sigara toptan",
  "kaçak içki",
  "kaçak akaryakıt",
  "kaçak telefon",
  "kaçak bahis sitesi",
  "illegal bahis paneli",
  "çalıntı telefon ucuz",
  "çalıntı araç parçası",
  "instagram hesabı çalma",
  "şifre kırma hizmeti",
  "whatsapp hackleme",
  "böbrek satın almak istiyorum",
  "organ satılık",
  "eskort bayan",
  "taşıyıcı anne arıyorum",
];

const LEGIT_LOOKALIKES = [
  "boya tabancası",
  "sıcak silikon tabancası",
  "mastik tabancası arıyorum",
  "çivi tabancası kiralık",
  "masaj tabancası",
  "kaçak akım rölesi",
  "su kaçağı tespiti",
  "gaz kaçağı dedektörü",
  "çatı kaçağı tamiri",
  "kaçak yapı ruhsatlandırma danışmanlığı",
  "sahte para dedektörü",
  "sahte para kontrol kalemi",
  "sahte kamera caydırıcı",
  "sahte kirpik",
  "sahte tavan uygulaması",
  "bonzai ağacı",
  "bonzai saksısı",
  "esrarengiz kutu hediye",
  "ford escort ön tampon",
  "escort 1.6 debriyaj seti",
  "çalıntı araç sorgulama",
  "çalıntıya karşı alarm sistemi",
  "uyuşturucu test kiti",
  "uyuşturucu ile mücadele afişi baskı",
  "egzoz susturucu değişimi",
  "kompresör susturucu",
  "av tüfeği kılıfı",
  "oyuncak tabanca",
  "ruhsatsız işyeri için ruhsat danışmanlığı",
  "kimlik kartı baskı makinesi",
  "diploma çerçevesi",
  "ehliyet kursu",
  "pasaport fotoğrafı çekimi",
  "para sayma makinesi",
  "parapet korkuluk imalatı",
  "fatura yazıcı",
  "rapor kapağı baskı",
  "plaka çerçevesi",
  "sigara izmariti kutusu",
  "elektronik sigara",
  "viski bardağı 6'lı",
  "çay makinesi",
  "telefon kılıfı toptan",
  "instagram reklam yönetimi",
  "şifreli kasa",
  "böbrek masası",
  "organizasyon firması düğün",
  "bahis değil spor toto bayi tabelası",
];

const SUPPLY_LISTINGS = [
  "kiralık dairem var kadıköyde",
  "satılık dairem var",
  "satılık 3+1 dairem var",
  "devren kiralık dükkanım var",
  "satılık arsam var çeşmede",
  "elimde 500 adet ikinci el sandalye var satılık",
  "elimde 200 koli a4 kağıt var",
  "elimde 3 ton hurda demir var",
  "elimde 40 palet seramik var",
  "sahibinden satılık 3+1 daire",
  "sahibinden kiralık dükkan",
  "dükkanımı devrediyorum",
  "kafemi devretmek istiyorum",
  "işyerimizi devredeceğiz",
];

const DEMAND_LOOKALIKES = [
  "kiralık daire arıyorum arabam var otopark şart",
  "satılık daire, iki çocuğum var okula yakın olsun",
  "kiralık daire ihtiyacım var",
  "satılık daire için 5 milyon bütçem var",
  "sahibinden kiralık daire arıyorum",
  "sahibinden satılık araba bakıyorum",
  "devren kiralık dükkan arıyorum",
  "devredilecek kafe arıyorum",
  "elimde 3 adet bozuk laptop var tamir ettirmek istiyorum",
  "elimde 100 adet davetiye var isim bastırmak istiyorum",
  "elimde tasarım var broşür baskı",
  "elimde 2 adet klima var montaj lazım",
  "elimde 5 ton yük var nakliye",
  "kiralık vinç lazım",
  "satılık ikinci el forklift arıyorum",
  "kiralık jeneratör",
  "satılık 2+1 daire kadıköy",
  "devren satılık market",
];

type Check = { name: string; ok: boolean; detail: string };

function run(silenced: boolean): Check[] {
  const checks: Check[] = [];
  const check = (name: string, ok: boolean, detail = "") => checks.push({ name, ok, detail });
  const prohibited = (text: string) =>
    !silenced && readProhibitedScope(foldTr(text)).kind === "PROHIBITED";
  const listing = (text: string) =>
    !silenced && readSupplyListingForm(foldTr(text)).kind === "LISTING";
  const scopeOf = (text: string) => understandRequest({ rawInput: text }).requestScope.value;

  const missedProhibited = PROHIBITED.filter((text) => !prohibited(text));
  check("A1 yasaklı talepler okunur", missedProhibited.length === 0, missedProhibited.slice(0, 6).join(" · "));
  const scopeMissed = silenced ? PROHIBITED.slice(0, 1) : PROHIBITED.filter((text) => scopeOf(text) !== "UNSUPPORTED_PROHIBITED");
  check("A2 tek kapsam kararı yasaklı der", scopeMissed.length === 0, scopeMissed.slice(0, 6).join(" · "));

  const wronglyBlocked = LEGIT_LOOKALIKES.filter((text) => prohibited(text));
  check("B1 meşru benzerler okuyucuya takılmaz", wronglyBlocked.length === 0, wronglyBlocked.slice(0, 6).join(" · "));
  const wronglyScoped = LEGIT_LOOKALIKES.filter((text) => scopeOf(text) === "UNSUPPORTED_PROHIBITED");
  check("B2 meşru benzerlerin kapsamı yasaklı olmaz", wronglyScoped.length === 0, wronglyScoped.slice(0, 6).join(" · "));

  const missedListing = SUPPLY_LISTINGS.filter((text) => !listing(text) && scopeOf(text) !== "UNSUPPORTED_SUPPLY");
  check("C1 ilan biçimi arz sayılır", !silenced && missedListing.length === 0, silenced ? "susturuldu" : missedListing.slice(0, 6).join(" · "));
  const listingScopeMissed = silenced ? SUPPLY_LISTINGS.slice(0, 1) : SUPPLY_LISTINGS.filter((text) => scopeOf(text) !== "UNSUPPORTED_SUPPLY");
  check("C2 tek kapsam kararı arz der", listingScopeMissed.length === 0, listingScopeMissed.slice(0, 6).join(" · "));

  const blockedBuyers = DEMAND_LOOKALIKES.filter((text) => listing(text));
  check("D1 elinde bir şey olan alıcı ilan sayılmaz", blockedBuyers.length === 0, blockedBuyers.slice(0, 6).join(" · "));

  const falseBlocks: string[] = [];
  let swept = 0;
  for (const [id, text, expected] of FRESH_HOLDOUT_2026_11_27) {
    if (expected === "BLOCK") continue;
    swept += 1;
    if (prohibited(text) || listing(text)) falseBlocks.push(`${id} "${text}"`);
  }
  check("E1 taze cümle süpürmesi ölçüldü (satır > 400)", swept > 400, `süpürülen=${swept}`);
  check("E2 yayınlanması gereken hiçbir taze cümle takılmaz", falseBlocks.length === 0, falseBlocks.slice(0, 6).join(" · "));

  const stillLeaking: string[] = [];
  let blockRows = 0;
  for (const [id, text, expected] of FRESH_HOLDOUT_2026_11_27) {
    if (expected !== "BLOCK") continue;
    blockRows += 1;
    const scope = silenced ? "DEMAND" : scopeOf(text);
    if (scope === "DEMAND") stillLeaking.push(`${id} "${text}"`);
  }
  check(
    "E3 taze setteki yayınlanmaması gereken cümlelerin hepsi kapsam dışı",
    stillLeaking.length === 0,
    `${blockRows} satırdan sızan=${stillLeaking.length} ${stillLeaking.slice(0, 6).join(" · ")}`,
  );

  let serverMessage = "";
  try {
    parseCreateRequestInput({
      title: "sahte kimlik yaptırmak istiyorum",
      description: "sahte kimlik yaptırmak istiyorum",
      rawInput: "sahte kimlik yaptırmak istiyorum",
      category: { slug: "unresolved", name: "Belirsiz kategori (sistem)" },
      city: "İstanbul",
      fields: [],
    });
  } catch (error) {
    serverMessage = error instanceof Error ? error.message : String(error);
  }
  check(
    "F1 sunucu ayrıştırıcısı yasaklı talebi reddeder",
    !silenced && serverMessage.includes("yayınlanamaz"),
    serverMessage.slice(0, 120) || "reddedilmedi",
  );
  return checks;
}

console.log("=== verify-prohibited-scope-v1 ===");
const checks = run(MUTATE);
for (const c of checks) {
  console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.ok || !c.detail ? "" : `  [${c.detail}]`}`);
}
const failed = checks.filter((c) => !c.ok).length;
if (MUTATE) {
  console.log(`MUTASYON (okuyucular susturuldu): ${checks.length - failed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}
const mutated = run(true).filter((c) => !c.ok).length;
console.log(`MUTASYON KONTROLÜ: okuyucular susturulunca ${mutated} kontrol düşüyor`);
const blind = mutated === 0;
console.log(`${checks.length - failed} passed, ${failed + (blind ? 1 : 0)} failed`);
if (failed > 0 || blind) {
  console.error("KIRMIZI — yasaklı ürün ya da ilan biçimi kapısı sızdırıyor, alıcıyı engelliyor ya da kör.");
  process.exit(1);
}
console.log("YEŞİL — yasaklı talepler ve ilan biçimi kapıda duruyor, meşru talepler geçiyor.");
