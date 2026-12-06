/**
 * SORU EDİTÖRÜ SAYFAYA BAĞLI (kurucu, 2026-12-06: "editörü siteye bağla").
 *
 * Gizli ölçümde (300 cümle, canlı) editör 49 cümlede ürün için geçersiz
 * seçenek attı (25'inde "Yenilenmiş") ve 43 cümlede anlamsız soru atladı.
 * Sayfaya yalnız atlama ve seçenek atma bağlandı; ön doldurma ve yeni soru
 * kurucu onayına kadar öğrenme kaydında kalır.
 *
 * Kapılar:
 *   A  sunucu cevabı güvenli okunur
 *   B  atlama: isteğe bağlı soru kapanır, yayını kilitleyen kapanmaz,
 *      kişinin gördüğü soru korunur, ürün özelliği tavanından yer tutmaz
 *   C  seçenek atma: açık soru da budanır (canlı ölçüm), bütün gerçek
 *      seçenekler ve kaçış seçenekleri atılamaz
 *   D  plan sayfanın son kategorisi ve talep türüyle kurulur
 *   E  bağlantı: kanca zaman aşımı, sayfa, uç doğrulaması, sıkılaştırılmış kural
 * Her kapı için kusur üretilir ve kapının kırmızıya döndüğü gösterilir.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ensureAutomotiveCatalogRegistered } from "../src/lib/catalog";
import { ensureTaxonomyLoaded } from "../src/lib/taxonomy";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import {
  applyEditToQuestionOptions,
  editorSkippedKeysFor,
  readQuestionEdit,
} from "../src/lib/request-composer/v2/question-edit-apply";
import { buildRuleQuestionPlan } from "../src/lib/request-composer/v2/question-plan";
import { QUESTION_EDITOR_SYSTEM } from "../src/server/ai/question-editor-core";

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
    console.log(`  ✗ ${ad}${detay === undefined ? "" : ` — ${JSON.stringify(detay).slice(0, 240)}`}`);
  }
}

/* ------------------------------------------------------------------ */
console.log("A) Sunucu cevabı güvenli okunur");

const edit = readQuestionEdit({
  skipped: [{ key: "color", reason: "x" }, { key: "color" }, { nope: 1 }],
  dropped: [{ key: "condition", values: ["refurbished", 3] }, { key: "", values: ["a"] }],
  prefilled: [{ key: "needType", value: "vehicle" }],
  added: [{ label: "Vites", options: ["Otomatik", "Manuel"] }],
});
ok("atlama tekilleşir", JSON.stringify(edit?.skipped) === JSON.stringify(["color"]), edit);
ok("yalnız geçerli atma okunur", JSON.stringify(edit?.dropped) === JSON.stringify({ condition: ["refurbished"] }), edit);
ok("ön doldurma sayfaya taşınmaz", edit != null && !("prefilled" in edit));
ok("yeni soru sayfaya taşınmaz", edit != null && !("added" in edit));
ok("boş düzenleme null", readQuestionEdit({ skipped: [], dropped: [] }) === null);
ok("bozuk cevap null", readQuestionEdit("x") === null && readQuestionEdit(null) === null);

/* ------------------------------------------------------------------ */
console.log("B) Atlama");

const text = "oyuncu masası arıyorum";
const filled = { budget: "8000", city: "Adana" };
const base = scheduleComposerQuestions({ categoryId: "furniture", candidates: [], values: { ...filled }, rawText: text });
const firstOptional = base.recommended[0]?.fieldKey ?? base.visible[0]?.fieldKey;
ok("ölçüm için isteğe bağlı soru var", Boolean(firstOptional), base.recommended.map((q) => q.fieldKey));
const skipped = scheduleComposerQuestions({
  categoryId: "furniture",
  candidates: [],
  values: { ...filled },
  rawText: text,
  editorSkippedKeys: firstOptional ? [firstOptional] : [],
});
const stillThere = [...skipped.visible, ...skipped.recommended].some((q) => q.fieldKey === firstOptional);
ok("editörün atladığı isteğe bağlı soru sorulmaz", !stillThere, firstOptional);

const blockingBase = scheduleComposerQuestions({ categoryId: "furniture", candidates: [], values: {}, rawText: text });
ok("ölçüm için bütçe yayını kilitliyor", blockingBase.blockingFieldKeys.includes("budget"), blockingBase.blockingFieldKeys);
const blockingSkip = scheduleComposerQuestions({
  categoryId: "furniture",
  candidates: [],
  values: {},
  rawText: text,
  editorSkippedKeys: ["budget", "city"],
});
ok(
  "yayını kilitleyen soru atlanamaz",
  blockingSkip.blockingFieldKeys.includes("budget") && blockingSkip.blockingFieldKeys.includes("city"),
  blockingSkip.blockingFieldKeys,
);
ok("kişinin gördüğü soru atlanmaz", JSON.stringify(editorSkippedKeysFor({ skipped: ["a", "b"], dropped: {} }, ["b"])) === JSON.stringify(["a"]));

const scheduler = read("src/lib/request-composer/v2/question-scheduler.ts");
ok("editör atlaması özellik tavanından yer tutmaz", /if \(userSkipped\.has\(key\)\) return true;/.test(scheduler));

/* ------------------------------------------------------------------ */
console.log("C) Seçenek atma");

