/**
 * KURAL MOTORU + YAPAY ZEKÂ KATEGORİ KARARI VE ÖĞRENME SÖZLEŞMESİ
 * (kurucu, 2026-12-03).
 *
 * 438 taze cümlelik ölçümden sonra onaylanan kural: kural emin ise kural
 * geçerli; ikisi aynı kökü söylerse emin; yapay zekâ çok eminse onun kökü
 * "doğru mu?" diye ilk seçenek; daha az eminse aday. Sunucu "ikisi aynı"
 * iddiasını imzayla doğrular. Kişinin seçtiği yapay zekâ kökü öğrenme
 * listesine aday olur; admin onaylamadan hiçbir şey değişmez; onaylı ürün
 * adı geçen talep yapay zekâya sorulmadan emin o köke gider.
 *
 * Model çağrılmaz. Run: npx tsx scripts/verify-ai-category-learning-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { homeRequestSummary } from "../src/components/home/home-request-summary";
import { registerRuntimeCategories } from "../src/lib/request-category-engine";
import { aiRouteForPublish, decideCategoryWithAi, type AiRouteReading } from "../src/lib/request-composer/v2/ai-category-decision";
import { isPublishedCategoryBacked, requestPublishDisposition } from "../src/lib/request-understanding/publish-disposition";
import { isLearnablePhrase, matchLearnedRoute, normalizeLearnedPhrase, setLearnedRoutes } from "../src/lib/request-understanding/learned-routes";
import { understandRequest } from "../src/lib/request-understanding/understand-request";
import { signRouteProduct, signRouteVerdict, verifyRouteProduct, verifyRouteVerdict } from "../src/server/request-understanding/ai-route-core";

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

const reading = (text: string, categoryId: string | null, confidence: AiRouteReading["confidence"]): AiRouteReading => ({
  text,
  categoryId,
  confidence,
  product: "x",
  signature: "s".repeat(32),
  productSignature: null,
});

console.log("\n=== AI CATEGORY LEARNING V1 ===\n");

/* 1. Karar kuralı. */
const text = "oto döşeme deri koltuk kaplama";
check(
  "a sure rule engine wins and the AI is not consulted",
  decideCategoryWithAi({ ruleCategoryId: "services", ruleConfident: true, reading: reading(text, "automotive", "high"), currentText: text }).kind === "none",
);
check(
  "the same root from both is an agreement",
  JSON.stringify(decideCategoryWithAi({ ruleCategoryId: "furniture", ruleConfident: false, reading: reading(text, "furniture", "low"), currentText: text })) ===
    JSON.stringify({ kind: "agree", categoryId: "furniture" }),
);
check(
  "a highly sure AI root is proposed first, a less sure one is only a candidate",
  decideCategoryWithAi({ ruleCategoryId: "services", ruleConfident: false, reading: reading(text, "automotive", "high"), currentText: text }).kind === "propose" &&
    decideCategoryWithAi({ ruleCategoryId: "services", ruleConfident: false, reading: reading(text, "automotive", "medium"), currentText: text }).kind === "candidate" &&
    decideCategoryWithAi({ ruleCategoryId: "services", ruleConfident: false, reading: reading(text, null, "high"), currentText: text }).kind === "none",
);
check(
  "a reading of another sentence is never used",
  decideCategoryWithAi({ ruleCategoryId: "furniture", ruleConfident: false, reading: reading("tv sehpası", "furniture", "high"), currentText: text }).kind === "none" &&
    aiRouteForPublish(reading("tv sehpası", "furniture", "high"), text) === undefined &&
    aiRouteForPublish(reading(" Oto  döşeme deri koltuk kaplama ", "automotive", "high"), text)?.categoryId === "automotive",
);

