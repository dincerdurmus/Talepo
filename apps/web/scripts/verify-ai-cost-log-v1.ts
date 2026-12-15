/**
 * YAPAY ZEKÂ MALİYET KAYDI SÖZLEŞMESİ (kurucu, 2026-12-03: "bu maliyet
 * hesaplarını benim görebileceğim admin panelinde bir yer olabilir mi").
 *
 * Her OpenAI çağrısı araç, model, token sayıları, başarı ve süreyle kayda
 * geçer; içerik tutulmaz; kayıt düşse de çağrı bozulmaz; admin panelindeki
 * ekran fiyat tablosuyla tahmini dolar maliyeti gösterir ve yalnız yetkili ve
 * MFA'lı yöneticiye açılır. Model çağrılmaz: sahte `fetch` kullanılır.
 *
 * Run: npx tsx scripts/verify-ai-cost-log-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { estimateAiCost, aiFeatureLabel } from "../src/lib/ai/ai-prices";
import { callOpenAiJson, resetAiToolStateForTests } from "../src/server/ai/openai-json-core";
import { setAiUsageSink, type AiUsageEvent } from "../src/server/ai/usage-sink";
import { readRequestRouteWith, resetAiRouteStateForTests } from "../src/server/request-understanding/ai-route-core";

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

const usage = { prompt_tokens: 1_200, completion_tokens: 300, prompt_tokens_details: { cached_tokens: 200 }, completion_tokens_details: { reasoning_tokens: 100 } };
const answer = (content: unknown) =>
  (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }], usage }), { status: 200 })) as typeof fetch;
const config = { enabled: true, apiKey: "sk-test-0123456789" };

async function main() {
  console.log("\n=== AI COST LOG V1 ===\n");
  const events: AiUsageEvent[] = [];
  setAiUsageSink((event) => events.push(event));

  resetAiToolStateForTests();
  await callOpenAiJson(config, { name: "talepo_offer_draft", system: "s", user: "u", schema: { type: "object" } }, answer({ a: 1 }));
  const first = events.at(-1);
  check(
    "a successful call records the tool, model and token counts",
    first?.feature === "talepo_offer_draft" && first.model === "gpt-6-luna" && first.inputTokens === 1_200 &&
      first.cachedTokens === 200 && first.outputTokens === 300 && first.reasoningTokens === 100 && first.ok === true,
    JSON.stringify(first),
  );

  const before = events.length;
  await callOpenAiJson(config, { name: "talepo_request_brief", system: "s", user: "u", schema: {} }, (async () => new Response("x", { status: 500 })) as typeof fetch).catch(() => null);
  const failed = events.at(-1);
  check("a failed call is recorded as failed with no tokens", events.length === before + 1 && failed?.ok === false && failed.inputTokens === 0);

  resetAiRouteStateForTests();
  await readRequestRouteWith(config, "kiralık ev arıyorum", answer({ category_id: "real-estate", request_kind: "property", product: "kiralık ev", confidence: "high", reason: "konut" }));
  check("the category reader records its calls too", events.at(-1)?.feature === "talepo_route" && events.at(-1)?.ok === true);

  setAiUsageSink(() => {
    throw new Error("kayıt düştü");
  });
  resetAiToolStateForTests();
  const still = await callOpenAiJson(config, { name: "talepo_company_setup", system: "s", user: "u", schema: {} }, answer({ b: 2 })).catch(() => null);
  check("a broken log never breaks the call", still !== null && (still as Record<string, unknown>).b === 2);
  setAiUsageSink(null);

  const cost = estimateAiCost("gpt-6-luna", { inputTokens: 1_000_000, cachedTokens: 200_000, outputTokens: 500_000 });
  check(
    "cost uses the published price and the cheaper cached input; an unknown model has no cost",
    cost !== null && Math.abs(cost - 0.332) < 1e-9 && estimateAiCost("baska-model", { inputTokens: 1, cachedTokens: 0, outputTokens: 1 }) === null,
    String(cost),
  );
  check(
    "tools show by name on the cost screen",
    aiFeatureLabel("talepo_route") === "Kategori okuma" && aiFeatureLabel("talepo_offer_draft") === "Teklif taslağı" &&
      aiFeatureLabel("luna_extract") === "Talep asistanı (extract)",
  );

  const sink = read("src/server/ai/usage-sink.ts");
  const log = read("src/server/ai/usage-log.ts");
  const engine = read("src/server/request-understanding/engine/client.ts");
  const engineServer = read("src/server/request-understanding/engine/server.ts");
  const image = read("src/server/message/moderate-message-image.ts");
  /* Görsel denetimi doğrulayıcılarda doğrudan yüklenir; sunucuya özel kayıt modülü mesaj ucundan bağlanır. */
  const messageRoute = read("src/app/api/conversations/[id]/messages/route.ts");
  const page = read("src/app/admin/yapay-zeka/page.tsx");
  const nav = read("src/lib/admin-navigation.ts");
  const migration = read("prisma/migrations/20261203220000_ai_call_log/migration.sql");

  check(
    "only the tool, model, counts, result and time are stored; no person, sentence or answer",
    log.includes('INSERT INTO "AiCallLog" ("id", "feature", "model", "inputTokens", "cachedTokens", "outputTokens", "reasoningTokens", "ok", "durationMs", "createdAt")') &&
      !/userId|text|content|prompt/u.test(sink.slice(sink.indexOf("export type AiUsageEvent"), sink.indexOf("};", sink.indexOf("export type AiUsageEvent")))) &&
      log.includes(".catch(() => {})"),
  );
  check(
    "every place that talks to the model records its calls",
    engine.includes("feature: `luna_${stage}`") && engine.includes("ok: false") && engineServer.includes('import "@/server/ai/usage-log"') &&
      image.includes('feature: "message_image_check"') && !image.includes('import "@/server/ai/usage-log"') &&
      messageRoute.includes('import "@/server/ai/usage-log"'),
  );
  const access = page.indexOf('await requirePlatformAdmin("analytics.view")');
  const session = page.indexOf("if (!verifyMfaSession(");
  const readCosts = page.indexOf("await readAiCostSummary()");
  check(
    "the cost screen enforces analytics permission and MFA before reading costs",
    access >= 0 && session > access && readCosts > session &&
      !/skipMfa\s*:\s*true/u.test(page) &&
      page.slice(access, session).includes('error.mfaRequired) redirect("/admin")') &&
      page.slice(session, readCosts).includes("ADMIN_MFA_COOKIE)?.value, admin.id)) notFound()"),
  );
  check(
    "the admin menu requires the same permission as the cost screen",
    /href: "\/admin\/yapay-zeka", label: "Yapay zekâ maliyeti"[^}]*permission: "analytics.view"/u.test(nav),
  );
  check(
    "the log table adds only a new table and is closed to the data API",
    migration.includes('CREATE TABLE "AiCallLog"') && migration.includes('ALTER TABLE "AiCallLog" ENABLE ROW LEVEL SECURITY') &&
      migration.includes('REVOKE ALL ON TABLE "AiCallLog" FROM anon, authenticated') &&
      !/^\s*(?:DROP|UPDATE|DELETE|INSERT)\b|ALTER TABLE "(?!AiCallLog")/mu.test(migration),
  );

  if (fail > 0) {
    console.log(`\nFAILED ${fail} / ${pass + fail}`);
    process.exit(1);
  }
  console.log(`\nALL ${pass} PASSED`);
  assert.equal(fail, 0);
}

void main();