type Q = { fieldKey: string; control?: { options?: Array<{ value: string; label: string; soft?: boolean; opensCustom?: boolean }> } };
const questions: Q[] = [
  {
    fieldKey: "condition",
    control: {
      options: [
        { value: "new", label: "Sıfır" },
        { value: "used", label: "İkinci el" },
        { value: "refurbished", label: "Yenilenmiş" },
        { value: "no_preference", label: "Fark etmez", soft: true },
      ],
    },
  },
];
const dropEdit = { skipped: [], dropped: { condition: ["refurbished", "no_preference"] } };
const pruned = applyEditToQuestionOptions(questions, dropEdit)[0]!.control!.options!.map((o) => o.value);
ok("geçersiz seçenek gösterilmez", !pruned.includes("refurbished"), pruned);
ok("gerçek seçenekler kalır", pruned.includes("new") && pruned.includes("used"), pruned);
ok("kaçış seçeneği atılamaz", pruned.includes("no_preference"), pruned);
const all = applyEditToQuestionOptions(questions, { skipped: [], dropped: { condition: ["new", "used", "refurbished"] } });
ok("bütün gerçek seçenekler atılamaz", all[0] === questions[0]);

/* ------------------------------------------------------------------ */
console.log("D) Plan sayfanın kategorisiyle kurulur");

const ruled = buildRuleQuestionPlan("sırt çantası arıyorum");
const forced = buildRuleQuestionPlan("sırt çantası arıyorum", { categoryId: "baby" });
ok("bilinen kök kabul edilir", forced.categoryId === "baby", forced.categoryId);
ok("sayfanın kökü kesin sayılır", forced.categoryConfident === true);
const unknown = buildRuleQuestionPlan("sırt çantası arıyorum", { categoryId: "olmayan-kok" });
ok("bilinmeyen kök yok sayılır", unknown.categoryId === ruled.categoryId, [unknown.categoryId, ruled.categoryId]);
const honda = buildRuleQuestionPlan("2027 Honda arıyorum", { needType: "vehicle" });
ok(
  "talep türü seçilince o türün soruları planda",
  JSON.stringify(honda.known.needType) === JSON.stringify("vehicle"),
  honda.known.needType,
);

/* ------------------------------------------------------------------ */
console.log("E) Bağlantı");

const page = read("src/app/talep/page.tsx");
const hook = read("src/hooks/useQuestionEditor.ts");
const route = read("src/app/api/question-editor/route.ts");
ok("kanca 12 saniyede vazgeçer", /EDITOR_TIMEOUT_MS = 12_000/.test(hook) && /controller\.abort\(\)/.test(hook));
const singleFlight = (src: string) => /requested\.current\.has\(signature\)/.test(src) && !/return \(\) => \{[\s\S]*?controller\.abort\(\)/.test(src);
ok("kanca her imza için tek istek atar, yeniden çizimde iptal etmez (canlıda 129 istek ölçüldü)", singleFlight(hook));
ok("atılan seçenekler aynı cümlenin bütün çağrılarından birleşir (canlıda talep türünden sonra Yenilenmiş geri geliyordu)", /return mergeDrops\(current, sameRequest\.map\(\(r\) => r\.edit\)\)/.test(hook) && /useMemo\(\(\) => \{\s*const sameRequest/.test(hook));
ok("kanca son kategoriyi ve talep türünü gönderir", /categoryId: input\.categoryId, needType: input\.needType/.test(hook));
ok("sayfa kategori kesinken çağırır", /useQuestionEditor\(\{[\s\S]{0,400}categoryConfident &&/.test(page));
ok("atlama zamanlayıcıya gider", /editorSkippedKeys,\s*realEstateLocationComplete/.test(page));
ok(
  "seçenek atma iki soru listesine ve düzeltme köprüsüne uygulanır",
  (page.match(/applyEditToQuestionOptions\(/g) ?? []).length === 3,
);
const activeKept = (src: string) => /applyEditToQuestionOptions\([\s\S]{0,700}?questionEdit,\s*questionDisplay\.active/.test(src);
ok(
  "düzeltme köprüsünden açılan soru da budanır (canlıda Yenilenmiş bu yoldan görünüyordu)",
  /applyEditToQuestionOptions\(\[editQuestionRaw\], questionEdit\)/.test(page),
);
ok("açık soru korunarak budama dışı bırakılmaz (canlıda Yenilenmiş atılmıyordu)", !activeKept(page));
ok("uç kökü doğrular", /\/\^\[a-z0-9-\]\{2,40\}\$\/u\.test\(body\.categoryId\)/.test(route));
ok("uç talep türünü doğrular", /\/\^\[a-z_-\]\{2,30\}\$\/u\.test\(body\.needType\)/.test(route));
ok("model bilgisine dayanan atma yasak", /Modele, markaya, yıla ya da pakete göre değişebilen seçenekleri ATMA/.test(QUESTION_EDITOR_SYSTEM));

/* ------------------------------------------------------------------ */
console.log("M) Kusur geri üretilince kapılar kırmızı");

ok(
  "atlama zamanlayıcıya gitmezse E kırmızı",
  !/editorSkippedKeys,\s*realEstateLocationComplete/.test(page.replace(/editorSkippedKeys,(\s*realEstateLocationComplete)/, "$1")),
);
ok(
  "tavan editör atlamasını sayarsa B kırmızı",
  !/if \(userSkipped\.has\(key\)\) return true;/.test(scheduler.replace("if (userSkipped.has(key)) return true;", "if (optionalSkipped.has(key)) return true;")),
);

ok(
  "açık soru koruması geri gelirse E kırmızı",
  activeKept(page.replace(/(applyEditToQuestionOptions\([\s\S]{0,700}?questionEdit,)/, "$1\n      questionDisplay.active,")),
);
ok(
  "temizlikte iptal geri gelirse E kırmızı",
  !singleFlight(hook.replace("  }, [input.ready", "    return () => { controller.abort(); };\n  }, [input.ready")),
);

console.log(`\nkapi=${kapi} sorun=${sorun}`);
console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
process.exit(sorun === 0 ? 0 : 1);
