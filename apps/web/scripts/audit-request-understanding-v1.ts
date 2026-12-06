/**
 * TALEBİ ANLAMA KARNESİ — salt okunur ölçüm (kurucu, 2026-12-06).
 *
 * Kurucu: "Bizim en büyük sorunumuz talebi anlamakta, talebi kategorisine
 * oturtmakta ve talebe göre doğru soruları sormakta." Bu araç taze cümle
 * setini (`fixtures/fresh-holdout-2026-12-06`) sayfanın kullandığı aynı üretim
 * fonksiyonlarından geçirir ve dört soruya sayıyla cevap verir:
 *
 *   KÖK      doğru kök + emin · doğru kök ama soruyor · yanlış kök (emin/emin
 *            değil) · kök yok
 *   ÜRÜN     istenen şey başlıkta ya da ürün alanında görünüyor mu
 *   TEKRAR   cümlede yazılı olan (marka, şehir, bütçe, adet) yine soruluyor mu
 *   EKSİK    bütçe ve konum yazılmamışsa yayından önce soruluyor mu
 *
 * Soru listesi `verify-founder-request-rules-v1` ile aynı kurulumdan gelir:
 * `productionInputs` → `filterRenderableCandidates` → `scheduleComposerQuestions`.
 * Canlıdaki yapay zekâ yolu (belirsiz kökte öneri, ürün rehberi soruları)
 * burada YOKTUR; bu karne yalnız kural motorunu ölçer.
 *
 * Koşum: npx tsx --tsconfig tsconfig.json scripts/audit-request-understanding-v1.ts [--json çıktı.json]
 */
import { writeFileSync } from "node:fs";

import { ensureAutomotiveCatalogRegistered } from "../src/lib/catalog";
import { foldLabel } from "../src/lib/knowledge/slug";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";
import { filterRenderableCandidates } from "../src/lib/request-composer/ui-helpers";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import { ensureTaxonomyLoaded } from "../src/lib/taxonomy";
import { FRESH_HOLDOUT_2026_12_06 } from "./fixtures/fresh-holdout-2026-12-06";
import { produceRequestView } from "./lib/request-view-v1";
import { productionInputs } from "./lib/talep-production-inputs-v1";

ensureAutomotiveCatalogRegistered();
ensureTaxonomyLoaded();

const LOCATION_KEYS = new Set(["city", "district", "location", "locationMode", "neighborhoods", "deliveryCity", "serviceCity"]);
const BUDGET_KEYS = new Set(["budget", "budgetMax", "budgetRange", "rentBudget"]);
const QTY_KEYS = new Set(["quantity", "quantityUnit", "printQuantity"]);
const BRAND_KEYS = new Set(["brand", "brandPreference", "preferredBrand"]);

type Row = {
  id: string;
  text: string;
  expected: string[];
  root: string;
  sure: boolean;
  rootVerdict: "OK_SURE" | "OK_ASKS" | "WRONG_SURE" | "WRONG_ASKS" | "NO_ROOT" | "NONE_OK";
  title: string;
  productType: string;
  productOk: boolean | null;
  blocking: string[];
  firstScreen: string[];
  optional: string[];
  repeats: string[];
  missing: string[];
  stateCategory: string;
  taxonomyNode: string;
};

function questionsFor(text: string) {
  const view = produceRequestView(text);
  const inputs = productionInputs(view.state, view.rawText);
  if (!inputs.categoryId) return { view, blocking: [] as string[], first: [] as string[], optional: [] as string[] };
  const candidates = filterRenderableCandidates(
    inputs.renderInputWithout(resolveHybridQuestions(view.state, inputs.options)),
  );
  const first = scheduleComposerQuestions({
    categoryId: inputs.categoryId,
    candidates,
    values: { ...inputs.values },
    rawText: view.rawText,
  });
  const optional: string[] = [];
  for (let step = 0; step < 12; step += 1) {
    const next = scheduleComposerQuestions({
      categoryId: inputs.categoryId,
      candidates,
      values: { ...inputs.values, budget: inputs.values.budget || "40000", city: inputs.values.city || "İstanbul / Kadıköy" },
      rawText: view.rawText,
      realEstateLocationComplete: true,
      optionalSkippedKeys: optional,
    }).recommended[0];
    if (!next) break;
    optional.push(next.fieldKey);
  }
  return {
    view,
    blocking: first.blockingFieldKeys,
    first: first.visible.map((q) => q.fieldKey),
    optional,
  };
}

