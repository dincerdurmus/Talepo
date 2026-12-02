/**
 * FİRMA KURULUMU SÖZLEŞMESİ (kurucu, 2026-12-03).
 *
 * Kurucu kararları: kurulum yalnız firmanın kendi yazdığı tanıtımı okur;
 * hizmet kategorisi ve takip kelimesi önerir; öneri firma kaydet'e basınca
 * geçerli olur; yalnız Pro firmaya açıktır, aylık 300 haktan düşer; Pro
 * olmayan firma kilitli tanıtım görür.
 *
 * Model çağrılmaz: sahte `fetch` modelin cevabını taklit eder.
 * Run: npx tsx scripts/verify-company-setup-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { cleanCompanySetup, writeCompanySetupWith } from "../src/server/ai/company-setup-core";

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

const ROOTS = ["emlak", "otomotiv", "matbaa-ambalaj", "makine", "hizmetler"];

async function main() {
  console.log("\n=== COMPANY SETUP V1 ===\n");

  const cleaned = cleanCompanySetup(
    {
      kategoriler: ["matbaa-ambalaj", "matbaa-ambalaj", "kirtasiye", "hizmetler", "makine", "emlak", "otomotiv"],
      kelimeler: [
        "Kartvizit", "broşür", "kartvizit", "ürün", "hizmet", "ev", "karton çanta", "Uygun fiyat", "fiyat teklifi",
        "0532 111 22 33", "katalog — baskı", "etiket", "magnet", "afiş", "branda", "davetiye",
      ],
    },
    ROOTS,
  );
  check(
    "only categories from the list are suggested, once each, at most four",
    JSON.stringify(cleaned.categorySlugs) === JSON.stringify(["matbaa-ambalaj", "hizmetler", "makine", "emlak"]),
    JSON.stringify(cleaned.categorySlugs),
  );
  check(
    "keywords drop generic, very short, price and contact words; at most eight",
    JSON.stringify(cleaned.keywords) ===
      JSON.stringify(["kartvizit", "broşür", "karton çanta", "katalog baskı", "etiket", "magnet", "afiş", "branda"]),
    JSON.stringify(cleaned.keywords),
  );

  let sent = "";
  const capture = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { messages?: Array<{ role: string; content: string }> };
    sent = body.messages?.find((message) => message.role === "user")?.content ?? "";
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ kategoriler: ["matbaa-ambalaj"], kelimeler: ["kartvizit"] }) } }] }), { status: 200 });
  }) as typeof fetch;
  const written = await writeCompanySetupWith(
    { enabled: true, apiKey: "sk-test-0123456789" },
    {
      companyName: "Örnek Matbaa",
      description: "Ofset ve dijital baskı yapıyoruz: kartvizit, broşür, katalog.",
      categories: ROOTS.map((slug) => ({ slug, name: slug, description: null })),
    },
    capture,
  );
  check(
    "the model reads the firm's name, its description and the category list",
    sent.includes("firma_adi") && sent.includes("Ofset ve dijital baskı") && sent.includes("kategori_listesi") &&
      written.categorySlugs[0] === "matbaa-ambalaj",
  );
  let empty = false;
  try {
    await writeCompanySetupWith(
      { enabled: true, apiKey: "sk-test-0123456789" },
      { companyName: "x", description: "y".repeat(30), categories: [] },
      (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ kategoriler: ["yok"], kelimeler: ["ürün"] }) } }] }), { status: 200 })) as typeof fetch,
    );
  } catch (error) {
    empty = error instanceof Error && error.message === "empty_setup";
  }
  check("an answer with nothing usable is no suggestion", empty);

  const route = read("src/app/api/company-setup/route.ts");
  const panel = read("src/components/panel/CompanySetupAi.tsx");
  const form = read("src/components/panel/CompanyCategoriesForm.tsx");
  const page = read("src/app/panel/firma/page.tsx");

  check(
    "the endpoint is Pro and owner only and reads only the saved name and description",
    route.includes('requireEntitledFeature(user.id, "ai_offer_assistant")') && route.includes("canManageCompany(membership.role)") &&
      route.includes("select: { name: true, description: true }") && !/phone: true|email: true|taxNumber: true|address: true/u.test(route) &&
      !route.includes("request.json("),
  );
  check(
    "quota is checked before the model and spent only after a suggestion",
    route.includes("if (remaining <= 0)") && route.indexOf("aiQuotaRemaining(user.id)") > 0 &&
      route.indexOf("aiQuotaRemaining(user.id)") < route.indexOf("writeCompanySetupWith(") &&
      route.indexOf("writeCompanySetupWith(") < route.indexOf('recordAiUse(user.id, "company_setup")'),
  );
  check(
    "the endpoint saves nothing; categories and keywords are written only when the firm saves",
    !/prisma\.\w+\.(?:create|update|upsert|delete)|\$executeRaw|syncCompanyCategories/u.test(route) &&
      !panel.includes('"/api/company"') && !panel.includes("/api/monetization/alerts") &&
      form.indexOf("async function onSubmit") > 0 && form.indexOf('fetch("/api/monetization/alerts"') > form.indexOf("async function onSubmit"),
  );
  check(
    "suggested categories are added to the firm's choice, never replacing it",
    form.includes("setSlugs((current) => [...new Set([...current, ...picked])]") && !/setSlugs\(picked\)/u.test(form),
  );
  check(
    "only the keywords the firm keeps are saved, as one alert rule",
    form.includes("keywords.filter((keyword) => keyword.on)") && form.includes('action: "create", name: "Tanıtımdan takip kelimeleri"') &&
      form.includes("!alertData.alreadyExists"),
  );
  check(
    "a non Pro firm sees a locked teaser and the endpoint is not called",
    panel.includes('data-testid="company-setup-ai-locked"') && panel.includes('href="/panel/plan"') && panel.includes("if (!enabled) {") &&
      panel.indexOf("if (!enabled) {") < panel.indexOf('fetch("/api/company-setup"') &&
      page.includes("aiEnabled={entitlements.features.ai_offer_assistant === true}"),
  );

  if (fail > 0) {
    console.log(`\nFAILED ${fail} / ${pass + fail}`);
    process.exit(1);
  }
  console.log(`\nALL ${pass} PASSED`);
  assert.equal(fail, 0);
}

void main();
