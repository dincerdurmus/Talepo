/**
 * YENİ TALEP ESKİ TALEBİN KATEGORİSİNİ DEVRALMAZ — DOĞRULAYICI (2026-12-13).
 *
 * Canlıda görülen hata: yazılım talebinden sonra kutuya "avukat arıyorum"
 * yazılınca talep Teknoloji'de kaldı. İki kusurdan doğuyordu ve ikisi de
 * ölçüldü:
 *
 *  1) Meslek adları hizmet sayılmıyordu. 87 meslek ve hizmet cümlesinin 68'i
 *     kategorisiz ya da yanlış kökte kalıyordu ("avukat", "tesisatçı",
 *     "kuaför", "bebek bakıcısı" bebek ürünlerinde).
 *  2) Yeni metinden kategori çıkmayınca önceki talebin kategori düğümü
 *     devralınıyordu; kural tarayarak seçilmiş düğüm için yazılmıştı ama
 *     yazıyla gelen düğüme de uygulanıyordu.
 *
 * Aynı dosyada üçüncü bir kart kusuru da ölçülür: hizmet kartında konum
 * kipi İngilizce ("Hizmet şekli: remote") görünüyordu.
 *
 * NEYİ ÖLÇER:
 *  C1 meslek cümleleri temiz başlangıçta hizmet kökündedir.
 *  C2 ürün cümleleri hizmete kaymaz (sözlük önek çakışması yok).
 *  C3 yazıyla gelen eski kategori, ilgisiz yeni talebe taşınmaz.
 *  C4 aynı talebin düzeltmesi kategoriyi korur.
 *  C5 tarayarak seçilmiş cevap varsa kategori korunur.
 *  C6 konum kipi Türkçe gösterilir.
 *
 * Sayfanın ekrandaki davranışını ölçmez; o, gerçek tarayıcıda görülür.
 */
import { syncFromBrowse, syncFromText } from "../src/lib/request-composer/sync";
import { composerFieldDisplayValue } from "../src/lib/request-composer/v2/display-format";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";

let total = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  total += 1;
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
  console.log(`${ok ? "ok  " : "FAIL"} — ${name}${!ok && detail ? `: ${detail}` : ""}`);
}

const categoryOf = (text: string) => syncFromText(null, text).state.categoryId;

/* C1 */
const PROFESSIONS = [
  "avukat arıyorum",
  "mali müşavir arıyorum",
  "tercüman arıyorum",
  "mimar arıyorum",
  "grafiker arıyorum",
  "tesisatçı arıyorum",
  "çilingir arıyorum",
  "kuaför arıyorum",
  "berber arıyorum",
  "terzi arıyorum",
  "nakliyeci arıyorum",
  "temizlikçi arıyorum",
  "bebek bakıcısı arıyorum",
  "boyacı arıyorum",
  "kameraman arıyorum",
  "ilaçlama arıyorum",
  "muhasebeci arıyorum",
  "elektrikçi arıyorum",
];
const wrongProfession = PROFESSIONS.filter((t) => categoryOf(t) !== "services").map(
  (t) => `${t} → ${categoryOf(t)}`,
);
check(`C1 ${PROFESSIONS.length} meslek cümlesi hizmet kökünde`, wrongProfession.length === 0, wrongProfession.join("; "));

/* C2 */
const PRODUCTS: Array<[string, string | null]> = [
  ["garsoniyer arıyorum", null],
  ["berber koltuğu arıyorum", null],
  ["kurye çantası arıyorum", null],
  ["kamera arıyorum", null],
  ["ajanda arıyorum", null],
  ["boya arıyorum", null],
  ["bebek arabası arıyorum", "baby"],
  ["basınçlı yıkama makinesi arıyorum", null],
  ["kaynak makinesi arıyorum", null],
  ["güvenlik kamerası arıyorum", null],
  ["Arçelik buzdolabı arıyorum", "appliances"],
];
const slipped = PRODUCTS.filter(([t, expected]) => {
  const c = categoryOf(t);
  return c === "services" || (expected !== null && c !== expected);
}).map(([t]) => `${t} → ${categoryOf(t)}`);
check(`C2 ${PRODUCTS.length} ürün cümlesi hizmete kaymıyor`, slipped.length === 0, slipped.join("; "));