const rows: Row[] = [];
for (const [id, text, roots, product, written] of FRESH_HOLDOUT_2026_12_06) {
  const expected = roots.split("|");
  const { view, blocking, first, optional } = questionsFor(text);
  const root = view.root;
  const noneExpected = expected.includes("NONE");
  let rootVerdict: Row["rootVerdict"];
  if (!root) rootVerdict = noneExpected ? "NONE_OK" : "NO_ROOT";
  else if (expected.includes(root)) rootVerdict = view.sure ? "OK_SURE" : "OK_ASKS";
  else rootVerdict = view.sure ? "WRONG_SURE" : "WRONG_ASKS";

  const productType = view.fields.productType ?? "";
  const hay = foldLabel(`${view.title} ${productType} ${view.fields.solutionType ?? ""} ${view.fields.serviceType ?? ""}`);
  const productOk =
    product === "-" ? null : product.split("|").some((p) => hay.includes(foldLabel(p)));

  const askedAll = new Set([...blocking, ...first, ...optional]);
  const repeats: string[] = [];
  const has = (keys: Set<string>) => [...askedAll].filter((k) => keys.has(k));
  if (written.includes("c")) repeats.push(...has(new Set(["city", "district", "deliveryCity", "serviceCity"])).map((k) => `şehir:${k}`));
  if (written.includes("p")) repeats.push(...has(BUDGET_KEYS).map((k) => `bütçe:${k}`));
  if (written.includes("q")) repeats.push(...has(QTY_KEYS).map((k) => `adet:${k}`));
  if (written.includes("b")) repeats.push(...has(BRAND_KEYS).map((k) => `marka:${k}`));

  const missing: string[] = [];
  if (root && !noneExpected) {
    const asksBudget = [...blocking, ...first].some((k) => BUDGET_KEYS.has(k)) || Boolean(view.fields.budget);
    const asksPlace = [...blocking, ...first].some((k) => LOCATION_KEYS.has(k)) || Boolean(view.fields.city);
    if (!written.includes("p") && !asksBudget) missing.push("bütçe");
    if (!written.includes("c") && !asksPlace) missing.push("konum");
  }

  rows.push({
    id, text, expected, root, sure: view.sure, rootVerdict, title: view.title, productType,
    productOk, blocking, firstScreen: first, optional, repeats, missing,
    stateCategory: view.state.categoryId ?? "", taxonomyNode: view.state.taxonomyNodeId ?? "",
  });
}

/* ------------------------------------------------------------------ rapor */
const count = (pred: (r: Row) => boolean) => rows.filter(pred).length;
const real = rows.filter((r) => !(r.expected.length === 1 && r.expected[0] === "NONE"));
const verdicts = ["OK_SURE", "OK_ASKS", "WRONG_SURE", "WRONG_ASKS", "NO_ROOT", "NONE_OK"] as const;
console.log(`=== audit-request-understanding-v1 · ${rows.length} cümle ===`);
console.log("KÖK   " + verdicts.map((v) => `${v}=${count((r) => r.rootVerdict === v)}`).join(" · "));
const prodRows = rows.filter((r) => r.productOk !== null && (r.rootVerdict === "OK_SURE" || r.rootVerdict === "OK_ASKS"));
console.log(`ÜRÜN  doğru kökte ürün görünüyor ${prodRows.filter((r) => r.productOk).length}/${prodRows.length}`);
console.log(`TEKRAR yazılanı yine soran ${count((r) => r.repeats.length > 0)}/${rows.length}`);
console.log(`EKSİK zorunlusu sorulmayan ${count((r) => r.missing.length > 0)}/${real.length}`);

const show = (label: string, list: Row[], fmt: (r: Row) => string) => {
  if (list.length === 0) return;
  console.log(`\n--- ${label} (${list.length})`);
  for (const r of list) console.log(`  ${r.id} "${r.text}" → ${fmt(r)}`);
};
show("YANLIŞ KÖK", rows.filter((r) => r.rootVerdict.startsWith("WRONG")), (r) => `${r.root}${r.sure ? " (emin)" : " (soruyor)"} beklenen ${r.expected.join("|")}`);
show("KÖK YOK", rows.filter((r) => r.rootVerdict === "NO_ROOT"), (r) => `beklenen ${r.expected.join("|")}`);
show("DOĞRU AMA SORUYOR", rows.filter((r) => r.rootVerdict === "OK_ASKS"), (r) => r.root);
show("ÜRÜN KAYIP", prodRows.filter((r) => !r.productOk), (r) => `başlık "${r.title}" ürün "${r.productType}"`);
show("TEKRAR SORU", rows.filter((r) => r.repeats.length > 0), (r) => r.repeats.join(", "));
show("EKSİK ZORUNLU", rows.filter((r) => r.missing.length > 0), (r) => `${r.missing.join(", ")} · kök ${r.root} · engel [${r.blocking.join(",")}]`);

const jsonAt = process.argv.indexOf("--json");
if (jsonAt > 0 && process.argv[jsonAt + 1]) writeFileSync(process.argv[jsonAt + 1], JSON.stringify(rows, null, 1));
