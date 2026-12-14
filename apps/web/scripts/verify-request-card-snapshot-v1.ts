/**
 * KARTTA VE BAŞLIKTA NE DEĞİŞTİ, CÜMLE CÜMLE (kurucu, 2026-12-02).
 *
 * Kurucunun sorusu: "bunları neden ben kontrol etmek zorundayım, test neden
 * her defasında başka bir şeyi kaçırıyor?" Cevap ölçüldü: her doğrulayıcı bir
 * KURALI sınıyor ve bir düzeltmenin dokunduğu ÖBÜR cümlelere bakmıyordu.
 * 2026-12-01 akşamı yazılan iki kural kendi kontrollerinden geçti ve aynı
 * anda on ürün adını siliyor, "100 adet rulman arıyorum" başlığını "100 adet
 * Rulman için yedek parça", "oto döşeme deri koltuk kaplama" başlığını "PPF
 * kaplama" yapıyordu. Bunları kural kontrolleri değil, yayındaki kodla yan
 * yana karşılaştırma buldu.
 *
 * Bu doğrulayıcı o karşılaştırmayı kalıcı kılar. Kişinin yazabileceği her
 * korpus cümlesi için sayfanın gösterdiği dört şey dondurulmuştur: başlık,
 * açıklamanın açılış cümlesi, kök ve kart alanları. Biri değişirse kırmızı
 * verir ve değişen her cümleyi eskisi ve yenisiyle yazar. Değişiklik
 * isteniyorsa satırlar okunur ve taban `--write-baseline` ile bilerek
 * yenilenir; yenileme kendi commit'inde, satır dökümüyle gider.
 *
 * İYİ ya da KÖTÜ demez; DEĞİŞTİ der. Hüküm okuyanındır. Tabandaki bir satır
 * doğru olduğu için değil, o gün öyle olduğu için oradadır (KB-28 ve KB-29
 * kalıntıları da tabanın içindedir).
 */

import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { produceRequestView, REQUEST_VIEW_CORPUS, type RequestView } from "./lib/request-view-v1";

const BASELINE = join(__dirname, "fixtures", "request-card-snapshot-2026-12-02.json");

type Row = Omit<RequestView, "rawText" | "state">;

const measured: Record<string, Row> = {};
for (const text of REQUEST_VIEW_CORPUS) {
  const { rawText: _rawText, state: _state, ...row } = produceRequestView(text);
  measured[text] = row;
}
const count = Object.keys(measured).length;

if (process.argv.includes("--write-baseline")) {
  writeFileSync(BASELINE, `${JSON.stringify(measured, null, 1)}\n`);
  console.log(`taban yazıldı: ${count} cümle`);
  process.exit(0);
}

let baseline: Record<string, Row>;
try {
  baseline = JSON.parse(readFileSync(BASELINE, "utf8")) as Record<string, Row>;
} catch {
  console.error("KIRMIZI: taban dosyası yok; --write-baseline ile üretin.");
  process.exit(1);
}

// Tarihli düzeltmeler yalnız incelenen eski satıra uygulanır. Ana kayıt
// yenilendiğinde farklı bir sonucu sessizce geçersiz kılamazlar.
const updates: Record<string, { before: Row; after: Row }> = JSON.parse(
  readFileSync(join(__dirname, "fixtures", "request-card-changes-2026-12-15.json"), "utf8"),
);
for (const [text, { before, after }] of Object.entries(updates)) {
  if (isDeepStrictEqual(baseline[text], after)) continue;
  if (!isDeepStrictEqual(baseline[text], before)) {
    throw new Error("Kart düzeltmesi için eski kayıt eşleşmedi: " + text);
  }
  baseline[text] = after;
}

const changes: string[] = [];
const show = (fields: Record<string, string>) => Object.entries(fields).map(([key, value]) => `${key}=${value}`).join(", ") || "(boş)";
for (const [text, now] of Object.entries(measured)) {
  const before = baseline[text];
  if (!before) { changes.push(`YENİ CÜMLE  ${text}`); continue; }
  const parts: string[] = [];
  if (before.title !== now.title) parts.push(`başlık "${before.title}" → "${now.title}"`);
  if (before.opening !== now.opening) parts.push(`açılış "${before.opening}" → "${now.opening}"`);
  if (before.root !== now.root || before.sure !== now.sure) parts.push(`kök ${before.root || "yok"}${before.sure ? " (emin)" : ""} → ${now.root || "yok"}${now.sure ? " (emin)" : ""}`);
  const lost = Object.fromEntries(Object.entries(before.fields).filter(([key, value]) => now.fields[key] !== value));
  const gained = Object.fromEntries(Object.entries(now.fields).filter(([key, value]) => before.fields[key] !== value));
  if (Object.keys(lost).length || Object.keys(gained).length) parts.push(`alan eksi [${show(lost)}] artı [${show(gained)}]`);
  if (parts.length) changes.push(`DEĞİŞTİ  ${text}\n      ${parts.join("\n      ")}`);
}
for (const text of Object.keys(baseline)) if (!(text in measured)) changes.push(`KAYBOLAN CÜMLE  ${text}`);

/* Korpus boşalırsa yeşil kalmasın (2026-12-02 ölçümü 784 cümle). */
const FLOOR = 780;
if (count < FLOOR) changes.push(`ölçülen cümle ${count}, taban ${FLOOR}`);

if (changes.length) {
  console.error(`KIRMIZI: ${changes.length} cümlede başlık, açılış, kök ya da kart alanı değişti.`);
  for (const line of changes) console.error(`  ${line}`);
  console.error("Değişiklik isteniyorsa satırları okuyun ve tabanı --write-baseline ile bilerek yenileyin.");
  process.exit(1);
}
console.log(`verify-request-card-snapshot-v1: ${count} cümle, değişen 0`);
