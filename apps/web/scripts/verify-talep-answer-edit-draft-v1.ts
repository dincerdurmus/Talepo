/**
 * /TALEP: VERİLEN CEVAP DEĞİŞTİRİLEBİLİR, GERİ TUŞU SORAR, YARIM TALEP
 * SAKLANIR (kurucu, 2026-12-06).
 *
 * Kurucunun arkadaşı "oyuncu masası arıyorum" yazdı, "Masa ölçüsü ne
 * olmalı?" sorusunu yanlış cevapladı ve değiştirmek istedi; cevap kartta da
 * adım izinde de yoktu. Sonra yanlışlıkla geri tuşuna bastı; sayfa sormadan
 * kapandı ve yazdıkları kayboldu.
 *
 * Ölçüm (2026-12-06, canlı, 390 genişlik): ölçü cevabı verildikten sonra kart
 * satırları yalnız Ürün, Talep türü, Bütçe, Konum; iz yalnız Bütçe ve Konum.
 * Kök sebep: ürün rehberinin soruları (`pg_` anahtarları) sabit profil
 * listesinde yok; etiket çözücüsü null dönüyor ve satır düşüyordu. Sayfa
 * yenilenince yerel depoda taslak yoktu.
 *
 * Her kapı gerçek modülü ya da kaynağı ölçer; ardından kusur geri üretilir ve
 * kapının kırmızıya döndüğü gösterilir.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ensureAutomotiveCatalogRegistered } from "../src/lib/catalog";
import { ensureTaxonomyLoaded } from "../src/lib/taxonomy";
import { syncFromBrowse, syncFromText } from "../src/lib/request-composer/sync";
import { humanLabel, projectUserAnswers } from "../src/lib/request-composer/v2/answer-apply-plan";
import { resolveEditQuestion } from "../src/lib/request-composer/v2/focused-questions";
import { clearProductGuides, setProductGuide } from "../src/lib/request-composer/v2/product-guide";
import {
  draftAnswersFromFields,
  parseRequestDraft,
  shouldGuardLeave,
} from "../src/lib/request-composer/request-draft";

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

const page = read("src/app/talep/page.tsx");
const hook = read("src/hooks/useLeaveGuard.ts");

/* ------------------------------------------------------------------ */
console.log("A) Ürün rehberi sorusunun cevabı kartta ve izde görünür");

