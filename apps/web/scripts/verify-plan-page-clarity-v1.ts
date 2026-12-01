/**
 * PLAN SAYFASI MÜŞTERİ DİLİYLE KONUŞUR (kurucu, 2026-12-01).
 *
 * Kurucu canlı sayfadan iki ekran görüntüsüyle bildirdi: Profesyonel
 * kutularındaki 01-04 numaraları kalksın, plan kartları ve ödeme satırı
 * toparlansın. Ölçülen kusurlar:
 *   - Dört yetenek kutusu sıra numarası taşıyordu; bir sıra değiller.
 *   - Kartta aynı cümle üç kez yazıyordu (açıklama, slogan, liste), koltuk
 *     notu iki kez geçiyordu.
 *   - Aktif plan, tıklanamayan gri bir düğmeydi; Profesyonel düğmesi ödeme
 *     kapalıyken yalnız fiyat yazan soluk bir düğmeydi ve nedenini söylemiyordu.
 *   - Sayfanın altında müşteriye "PAYMENT_PROVIDER_REQUIRED", "webhook",
 *     "ALLOW_MOCK_BILLING" yazıyordu.
 *
 * Kaynak metin kontrolüdür: bileşen tarayıcı olmadan çizilemiyor. Görünüm
 * yayından sonra canlı sayfada ayrıca denenir.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: unknown, detail = "") {
  if (ok) passed++;
  else failures.push(detail ? `${name}: ${detail}` : name);
}

const source = readFileSync(path.join(__dirname, "..", "src", "components", "panel", "PlanManager.tsx"), "utf8");
/* Yorumlar müşteriye görünmez; kontrol yalnız ekrana çıkan metne bakar. */
const shown = source
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

check("P1 the four capability boxes carry no order number", !/0\{index \+ 1\}/.test(shown));
const jargon = ["PAYMENT_PROVIDER_REQUIRED", "ALLOW_MOCK_BILLING", "ALLOW_MOCK_UPGRADE", "webhook", "checkout 402", "Browser success", "authority değildir", "manipülasyonu"]
  .filter((word) => shown.includes(word));
check("P2 no developer wording reaches the customer", jargon.length === 0, jargon.join(", "));
check("P3 the card says each thing once", !shown.includes("{plan.description}") && !shown.includes("Teklif kotası:") &&
  (shown.match(/PUBLIC_PLAN_TAGLINES\[toPublicPlanId\(plan\.id\)\]/g) ?? []).length === 1 &&
  (shown.match(/\{PROFESSIONAL_WORKSPACE_NOTE\}/g) ?? []).length === 1);
check("P4 the current plan is a status line, not a dead button",
  /isCurrent \? \(\s*<p\s+data-testid="plan-card-current"/.test(shown) && !/Aktif plan\s*<Check/.test(shown));
check("P5 a closed button says why", shown.includes("function planBlockedReason") &&
  shown.includes("Ödeme henüz açılmadı") && /\{planBlockedReason\(plan\.id\)\}/.test(shown));
check("P6 the button says what it does, not only the price",
  shown.includes("return `${plan.label}'e geç`;") && !/return `₺\$\{plan\.priceTry\.toLocaleString\("tr-TR"\)\}\/ay`;/.test(shown));
check("P7 cards are equal height with the bottom row aligned",
  shown.includes("relative flex flex-col overflow-hidden rounded-[1.35rem]") && shown.includes('className="mt-auto pt-6"'));
/* Başka doğrulayıcıların dayandığı satırlar yerinde. */
check("P8 pending payment still tells the person it is being verified", shown.includes("Ödemeniz doğrulanıyor"));
check("P9 the billing gate is untouched", shown.includes("if (!canMutateBilling) return false") && shown.includes('planId === "PREMIUM" || planId === "CORPORATE"'));

if (failures.length) {
  console.error(`verify-plan-page-clarity-v1: ${passed} passed / ${failures.length} failed`);
  for (const f of failures) console.error(`  FAIL ${f}`);
  process.exit(1);
}
console.log(`verify-plan-page-clarity-v1: ${passed} passed / 0 failed`);