/* 2. İmza ve yayın kuralı. */
process.env.NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET || "ci-only-not-a-real-secret-0123456789";
const signature = signRouteVerdict(text, "automotive");
const productSignature = signRouteProduct(text, "automotive", "oto döşeme");
check(
  "the AI root and product are signed to the sentence; neither moves to another root or name",
  verifyRouteVerdict(text, "automotive", signature) && !verifyRouteVerdict(text, "services", signature) &&
    verifyRouteProduct(text, "automotive", "Oto döşeme", productSignature) && !verifyRouteProduct(text, "automotive", "kanepe", productSignature),
);
const unsure = { value: "furniture", status: "TENTATIVE" };
check(
  "an unsure root is backed only by the person's choice or a verified agreement on the same root",
  !isPublishedCategoryBacked({ categoryDecision: unsure, publishedCategoryId: "furniture" }) &&
    isPublishedCategoryBacked({ categoryDecision: unsure, publishedCategoryId: "furniture", categoryAgreedByAi: true }) &&
    !isPublishedCategoryBacked({ categoryDecision: unsure, publishedCategoryId: "services", categoryAgreedByAi: true }),
);
check(
  "an agreement never opens a blocked scope",
  requestPublishDisposition({ requestScope: "UNSUPPORTED_PHARMACY", categoryDecision: unsure, publishedCategoryId: "furniture", categoryAgreedByAi: true }).decision === "BLOCK",
);

/* 3. Öğrenilen kalıp. */
check(
  "only short real product names are learnable",
  isLearnablePhrase("oto döşeme") && !isLearnablePhrase("ev") && !isLearnablePhrase("çok uzun bir ürün adı olur mu") &&
    normalizeLearnedPhrase("  Oto-Döşeme ") === "oto döşeme",
);
/*
 * Test için geçici öğrenme örneği. Araç belirtilmeyen kaplama talebi
 * Hizmetler'de başlar, kayıtlı eşleme ve kullanıcı kararı ayrı sınanır.
 */
const sample = "deri koltuk kaplama";
setLearnedRoutes([]);
const before = understandRequest({ rawInput: sample }).category;
setLearnedRoutes([{ phrase: "deri koltuk kaplama", categoryId: "automotive" }]);
const after = understandRequest({ rawInput: sample }).category;
const chosen = understandRequest({ rawInput: sample, structured: { categoryId: "services" } }).category;
check(
  "an approved phrase routes the same kind of request with certainty, even over a sure rule",
  before.value === "services" && before.status === "CONFIDENT" && after.value === "automotive" && after.status === "CONFIDENT" &&
    (after.evidence ?? []).some((item) => item.startsWith("learned-route:")) && after.alternatives?.[0]?.value === "services",
  `${before.value}/${before.status} → ${after.value}/${after.status}`,
);
check("the person's own category stays above a learned phrase", chosen.value === "services", String(chosen.value));
setLearnedRoutes([{ phrase: "oto döşeme", categoryId: "automotive" }]);
check(
  "a phrase does not match inside another word but allows a suffix",
  matchLearnedRoute("otodöşemeci") === null && matchLearnedRoute("foto döşeme albümü") === null && matchLearnedRoute("aracıma oto döşemesi yaptıracağım")?.categoryId === "automotive",
);
setLearnedRoutes([{ phrase: "dikiş makinesi", categoryId: "machinery" }]);
const alwaysAsk = understandRequest({ rawInput: "sanayi tipi düz dikiş makinesi" }).category;
check("the founder's always-ask names still ask after learning", alwaysAsk.status !== "CONFIDENT", `${alwaysAsk.value}/${alwaysAsk.status}`);
setLearnedRoutes([]);
check(
  "with an empty list the engine is unchanged",
  JSON.stringify(understandRequest({ rawInput: sample }).category) === JSON.stringify(before),
);