clearProductGuides();
setProductGuide("furniture", "Oyuncu masası", {
  intents: ["installation"],
  brands: [],
  features: [{ key: "pg_olcu", label: "Ölçü", prompt: "Masa ölçüsü ne olmalı?", choices: ["120 × 60 cm", "140 × 70 cm", "160 × 80 cm"] }],
});
const read0 = syncFromText(null, "oyuncu masası arıyorum");
const answered = syncFromBrowse(read0.state, { key: "pg_olcu", value: "120 × 60 cm", isAny: false });
const rows = projectUserAnswers({
  fields: answered.state.fields,
  commonDraft: {},
  touchedCommonKeys: [],
  categoryId: "furniture",
  rawInput: "oyuncu masası arıyorum",
});
const olcu = rows.find((row) => row.fieldKey === "pg_olcu");
ok("cevap satırı üretilir", Boolean(olcu), rows.map((r) => r.fieldKey));
ok("satır rehberin etiketini taşır", olcu?.label === "Ölçü", olcu);
ok("satır verilen değeri taşır", olcu?.displayValue === "120 × 60 cm", olcu);
ok(
  "bağlamla etiket çözülür",
  humanLabel("pg_olcu", { categoryId: "furniture", needType: "product", productType: "Oyuncu masası" }) === "Ölçü",
);
ok("adım izi etiketi ürün bağlamıyla çözer", /humanLabel\(key, \{\s*categoryId: activeCategoryId/.test(page));

/* ------------------------------------------------------------------ */
console.log("B) Satıra dokununca soru yeniden açılır");

const edit = resolveEditQuestion({
  state: answered.state,
  fieldKey: "pg_olcu",
  categoryId: "furniture",
  needType: "product",
  productType: "Oyuncu masası",
  isRemoteService: false,
  listingType: null,
} as Parameters<typeof resolveEditQuestion>[0]);
ok("düzenleme sorusu hazır", edit.status === "ready", edit.status);
const editOptions = edit.status === "ready"
  ? (edit.question.control as { options?: Array<{ value: string }> }).options?.map((o) => o.value) ?? []
  : [];
ok("seçenekler yeniden sunulur", editOptions.includes("140 × 70 cm"), editOptions);

const changed = syncFromBrowse(answered.state, { key: "pg_olcu", value: "140 × 70 cm", isAny: false });
const changedRow = projectUserAnswers({
  fields: changed.state.fields,
  commonDraft: {},
  touchedCommonKeys: [],
  categoryId: "furniture",
  rawInput: "oyuncu masası arıyorum",
}).find((row) => row.fieldKey === "pg_olcu");
ok("değiştirilen cevap satırda yeni değerle durur", changedRow?.displayValue === "140 × 70 cm", changedRow);
clearProductGuides();

/* ------------------------------------------------------------------ */
console.log("C) Yarım talep taslağı");

const now = Date.UTC(2026, 11, 6, 12);
const good = JSON.stringify({
  v: 1,
  savedAt: now - 60_000,
  text: "oyuncu masası arıyorum",
  canonicalAnswers: [
    { key: "pg_olcu", value: "120 × 60 cm", kind: "VALUE" },
    { key: "title", value: "x", kind: "VALUE" },
    { key: "brand", value: "", kind: "VALUE" },
    { key: "renk", value: "Fark etmez", kind: "ANY" },
    { key: "bad", value: "x", kind: "SOMETHING" },
  ],
  answeredQuestionKeys: ["budget", "budget", "pg_olcu", 3],
});
const parsed = parseRequestDraft(good, now);
ok("geçerli taslak okunur", parsed?.text === "oyuncu masası arıyorum");
ok(
  "yalnız geçerli kutucuk cevapları taşınır",
  JSON.stringify(parsed?.canonicalAnswers?.map((a) => a.key)) === JSON.stringify(["pg_olcu", "renk"]),
  parsed?.canonicalAnswers,
);
ok(
  "cevaplanan soru listesi tekilleşir",
  JSON.stringify(parsed?.answeredQuestionKeys) === JSON.stringify(["budget", "pg_olcu"]),
  parsed?.answeredQuestionKeys,
);
ok("bir haftadan eski taslak düşer", parseRequestDraft(JSON.stringify({ text: "a b c", savedAt: now - 8 * 86_400_000 }), now) === null);
ok("boş cümleli taslak düşer", parseRequestDraft(JSON.stringify({ text: "  ", savedAt: now }), now) === null);
ok("bozuk taslak düşer", parseRequestDraft("{oyuncu", now) === null);

const fromFields = draftAnswersFromFields({
  productType: { kind: "VALUE", value: "Oyuncu masası", provenance: "EXPLICIT_TEXT" },
  pg_olcu: { kind: "VALUE", value: "120 × 60 cm", provenance: "EXPLICIT_BROWSE" },
  title: { kind: "VALUE", value: "Oyuncu masası", provenance: "EXPLICIT_BROWSE" },
  brand: { kind: "VALUE", value: "IKEA", provenance: "INFERRED" },
});
ok(
  "yalnız kişinin kutucuk cevabı saklanır",
  JSON.stringify(fromFields.map((a) => a.key)) === JSON.stringify(["pg_olcu"]),
  fromFields,
);

ok("sayfa taslağı otomatik yazar", /localStorage\.setItem\(REQUEST_DRAFT_KEY/.test(page));
ok("sayfa çıkarken son değişikliği yazar", /addEventListener\("pagehide", flush\)/.test(page));
ok("dönüşte taslak önerilir", /data-testid="request-draft-offer"/.test(page) && /restoreDraftSnapshot\(draft\)/.test(page));
ok("kutucuk cevapları geri yüklenir", /hybrid\.applyQuickOption\(answer\.key, answer\.value/.test(page));
ok("üyelik dönüşü taslağı da kutucuk cevaplarını taşır", /canonicalAnswers: draftCanonicalAnswers,\s*answeredQuestionKeys,\s*skippedQuestionKeys,\s*\} satisfies RequestDraftSnapshot/.test(page));
ok("yayınlanınca taslak silinir", /if \(publishSuccess \|\| \(introDecided && !requestText\.trim\(\)\)\) \{\s*window\.localStorage\.removeItem\(REQUEST_DRAFT_KEY\)/.test(page));

/* ------------------------------------------------------------------ */
console.log("D) Geri tuşu önce sorar");

ok("yazılmış, yayınlanmamış talep korunur", shouldGuardLeave({ text: "oyuncu masası", started: true, published: false }));
ok("yayınlanan talep korunmaz", !shouldGuardLeave({ text: "oyuncu masası", started: true, published: true }));
ok("boş sayfa korunmaz", !shouldGuardLeave({ text: "  ", started: true, published: false }));
ok("kanca geçmiş kaydı kurar", /window\.history\.pushState\(/.test(hook));
ok("kanca geri tuşunu dinler", /addEventListener\("popstate", onPopState\)/.test(hook));
ok("kanca sayfa kapanırken uyarır", /addEventListener\("beforeunload", onBeforeUnload\)/.test(hook));
ok("sayfa kancayı kullanır", /useLeaveGuard\(\s*shouldGuardLeave\(/.test(page));
ok(
  "onay penceresi iki seçenek sunar",
  /data-testid="leave-confirm-stay"/.test(page) && /data-testid="leave-confirm-leave"/.test(page),
);

/* ------------------------------------------------------------------ */
console.log("E) Kusur geri üretilince kapılar kırmızı");

ok("bağlamsız etiket çözücüsü rehber sorusunu bilmez (eski kusur)", humanLabel("pg_olcu") === null);
ok("iz bağlamsız çağrılırsa A kırmızı", !/humanLabel\(key, \{\s*categoryId: activeCategoryId/.test(page.replace(/humanLabel\(key, \{[\s\S]*?\}\)/, "humanLabel(key)")));
ok(
  "popstate dinleyicisi silinirse D kırmızı",
  !/addEventListener\("popstate", onPopState\)/.test(hook.replace('window.addEventListener("popstate", onPopState);', "")),
);
ok("taslak yazımı silinirse C kırmızı", !/localStorage\.setItem\(REQUEST_DRAFT_KEY/.test(page.replace("window.localStorage.setItem(REQUEST_DRAFT_KEY", "void (REQUEST_DRAFT_KEY")));

console.log(`\nkapi=${kapi} sorun=${sorun}`);
console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
process.exit(sorun === 0 ? 0 : 1);
