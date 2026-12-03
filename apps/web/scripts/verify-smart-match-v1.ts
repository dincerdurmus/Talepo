/**
 * AKILLI EŞLEŞTİRME SÖZLEŞMESİ (kurucu, 2026-12-03).
 *
 * Kurucu kararları: akıllı eşleştirme yalnız sıralar, hiçbir talebi gizlemez;
 * Talepler sayfasındaki "Size uygun" sekmesinde çalışır; uyum firma ve talep
 * başına bir kez hesaplanıp saklanır, aylık haktan düşmez, firma tanıtımını
 * değiştirirse yeniden hesaplanır; güçlü uyumda kartta kısa neden yazar.
 *
 * Model çağrılmaz: sahte `fetch` modelin cevabını taklit eder.
 * Run: npx tsx scripts/verify-smart-match-v1.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  canRankWith,
  cleanFits,
  fitProfileHash,
  fitRequestHash,
  orderBySmartFit,
  writeFitsWith,
  type FitProfile,
} from "../src/server/ai/smart-match-core";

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

const profile: FitProfile = {
  companyName: "Örnek Matbaa",
  description: "Ofset ve dijital baskı: kartvizit, broşür, katalog.",
  categoryNames: ["Matbaa ve Ambalaj"],
  keywords: ["kartvizit"],
  city: "İstanbul",
};

async function main() {
  console.log("\n=== SMART MATCH V1 ===\n");

  /* Yalnız sıralar: hiçbir satır düşmez, puanı olmayanlar eski sırasıyla arkada kalır. */
  const rows = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }];
  const fits = new Map([
    ["c", { score: 90, reason: "x" }],
    ["a", { score: 20, reason: "" }],
    ["e", { score: 90, reason: "y" }],
  ]);
  const ordered = orderBySmartFit(rows, fits).map((row) => row.id).join("");
  check("ranking keeps every request and only changes the order", ordered === "ceabd", ordered);

  /* Model cevabı: numara dışı, tekrar eden, puansız öğe girmez; puan 0..100; fiyat ve iletişim nedeni silinir. */
  const cleaned = cleanFits(
    {
      sonuclar: [
        { no: 1, puan: 140, neden: "Tanıtımınızdaki kartvizit baskısıyla örtüşüyor — doğrudan." },
        { no: 1, puan: 10, neden: "tekrar" },
        { no: 2, puan: -5, neden: "Bütçesi size uygun." },
        { no: 3, puan: 55.6, neden: "Bilgi için 0532 111 22 33" },
        { no: 9, puan: 80, neden: "uydurma numara" },
        { no: 4, neden: "puansız" },
      ],
    },
    4,
  );
  check(
    "only numbered answers count, scores stay in 0..100, price and contact reasons are dropped",
    cleaned.size === 3 && cleaned.get(1)?.score === 100 && cleaned.get(1)?.reason === "Tanıtımınızdaki kartvizit baskısıyla örtüşüyor, doğrudan." &&
      cleaned.get(2)?.score === 0 && cleaned.get(2)?.reason === "" && cleaned.get(3)?.score === 56 && cleaned.get(3)?.reason === "" &&
      !cleaned.has(4) && !cleaned.has(9),
    JSON.stringify([...cleaned]),
  );

  /* Bir kez hesaplanır: imzalar sabit; tanıtım ya da talep değişince değişir. */
  check(
    "the profile and request signatures change only when the firm or the request text changes",
    fitProfileHash(profile) === fitProfileHash({ ...profile }) &&
      fitProfileHash(profile) !== fitProfileHash({ ...profile, description: profile.description + " Etiket." }) &&
      fitRequestHash({ title: "a", description: "b" }) === fitRequestHash({ title: "a", description: "b" }) &&
      fitRequestHash({ title: "a", description: "b" }) !== fitRequestHash({ title: "a", description: "c" }),
  );
  check(
    "a firm with no description and no alert words is not ranked",
    !canRankWith({ ...profile, description: "", keywords: [] }) && canRankWith(profile),
  );

  let sent = "";
  const capture = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { messages?: Array<{ role: string; content: string }> };
    sent = body.messages?.find((message) => message.role === "user")?.content ?? "";
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ sonuclar: [{ no: 1, puan: 80, neden: "Uyumlu." }] }) } }] }), { status: 200 });
  }) as typeof fetch;
  const written = await writeFitsWith(
    { enabled: true, apiKey: "sk-test-0123456789" },
    profile,
    [{ title: "500 kartvizit", sentence: "500 adet kartvizit bastırmak istiyorum", categoryName: "Matbaa ve Ambalaj", city: "İstanbul" }],
    capture,
  );
  check(
    "the model gets numbered requests and the firm's text, never request ids or budgets",
    sent.includes('"no":1') && sent.includes("tanitim") && sent.includes("takip_kelimeleri") && !/"id"|butce|bütçe|budget/iu.test(sent) &&
      written.get(1)?.score === 80,
  );

  const store = read("src/server/ai/smart-match.ts");
  const route = read("src/app/api/smart-match/route.ts");
  const page = read("src/app/panel/talepler/page.tsx");
  const card = read("src/components/panel/ExploreRequestCard.tsx");
  const trigger = read("src/components/panel/SmartMatchRefresher.tsx");
  const migration = read("prisma/migrations/20261203150000_company_request_fit/migration.sql");

  check(
    "a stored fit is used only while the firm profile and the request text are unchanged",
    store.includes("hit.profileHash === profileHash && hit.requestHash === fitRequestHash(row)") &&
      store.includes("readFreshFits(owner, loaded.profileHash, rows)") &&
      store.indexOf("readFreshFits(owner, loaded.profileHash, rows)") < store.indexOf("writeFitsWith("),
  );
  check(
    "fits are computed only for requests the firm can see, never its own, and spend no quota",
    store.includes("...supplierVisibleRequestWhere()") && store.includes("createdById: { not: viewerUserId }") &&
      store.includes("{ companyId: { not: owner.id } }") && !store.includes("recordAiUse") && !route.includes("recordAiUse") &&
      !route.includes("aiQuotaRemaining") && route.includes('requireEntitledFeature(user.id, "smart_matching")'),
  );
  check(
    "the firm profile reads its description, categories, alert words and city; not phone, e-mail, tax or address",
    store.includes("description: true") && store.includes("alertRules:") && !/phone: true|email: true|taxNumber: true|address: true/u.test(store) &&
      store.includes("description: stripContactInfo("),
  );
  check(
    "only the Size uygun tab is reordered, by order only, and a reason shows only on strong fits",
    page.includes('hasSmartMatching && tab === "matched"') && page.includes("requests = orderBySmartFit(requests, fits)") &&
      !/requests = requests\.filter\([^)]*fits/u.test(page) && page.includes("fit.score >= SMART_MATCH_REASON_FROM && fit.reason") &&
      page.includes("fitReason={smartFitReasons.get(request.id) ?? null}") && card.includes('data-testid="smart-fit-reason"'),
  );
  check(
    "the page only reads fits; the browser asks once and refreshes only when something was written",
    !page.includes("computeMissingFits") && trigger.includes('fetch("/api/smart-match"') &&
      trigger.includes("(value.computed ?? 0) > 0) router.refresh()"),
  );
  check(
    "the fit table adds only a new table, follows the firm and the request, and is closed to the data API",
    migration.includes('CREATE TABLE "CompanyRequestFit"') && migration.includes('REFERENCES "Company"("id") ON DELETE CASCADE') &&
      migration.includes('REFERENCES "Request"("id") ON DELETE CASCADE') &&
      migration.includes('REVOKE ALL ON TABLE "CompanyRequestFit" FROM anon, authenticated') &&
      migration.includes('ALTER TABLE "CompanyRequestFit" ENABLE ROW LEVEL SECURITY') &&
      !/^\s*(?:DROP|UPDATE|DELETE|INSERT)\b|ALTER TABLE "(?:Company|Request)"\s/mu.test(migration),
  );

  if (fail > 0) {
    console.log(`\nFAILED ${fail} / ${pass + fail}`);
    process.exit(1);
  }
  console.log(`\nALL ${pass} PASSED`);
  assert.equal(fail, 0);
}

void main();