/* C3 */
const SWITCHES: Array<[string, string]> = [
  ["mobil uygulama yaptırmak istiyorum", "avukat arıyorum"],
  ["web sitesi yaptırmak istiyorum", "avukat arıyorum"],
  ["buzdolabı arıyorum", "kuaför arıyorum"],
  ["araba arıyorum", "çilingir arıyorum"],
  ["mobil uygulama yaptırmak istiyorum", "merhaba"],
  ["buzdolabı arıyorum", "doktor arıyorum"],
];
for (const [first, next] of SWITCHES) {
  const s0 = syncFromText(null, first).state;
  const s1 = syncFromText(s0, next).state;
  const clean = syncFromText(null, next).state.categoryId;
  check(
    `C3 "${first}" → "${next}" temiz başlangıçla aynı kökte`,
    s1.categoryId === clean,
    `devralınan ${s1.categoryId}, temiz ${clean}`,
  );
}

/* C4 */
{
  const s0 = syncFromText(null, "mobil uygulama yaptırmak istiyorum").state;
  const s1 = syncFromText(s0, "mobil uygulama yaptırmak istiyorum ios ve android").state;
  check("C4 aynı talebin düzeltmesi kategoriyi korur", s1.categoryId === s0.categoryId && s0.categoryId !== null, `${s0.categoryId} → ${s1.categoryId}`);
}

/* C5 */
{
  const s0 = syncFromText(null, "mobil uygulama yaptırmak istiyorum").state;
  const pinned = syncFromBrowse(s0, { key: "needType", value: "software", isAny: false }).state;
  const text = "en kısa sürede olsun";
  const own = syncFromText(null, text).state.categoryId;
  const s1 = syncFromText(pinned, text).state;
  check(
    "C5 tarayarak verilmiş cevap varken kategorisiz cümle kategoriyi korur",
    own === null && s1.categoryId === pinned.categoryId,
    `cümlenin kendi kökü ${own}, ${pinned.categoryId} → ${s1.categoryId}`,
  );
}

/* C6 */
const MODES: Array<[string, string]> = [
  ["remote", "Uzaktan"],
  ["onsite", "Yerinde"],
  ["nationwide", "Türkiye geneli"],
  ["no_preference", "Fark etmez"],
];
for (const [value, label] of MODES) {
  const shown = composerFieldDisplayValue({ key: "locationMode", value, categoryId: "services" });
  check(`C6 konum kipi "${value}" kartta "${label}"`, shown === label, shown);
}

/* C7 — hizmet talebinde bilinen talep türü sıraya girmez. Sayfa talep türünü
   alan listesinde değil `needType` parametresinde verir; iki yol da ölçülür
   (2026-12-13: düzeltme yalnız alan listesine bakıyordu, canlıda "Sıradaki
   sorular: Talep türü" kaldı). */
{
  const text = "İstanbul Kadıköy boya badana yaptırmak istiyorum bütçem 25000 TL";
  const state = syncFromText(null, text).state;
  const candidates = resolveHybridQuestions(state).candidates;
  const pageWay = scheduleComposerQuestions({ categoryId: "services", needType: "service", rawText: text, candidates, values: { budget: "25000", city: "İstanbul / Kadıköy" } });
  const fieldWay = scheduleComposerQuestions({ categoryId: "services", rawText: text, candidates, values: { budget: "25000", city: "İstanbul / Kadıköy", needType: "service" } });
  const keys = (r: { visible: Array<{ fieldKey: string }>; recommended?: Array<{ fieldKey: string }> }) => [...r.visible, ...(r.recommended ?? [])].map((q) => q.fieldKey);
  check("C7 sayfa yolunda bilinen hizmet talep türü sorulmaz", !keys(pageWay).includes("needType"), keys(pageWay).join(","));
  check("C7 alan yolunda bilinen hizmet talep türü sorulmaz", !keys(fieldWay).includes("needType"), keys(fieldWay).join(","));
}

console.log(`\n${total - failures.length} passed / ${failures.length} failed`);
if (failures.length) process.exit(1);
