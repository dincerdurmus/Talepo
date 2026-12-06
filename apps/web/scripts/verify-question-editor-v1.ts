/**
 * SORU EDİTÖRÜ — GÜVEN SINIRI VE PLAN (kurucu, 2026-12-06).
 *
 * Kurucu: "2027 Honda arıyorum yazınca sıfır, ikinci el ve yenilenmiş
 * çıkıyor; yenilenmişin orada olmaması lazım." Yapay zekâ kural motorunun
 * planını düzenler, sıfırdan soru yazmaz. Bu kapı çevrimdışı koşar (sahte
 * fetch) ve şunları ölçer:
 *   A  plan, kurucunun gördüğü kusuru gerçekten taşıyor (ölçümün dayanağı)
 *   B  güven sınırı: plan dışı anahtar, yayını tutan soru, bütün seçenekleri
 *      atmak ve seçenek dışı doldurma reddedilir; eklenen soru en çok iki
 *   C  sayfa ucu yalnız useQuestionEditor kancasıyla çağırır (kurucu bağlattı,
 *      2026-12-06; sayfadaki etki verify-question-editor-wiring-v1'de)
 * Her kapı için kusur üretilir ve kapının kırmızıya döndüğü gösterilir.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ensureAutomotiveCatalogRegistered } from "../src/lib/catalog";
import { buildRuleQuestionPlan } from "../src/lib/request-composer/v2/question-plan";
import { ensureTaxonomyLoaded } from "../src/lib/taxonomy";
import { editQuestionsWith, sanitizeQuestionEdit } from "../src/server/ai/question-editor-core";

ensureAutomotiveCatalogRegistered();
ensureTaxonomyLoaded();

let kapi = 0;
let sorun = 0;
function ok(ad: string, kosul: boolean, detay?: unknown) {
  kapi++;
  if (kosul) console.log(`  ✓ ${ad}`);
  else {
    sorun++;
    console.log(`  ✗ ${ad}${detay === undefined ? "" : ` — ${JSON.stringify(detay).slice(0, 220)}`}`);
  }
}

async function main() {
  console.log("A) Plan kurucunun gördüğü kusuru taşıyor");
  const honda = buildRuleQuestionPlan("2027 Honda arıyorum");
  const condition = honda.optional.find((q) => q.key === "condition");
  ok("Honda planında kök otomotiv", honda.categoryId === "automotive", honda.categoryId);
  ok("bütçe ve konum yayından önce soruluyor", ["budget", "city"].every((k) => honda.required.some((q) => q.key === k)));
  ok("durum sorusunda 'Yenilenmiş' var (düzeltilecek kusur)", Boolean(condition?.options.some((o) => o.value === "Yenilenmiş")), condition);

  console.log("B) Güven sınırı");
  const needType = honda.required.find((q) => q.key === "needType") ?? honda.optional.find((q) => q.key === "needType");
  const vehicleValue = needType?.options.find((o) => /arac|araç/iu.test(o.label))?.value ?? "";
  const raw = {
    order: ["condition", "nope", "city"],
    skip: [{ key: "budget", reason: "x" }, { key: "nope", reason: "x" }],
    drop: [
      { key: "condition", values: ["Yenilenmiş"] },
      { key: "needType", values: (needType?.options ?? []).map((o) => o.value) },
    ],
    prefill: [
      { key: "needType", value: vehicleValue },
      { key: "condition", value: "Uydurma" },
      { key: "budget", value: "100" },
    ],
    add: [
      { label: "Kaç kilometreye kadar olsun?", options: ["50.000", "100.000"] },
      { label: "Renk tercihi?", options: ["Beyaz", "Siyah"] },
      { label: "Üçüncü soru", options: ["a", "b"] },
      { label: "Tek seçenek", options: ["a"] },
    ],
  };
  const edit = sanitizeQuestionEdit(honda, raw);
  ok("yayını tutan soru atlanamaz", !edit.skipped.some((s) => s.key === "budget"));
  ok("plan dışı anahtar atlanamaz", !edit.skipped.some((s) => s.key === "nope"));
  ok("'Yenilenmiş' atılabilir", edit.dropped.some((d) => d.key === "condition" && d.values.includes("Yenilenmiş")));
  ok("bir sorunun bütün seçenekleri atılamaz", !edit.dropped.some((d) => d.key === "needType"));
  ok("cümlenin cevapladığı seçmeli soru seçenekle doldurulur", Boolean(vehicleValue) && edit.prefilled.some((p) => p.key === "needType" && p.value === vehicleValue), edit.prefilled);
  ok("seçenek dışı değer doldurulamaz", !edit.prefilled.some((p) => p.key === "condition"));
  ok("yayını tutan soru doldurulamaz", !edit.prefilled.some((p) => p.key === "budget"));
  ok("yayını tutan sorular sıranın başında", edit.order[0] === "budget" && edit.order[1] === "city", edit.order);
  ok("doldurulan soru sırada yok", !edit.order.includes("needType"));
  ok("en çok iki soru eklenir, tek seçenekli ekleme düşer", edit.added.length === 2);
  ok("düşen parçalar sayılır", edit.rejected >= 6, edit.rejected);

  const fake = (async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(raw) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })) as unknown as typeof fetch;
  const viaModel = await editQuestionsWith({ enabled: true, apiKey: "test-key-0123456789" }, "2027 Honda arıyorum", honda, fake);
  ok("model yolu da aynı süzgeçten geçer", JSON.stringify(viaModel) === JSON.stringify(edit));

  console.log("C) Sayfa ucu yalnız kancayla çağırır");
  const page = readFileSync(join(__dirname, "../src/app/talep/page.tsx"), "utf8");
  const hook = readFileSync(join(__dirname, "../src/hooks/useQuestionEditor.ts"), "utf8");
  const notWired = (src: string) => !/\/api\/question-editor/.test(src);
  ok("sayfa ucu doğrudan çağırmıyor", notWired(page));
  ok("kanca ucu çağırıyor", /fetch\("\/api\/question-editor"/.test(hook));
  ok("sayfa kancayı kullanıyor", /useQuestionEditor\(\{/.test(page));

  console.log("M) Mutasyonlar");
  const lenient = sanitizeQuestionEdit({ ...honda, required: honda.required.map((q) => ({ ...q, importance: "optional" })) }, raw);
  ok("önem kaybolursa bütçe atlanabilir hâle gelir (kilit önemden okunuyor)", lenient.skipped.some((s) => s.key === "budget"));
  ok("sayfa ucu doğrudan çağırırsa C kırmızı", !notWired(`${page}\nfetch("/api/question-editor")`));

  console.log(`\nkapi=${kapi} sorun=${sorun}`);
  console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
  process.exit(sorun === 0 ? 0 : 1);
}

void main();
