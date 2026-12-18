import assert from "node:assert/strict";
import { parseProfessionalQuote, getProfessionalQuote } from "../src/server/billing/professional-quote";
import { assertCheckoutPlan } from "../src/lib/billing/plan-mapping";
import { PROFESSIONAL_MONTHLY_USD } from "../src/lib/membership/pricing-config";

const now = Date.parse("2026-12-17T17:00:00Z");
const sample = `<Tarih_Date Tarih="17.12.2026">
  <Currency CurrencyCode="EUR"><Unit>1</Unit><ForexSelling>60.4441</ForexSelling></Currency>
  <Currency Kod="USD" CurrencyCode="USD"><Unit>1</Unit><ForexBuying>51.2131</ForexBuying>
    <ForexSelling>51.3053</ForexSelling><BanknoteSelling>51.3823</BanknoteSelling>
  </Currency>
</Tarih_Date>`;
assert.equal(PROFESSIONAL_MONTHLY_USD, 10);
assert.deepEqual(parseProfessionalQuote(sample, now), { amountKurus: 51305, date: "17.12.2026", rate: 51.3053 });
assert.equal(parseProfessionalQuote(sample.replace("51.3053", "51.3055"), now)?.amountKurus, 51306);
assert.equal(parseProfessionalQuote(sample, now + 3 * 86400000)?.amountKurus, 51305);
for (const rate of ["NaN", "-1", "", "1.34.5", "0", "51.30532"]) {
  assert.equal(parseProfessionalQuote(sample.replace("51.3053", rate), now), null);
}
for (const date of ["31.11.2026", "18.12.2026", "09.12.2026"]) {
  assert.equal(parseProfessionalQuote(sample.replace("17.12.2026", date), now), null);
}
assert.equal(parseProfessionalQuote(sample.replaceAll("USD", "EUR"), now), null);
assert.equal(parseProfessionalQuote(sample.replaceAll("ForexSelling", "BanknoteSelling"), now), null);
assert.equal(parseProfessionalQuote(sample.replaceAll("<Unit>1", "<Unit>10"), now), null);
Object.assign(process.env, { TALEPO_PAYMENT_PROVIDER: "iyzico", TALEPO_IYZICO_PLAN_PROFESSIONAL_MONTHLY: "old-try" });
assert.throws(() => assertCheckoutPlan("PROFESSIONAL"));
async function verifyOffline() {
  assert.equal(await getProfessionalQuote(async () => { throw new Error("offline"); }), null);
  assert.equal(await getProfessionalQuote(async () => new Response("unavailable", { status: 503 })), null);
  console.log("PASS TCMB USD quote, rounding, offline behavior and fixed-plan checkout guard");
}
void verifyOffline();