registerRuntimeCategories([{ slug: "dugun-hediyeleri", name: "Düğün Hediyeleri" }]);
setLearnedRoutes([{ phrase: "nikah şekeri", categoryId: "dugun-hediyeleri" }]);
check(
  "approved wedding favors use an active custom root in the composer and home preview",
  ["Nikâh şekeri", "Nikah şekeri", "nikah sekeri", "İstanbul için 500 adet isim baskılı nikah şekeri istiyorum."].every(
    rawInput => understandRequest({ rawInput }).category.value === "dugun-hediyeleri" &&
      homeRequestSummary(rawInput).rows.some(([key, value]) => key === "Kategori" && value === "Düğün Hediyeleri"),
  ),
);
check(
  "a wedding favor rule cannot hijack orders for boxes or labels",
  ["Nikâh şekeri kutusu", "Nikah şekeri için etiket"].every(
    rawInput => understandRequest({ rawInput }).category.value === "printing",
  ),
);
setLearnedRoutes([]);
registerRuntimeCategories([]);
check("undo removes the learned route", matchLearnedRoute("Nikâh şekeri") === null);

/* 4. Sunucu, sayfa ve admin. */
const schema = read("src/server/request/request-schema.ts");
const create = read("src/server/request/create-request.ts");
const store = read("src/server/request-understanding/learned-routes-store.ts");
const page = read("src/app/talep/page.tsx");
const adminApi = read("src/app/api/admin/learned-routes/route.ts");
const adminPage = read("src/app/admin/ogrenme/page.tsx");
const publicApi = read("src/app/api/learned-routes/route.ts");
const route = read("src/app/api/request-route/route.ts");
const migration = read("prisma/migrations/20261203230000_learned_route/migration.sql");

check(
  "the server accepts an agreement only with a valid signature on the same root as its own reading",
  schema.includes("verifyRouteVerdict(aiRouteText, aiRoute.categoryId, aiRoute.signature)") &&
    schema.includes("aiRoute.categoryId === understood.category.value &&") && schema.includes("aiRoute.categoryId === categorySlug,"),
);
check(
  "a learning candidate needs a signed product, the AI root as the published root and an unsure engine; blocked requests teach nothing",
  schema.includes("verifyRouteProduct(aiRouteText, aiRoute.categoryId, aiRoute.product, aiRoute.productSignature)") &&
    schema.includes('disposition.decision !== "BLOCK"') && schema.includes("categorySlug === aiRoute.categoryId") &&
    schema.includes('!(understood.category.status === "CONFIDENT" && understood.category.value === aiRoute.categoryId)') &&
    schema.includes("example: stripContactInfo(scopeText)"),
);
check(
  "candidates are written as pending and only approved phrases are loaded into the engine",
  store.includes("VALUES (${randomUUID()}::uuid, ${input.phrase}, ${input.categoryId}, 'PENDING'") &&
    store.includes(`WHERE "status" = 'ACTIVE'`) && create.includes("recordLearningCandidate(input.aiLearning)") &&
    create.indexOf("recordLearningCandidate") > create.indexOf('log.info("request.publish.completed"'),
);
check(
  "the talep page asks the AI only while the rule engine is unsure and the person has not chosen, and sends the signed reading",
  page.includes("!hybrid.isSyncing && !schemaCategory.confident && !categoryLockedByUser && !categoryUserChoice") &&
    page.includes("aiRoute: aiRouteForPublish(aiRouteReading, rawInputForPublish)") &&
    page.includes('categoryId: aiCategoryDecision.kind === "propose" ? aiCategoryDecision.categoryId : activeCategoryId') &&
    page.includes('fetch("/api/learned-routes")'),
);
check(
  "decisions need category admin rights with MFA; the public list shows only approved names and roots",
  adminApi.includes('requirePlatformAdmin("categories.manage")') && adminPage.includes("verifyMfaSession(") &&
    publicApi.includes("routes.map((route) => ({ phrase: route.phrase, categoryId: route.categoryId }))") &&
    route.includes("productSignature: verdict.categoryId && verdict.product ? signRouteProduct("),
);
check(
  "the learning table adds only a new table and is closed to the data API",
  migration.includes('CREATE TABLE "LearnedRoute"') && migration.includes('ALTER TABLE "LearnedRoute" ENABLE ROW LEVEL SECURITY') &&
    migration.includes('REVOKE ALL ON TABLE "LearnedRoute" FROM anon, authenticated') &&
    !/^\s*(?:DROP|UPDATE|DELETE|INSERT)\b|ALTER TABLE "(?!LearnedRoute")/mu.test(migration),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
