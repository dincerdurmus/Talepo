/**
 * TEKLİF TASLAĞI SÖZLEŞMESİ.
 *
 * 2026-12-03'e kadar bu dosya taslağın KİLİTLİ ("yakında aktif") kaldığını
 * ölçüyordu. Kurucu o gün taslağı yapay zekâyla açtı ve kuralları verdi:
 * talebe madde madde cevap ve eksik olanı soran en fazla iki soru; resmi ve
 * kısa; firma düğmeye basınca yazılır; fiyat yazılmaz, fiyatı firma girer;
 * Pro dışı firmaya kilitli tanıtım; kullanım Pro'ya dahil, ayda 300.
 * Artık bu kurallar ölçülür. Tek çekirdek kuralı (FD-3) aynen kalır.
 *
 * Model çağrılmaz: sahte `fetch` modelin cevabını taklit eder.
 * Run: npx tsx scripts/verify-offer-draft-lock-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { isOfferDraftAssistantLive } from "../src/lib/offer/offer-draft-assistant";
import { composeOfferDraft, cleanOfferDraftParts, expectationSlots, writeOfferDraftWith } from "../src/server/ai/offer-draft-core";
import { callOpenAiJson, resetAiToolStateForTests } from "../src/server/ai/openai-json-core";
import { AI_MONTHLY_QUOTA, istanbulMonthStart } from "../src/server/ai/ai-quota-core";

const root = join(process.cwd(), "src");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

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

async function main() {
  console.log("\n=== OFFER DRAFT V1 ===\n");

  check("draft assistant is LIVE (kurucu, 2026-12-03)", isOfferDraftAssistantLive() === true);

  const button = read("components/panel/OfferDraftAiButton.tsx");
  const form = read("components/panel/OfferForm.tsx");
  const route = read("app/api/offer-draft/route.ts");
  const quota = read("server/ai/ai-quota.ts");
  /* Talep okuma 2026-12-03'te talep özetiyle ortak dosyaya taşındı. */
  const facts = read("server/ai/request-facts.ts");

  check(
    "the form shows the draft button and gates it by the Pro entitlement",
    form.includes("<OfferDraftAiButton") && form.includes("enabled={entitlements.features.ai_offer_assistant === true}"),
  );
  check(
    "the button writes only when pressed and sends only the request id",
    button.includes('fetch("/api/offer-draft"') && button.includes("JSON.stringify({ requestId })") && !/useEffect/u.test(button),
  );
  check(
    "a non Pro firm sees a locked teaser that links to the plans",
    button.includes('data-testid="offer-draft-ai-locked"') && button.includes('href="/panel/plan"'),
  );
  check(
    "the endpoint checks the Pro entitlement and reads the request on the server with supplier visibility",
    route.includes('requireEntitledFeature(user.id, "ai_offer_assistant")') && route.includes("readSupplierVisibleRequest(requestId)") &&
      facts.includes("isModerationHidden: false") && facts.includes("publicRequestExpiryFilter()") &&
      facts.includes('status: { in: ["PUBLISHED"'),
  );
  check(
    "the endpoint refuses the firm's own request and spends quota only after a draft",
    route.includes("found.createdById === user.id") && route.includes("if (remaining <= 0)") &&
      route.includes("aiQuotaRemaining(user.id)") &&
      route.indexOf("aiQuotaRemaining(user.id)") < route.indexOf("writeOfferDraftWith(") &&
      route.indexOf("writeOfferDraftWith(") < route.indexOf('recordAiUse(user.id, "offer_draft")'),
  );
  check(
    "the buyer's budget and contact details never reach the model",
    /HIDDEN_FIELDS = \/\^\(\?:budget\|budgetMin\|budgetMax/u.test(facts) && !/budgetMin:\s*true|budgetMax:\s*true/u.test(facts) &&
      facts.includes("buyerSentence: stripContactInfo(") && route.includes("text: found.buyerSentence"),
  );
  check("the monthly quota is 300 and counted per user", AI_MONTHLY_QUOTA === 300 && quota.includes('WHERE "userId" = ${userId}'));
  check(
    "the month starts at Istanbul midnight",
    istanbulMonthStart(new Date("2026-12-31T22:30:00Z")).toISOString() === "2026-12-31T21:00:00.000Z" &&
      istanbulMonthStart(new Date("2026-12-15T10:00:00Z")).toISOString() === "2026-11-30T21:00:00.000Z",
  );

  /* Taslak: madde madde cevap, en fazla iki soru, tutar içeren satır yok, uzun tire yok. */
  const fake = (content: Record<string, unknown>): typeof fetch =>
    (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 })) as typeof fetch;
  const draft = await writeOfferDraftWith(
    { enabled: true, apiKey: "sk-test-0123456789" },
    { title: "5000 adet karton çanta, İstanbul", text: "5000 adet karton çanta arıyorum", categoryName: "Matbaa", place: "İstanbul", quantity: "5000 adet", fields: [] },
    fake({
      opening: "Talebiniz için teşekkür ederiz — teklifimiz aşağıdadır.",
      points: ["5000 adet karton çanta üretebiliriz.", "İstanbul teslimatı yapabiliriz.", "Birim fiyatımız 4,50 TL olur."],
      questions: ["Çantaların ölçüsü nedir?", "Baskı kaç renk olacak?", "Kulp tipi nedir?"],
      closing: "Saygılarımızla.",
    }),
  );
  check(
    "a draft answers point by point, asks at most two questions and writes no price",
    draft.includes("• 5000 adet karton çanta üretebiliriz.") && draft.includes("Teklifimizi netleştirmek için:") &&
      (draft.match(/\?/gu) ?? []).length === 2 && !/TL|₺/u.test(draft) && !/[—–]/u.test(draft),
    draft,
  );
  check(
    "an empty model answer gives no draft",
    composeOfferDraft(cleanOfferDraftParts({ opening: "", points: [], questions: [], closing: "" })) === "",
  );

  /*
   * İlk canlı taslak (2026-12-03, düdüklü tencere) tek maddeydi ve hiç soru
   * sormadı: model talep açıklamasının sonundaki "teklifte beklenenler"
   * cümlesini hiç görmüyordu. Beklenenler artık modele gider; fiyat dışındaki
   * her biri firmanın dolduracağı bir madde olur; temel bilgi eksikse en az bir
   * soru sorulur. Fiyat ya da bütçe konuşan madde ve soru taslağa girmez.
   */
  let sentToModel = "";
  const capture = (async (_url: unknown, init?: RequestInit) => {
    sentToModel = String(init?.body ?? "");
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
      opening: "Talebiniz için teklifimizi sunarız.",
      points: ["1 adet düdüklü tencere sunabiliriz.", "Birim fiyat: …", "Malzeme: …"],
      questions: ["Bütçeniz nedir?", "Tencerenin kaç litre olmasını istersiniz?"],
      closing: "Saygılarımızla.",
    }) } }] }), { status: 200 });
  }) as typeof fetch;
  const slotDraft = await writeOfferDraftWith(
    { enabled: true, apiKey: "sk-test-0123456789" },
    {
      title: "Düdüklü tencere", text: "1 adet tencere", categoryName: "Ev ve Mutfak", place: "İstanbul", quantity: "1 adet",
      expectations: "Teklifte birim fiyat, malzeme ve teslim süresi ayrı ayrı belirtilmelidir.", fields: [],
    },
    capture,
  );
  check(
    "the offer expectations reach the model",
    sentToModel.includes("teklifte_beklenenler") && sentToModel.includes("malzeme ve teslim süresi"),
  );
  check(
    "expected items become fill-in points once each; price and budget talk is dropped",
    slotDraft.includes("• Malzeme: …") && slotDraft.includes("• Teslim süresi: …") && slotDraft.includes("kaç litre") &&
      (slotDraft.match(/Malzeme: …/gu) ?? []).length === 1 && !/fiyat|bütçe/iu.test(slotDraft),
    slotDraft,
  );
  /* İkinci canlı deneme: model kurala rağmen beklenen maddeleri yazmadı; başlıkları kod çıkarır. */
  const slots = expectationSlots(
    "Teklifte birim fiyat, parça/kişilik bilgisi, malzeme, teslim süresi ve varsa ambalaj koşulları ayrı ayrı belirtilmelidir.",
  );
  check(
    "expectation headings are read from the template sentence without price items",
    JSON.stringify(slots) === JSON.stringify(["Parça/kişilik bilgisi", "Malzeme", "Teslim süresi", "Ambalaj koşulları"]) &&
      JSON.stringify(expectationSlots("Teklifte birim/toplam fiyat, teslim süresi, garanti ve cihaz durumu ayrı ayrı belirtilmelidir.")) ===
        JSON.stringify(["Teslim süresi", "Garanti", "Cihaz durumu"]) &&
      expectationSlots(null).length === 0,
    JSON.stringify(slots),
  );
  const coreSource = read("server/ai/offer-draft-core.ts");
  const routeSource = read("app/api/offer-draft/route.ts");
  check(
    "the draft gets fill-in slots from code and the rules ask at least one question when a basic fact is missing",
    coreSource.includes("withExpectationSlots(cleanOfferDraftParts(raw), expectationSlots(facts.expectations))") &&
      coreSource.includes("en az bir, en fazla iki"),
  );
  check(
    "the endpoint reads the expectations from the request description",
    routeSource.includes("expectations: found.expectations") && facts.includes("expectations: editorial.expectations"),
  );

  /* Bağlantı düşerse üç denemeden sonra yoklanmaz. */
  resetAiToolStateForTests();
  let attempts = 0;
  const down = (async () => { attempts += 1; throw new Error("ECONNRESET"); }) as typeof fetch;
  for (let i = 0; i < 5; i += 1) {
    try { await callOpenAiJson({ enabled: true, apiKey: "sk-test-0123456789" }, { name: "x", system: "x", user: "x", schema: {} }, down); } catch { /* beklenen */ }
  }
  check("a dead connection is tried three times, then left alone", attempts === 3, `deneme ${attempts}`);

  /**
   * TEK INTELLIGENCE CORE (FD-3 kurucu kararı, 2026-08-31).
   *
   * Kural tabanlı eski giriş yüzeyleri korunur ve tek çekirdekten türer:
   * `@/lib/ai/offer-assistant` (generateOfferAssistantDraft). Monetization
   * sağlayıcısı kendi ikinci şablonunu/fiyat metnini KURAMAZ.
   */
  const monetizationProvider = read("server/monetization/ai-offer-assistant.ts");
  check(
    "monetization provider derives from the single core",
    monetizationProvider.includes('from "@/lib/ai/offer-assistant"') &&
      monetizationProvider.includes("generateOfferAssistantDraft"),
  );
  check(
    "monetization provider keeps no second draft template",
    !monetizationProvider.includes("Kapsam:") &&
      !monetizationProvider.includes("Gerçek AI fiyat önerisi bir sonraki fazda"),
  );

  if (fail > 0) {
    console.log(`\nFAILED ${fail} / ${pass + fail}`);
    process.exit(1);
  }
  console.log(`\nALL ${pass} PASSED`);
  assert.equal(fail, 0);
}

void main();
