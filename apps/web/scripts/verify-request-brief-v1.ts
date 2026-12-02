/**
 * TALEP ÖZETİ SÖZLEŞMESİ (kurucu, 2026-12-03).
 *
 * Kurucu kararları: özet firmaya alıcının ne istediğini, ne bilindiğini ve
 * teklif öncesi neyin sorulacağını söyler; talep başına bir kez yazılır ve
 * saklanır, bütün Pro firmalar aynı özeti görür, firmanın aylık hakkından
 * düşmez; eski "AI özeti" kutusundaki teknik satırlar kalkar, Pro dışı firmaya
 * kilitli tanıtım görünür, alıcı bu kutuyu görmez.
 *
 * Model çağrılmaz: sahte `fetch` modelin cevabını taklit eder.
 * Run: npx tsx scripts/verify-request-brief-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  cleanRequestBrief,
  parseRequestBrief,
  requestBriefFactsHash,
  serializeRequestBrief,
  writeRequestBriefWith,
  type RequestBriefFacts,
} from "../src/server/ai/request-brief-core";

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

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

const facts: RequestBriefFacts = {
  title: "Düdüklü tencere",
  buyerSentence: "Düdüklü tencere",
  description: "İstanbul içinde 1 adet tencere tedarik etmek istiyoruz.",
  categoryName: "Ev ve Mutfak",
  place: "İstanbul",
  quantity: "1 adet",
  expectations: "Teklifte birim fiyat, malzeme ve teslim süresi ayrı ayrı belirtilmelidir.",
  fields: [{ label: "Ürün türü", value: "tencere" }],
};

async function main() {
  console.log("\n=== REQUEST BRIEF V1 ===\n");

  /* İçerik: istenen, bilinenler, sorulacaklar; fiyat, bütçe ve iletişim satırı girmez. */
  const brief = cleanRequestBrief({
    istenen: "İstanbul için 1 adet düdüklü tencere — teslim isteniyor.",
    bilinenler: ["Adet: 1", "Teslim yeri: İstanbul", "Bütçe 1.000 ile 5.000 arası", "Adet: 1", "Telefon 0532 111 22 33"],
    sorulacaklar: ["Kapasite (litre)", "Malzeme tercihi", "Birim fiyat beklentisi", "Kullanım yeri", "Renk"],
  });
  check(
    "a brief says what is wanted, what is known and what to ask, without price, budget or contact lines",
    brief !== null && brief.wanted === "İstanbul için 1 adet düdüklü tencere, teslim isteniyor." &&
      JSON.stringify(brief.known) === JSON.stringify(["Adet: 1", "Teslim yeri: İstanbul"]) &&
      JSON.stringify(brief.toAsk) === JSON.stringify(["Kapasite (litre)", "Malzeme tercihi", "Kullanım yeri"]),
    JSON.stringify(brief),
  );
  check("a brief with no wanted line is no brief", cleanRequestBrief({ istenen: "", bilinenler: ["x"], sorulacaklar: [] }) === null);
  check(
    "a stored brief reads back the same",
    brief !== null && JSON.stringify(parseRequestBrief(serializeRequestBrief(brief))) === JSON.stringify(brief) &&
      parseRequestBrief("bozuk") === null,
  );

  /* Talep başına bir kez: imza aynı talepte sabit, talep düzenlenince değişir. */
  const edited = { ...facts, description: "İstanbul içinde 2 adet tencere tedarik etmek istiyoruz." };
  check(
    "the facts signature is stable for the same request and changes when the request is edited",
    requestBriefFactsHash(facts) === requestBriefFactsHash({ ...facts }) && requestBriefFactsHash(facts) !== requestBriefFactsHash(edited),
  );

  /* Modele giden: bütçe yok, beklenenler ve açıklama var. */
  let sent = "";
  const capture = (async (_url: unknown, init?: RequestInit) => {
    /* Yalnız kullanıcı mesajı: sistem kuralı "bütçe yazma" der, o sayılmaz. */
    const body = JSON.parse(String(init?.body ?? "{}")) as { messages?: Array<{ role: string; content: string }> };
    sent = body.messages?.find((message) => message.role === "user")?.content ?? "";
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
      istenen: "1 adet düdüklü tencere, İstanbul.", bilinenler: ["Adet: 1"], sorulacaklar: ["Kapasite"],
    }) } }] }), { status: 200 });
  }) as typeof fetch;
  const written = await writeRequestBriefWith({ enabled: true, apiKey: "sk-test-0123456789" }, facts, capture);
  check(
    "the model gets the description and the offer expectations",
    sent.includes("talep_aciklamasi") && sent.includes("İstanbul içinde 1 adet tencere") && sent.includes("teklifte_beklenenler") &&
      written.toAsk[0] === "Kapasite",
  );

  const reader = read("src/server/ai/request-facts.ts");
  const store = read("src/server/ai/request-brief.ts");
  const route = read("src/app/api/request-brief/route.ts");
  const card = read("src/components/panel/RequestBriefCard.tsx");
  const detail = read("src/app/panel/talepler/[id]/page.tsx");
  const offerPage = read("src/app/panel/talepler/[id]/teklif/page.tsx");
  const preview = read("src/components/panel/OfferRequestPreview.tsx");
  const buyer = read("src/app/panel/taleplerim/[id]/page.tsx");
  const list = read("src/app/panel/talepler/page.tsx");
  const migration = read("prisma/migrations/20261203120000_request_brief/migration.sql");
  const schema = read("prisma/schema.prisma");

  check(
    "the request is read on the server with supplier visibility; budget and contact never reach the model",
    reader.includes("isModerationHidden: false") && reader.includes("publicRequestExpiryFilter()") &&
      /HIDDEN_FIELDS = \/\^\(\?:budget\|budgetMin\|budgetMax/u.test(reader) && !/budgetMin:\s*true/u.test(reader) &&
      reader.includes("buyerSentence: stripContactInfo(") && reader.includes("description: stripContactInfo("),
  );
  check(
    "a stored brief that matches the request is returned without calling the model",
    store.includes('WHERE "requestId" = ${found.id}') && store.includes("stored.factsHash === factsHash") &&
      store.indexOf("stored.factsHash === factsHash") < store.indexOf("writeRequestBriefWith(") &&
      store.includes('ON CONFLICT ("requestId") DO UPDATE'),
  );
  check(
    "the endpoint is Pro only, refuses the buyer's own request and spends no monthly quota",
    route.includes('requireEntitledFeature(user.id, "ai_offer_assistant")') && route.includes("readSupplierVisibleRequest(requestId)") &&
      route.includes("found.createdById === user.id") && !route.includes("recordAiUse") && !route.includes("aiQuotaRemaining"),
  );
  check(
    "a non Pro firm sees a locked teaser and the endpoint is not called",
    card.includes('data-testid="request-brief-locked"') && card.includes('href="/panel/plan"') && card.includes("if (!enabled) {") &&
      card.indexOf("if (!enabled)") < card.indexOf('fetch("/api/request-brief"') &&
      card.indexOf("if (!enabled)") < card.indexOf("return <LiveBrief"),
  );
  check(
    "the supplier request page and the offer page show the brief, gated by Pro, not to the buyer",
    detail.includes("<RequestBriefCard") && detail.includes("!isRequestOwner ? (") &&
      detail.includes("enabled={entitlements.features.ai_offer_assistant === true}") &&
      preview.includes("<RequestBriefCard requestId={requestId} enabled={briefEnabled} />") &&
      offerPage.includes("briefEnabled={entitlements.features.ai_offer_assistant === true}"),
  );
  check(
    "the old technical summary lines and the AI quality badge are gone from every page",
    !detail.includes("request.aiSummary") && !detail.includes('label="AI güven"') && !preview.includes("aiSummary") &&
      !offerPage.includes("aiSummary") && !buyer.includes("request.aiSummary") && !buyer.includes("Kalite puanı") &&
      !list.includes("aiSummary") && !detail.includes("AI kalite") && !buyer.includes("AI kalite"),
  );
  check(
    "the brief table adds only a new table, follows the request and is closed to the data API",
    migration.includes('CREATE TABLE "RequestBrief"') && migration.includes('REFERENCES "Request"("id") ON DELETE CASCADE') &&
      migration.includes('ALTER TABLE "RequestBrief" ENABLE ROW LEVEL SECURITY') &&
      migration.includes('REVOKE ALL ON TABLE "RequestBrief" FROM anon, authenticated') &&
      !/^\s*(?:DROP|UPDATE|DELETE|INSERT)\b|ALTER TABLE "Request"\s/mu.test(migration) &&
      schema.includes("model RequestBrief {") && schema.includes("brief              RequestBrief?"),
  );

  if (fail > 0) {
    console.log(`\nFAILED ${fail} / ${pass + fail}`);
    process.exit(1);
  }
  console.log(`\nALL ${pass} PASSED`);
  assert.equal(fail, 0);
}

void main();
