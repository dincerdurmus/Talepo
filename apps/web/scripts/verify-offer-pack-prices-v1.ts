import assert from "node:assert/strict";
import { usdLabel, usdToKurus } from "../src/lib/billing/usd-try";
import { OFFER_CREDIT_PACKS, isOfferPackId } from "../src/lib/membership/plans";
import { confirmedOfferPackPrice } from "../src/server/billing/offer-pack-quote";
import { istanbulMonthStart } from "../src/lib/membership/month";

function bulletin(rate: string) {
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10).split("-").reverse().join(".");
  return async () => new Response(`<Tarih_Date Tarih="${today}"><Currency CurrencyCode="USD">
    <Unit>1</Unit><ForexBuying>50.2334</ForexBuying><ForexSelling>${rate}</ForexSelling>
    </Currency></Tarih_Date>`);
}

async function verify() {
  assert.deepEqual(Object.values(OFFER_CREDIT_PACKS).map(p => [p.credits, p.priceUsd]), [[5, 2], [10, 3.5], [25, 7]]);
  assert.equal(usdLabel(3.5), "3,50 USD");
  assert.equal(usdLabel(7), "7 USD");
  assert.equal(usdToKurus(7, 51.305), 35914);
  assert.equal(istanbulMonthStart(new Date("2026-12-31T21:00:00Z")).toISOString(), "2026-12-31T21:00:00.000Z");
  for (const rate of [0, -1, NaN, Infinity, 51.30536]) assert.throws(() => usdToKurus(2, rate));
  for (const [id, oldAmount, newAmount] of [["PACK_5", 10261, 11000], ["PACK_10", 17957, 19250], ["PACK_25", 35914, 38500]] as const) {
    const { pack, price } = await confirmedOfferPackPrice(id, oldAmount, bulletin("51.3053"));
    assert.equal(usdToKurus(pack.priceUsd, 51.3053), oldAmount);
    assert.equal(price, (oldAmount / 100).toFixed(2));
    await assert.rejects(confirmedOfferPackPrice(id, oldAmount, bulletin("55")), { status: 409 });
    await assert.rejects(confirmedOfferPackPrice(id, undefined, bulletin("55")), { status: 409 });
    assert.equal((await confirmedOfferPackPrice(id, newAmount, bulletin("55"))).price, (newAmount / 100).toFixed(2));
  }
  for (const id of ["PACK_100", "maira_400", "__proto__", "toString"]) {
    assert.equal(isOfferPackId(id), false);
    await assert.rejects(confirmedOfferPackPrice(id, 100, bulletin("55")), { status: 400 });
  }
  await assert.rejects(confirmedOfferPackPrice("PACK_5", 100, async () => { throw new Error("offline"); }), { status: 503 });
  await assert.rejects(confirmedOfferPackPrice("PACK_5", 100, bulletin("0.0006")), { status: 503 });
  console.log("PASS offer prices, TCMB updates, kuruş rounding, amount confirmation, missing rate and invalid packages");
}
void verify();
