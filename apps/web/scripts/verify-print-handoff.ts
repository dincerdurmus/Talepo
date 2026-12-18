import assert from "node:assert/strict";
import { printCommonFields, readPrintingHandoff, matchesPrintingHandoff, type PrintingHandoff } from "../src/lib/printing/handoff";
import { parseRequestDraft } from "../src/lib/request-composer/request-draft";

const order: PrintingHandoff = {
  text: "1.000 adet cepli dosya bastırmak istiyorum.",
  details: "Cep ayrı yapıştırılacak.",
  district: "Zeytinburnu",
  job: {
    productId: "cepli-dosya", quantity: 1000, unit: "adet", city: "İstanbul", days: 7,
    operations: ["Mat selefon", "Cep yapıştırma"], allowPartner: true,
  },
};

for (const pendingPublish of [true, false]) {
  const savedAt = Date.now();
  const saved = JSON.stringify({ v: 1, text: order.text, savedAt, pendingPublish, printingHandoff: order });
  const restored = parseRequestDraft(saved, savedAt + 100);
  assert(restored && "printingHandoff" in restored);
  assert.deepEqual(readPrintingHandoff(restored.printingHandoff), order);
}

const expected = printCommonFields(order.job);
assert.deepEqual(expected, { city: "İstanbul", quantity: "1000 adet", delivery: "7 gün" });
assert.equal(matchesPrintingHandoff(order, order.text, expected, {}), true);
assert.equal(matchesPrintingHandoff(order, order.text, expected, { lamination: "Mat selefon" }), true);
for (const patch of [{ city: "Ankara" }, { quantity: "50 adet" }, { quantity: "1000 tabaka" }, { delivery: "14 gün" }]) {
  assert.equal(matchesPrintingHandoff(order, order.text, { ...expected, ...patch }, {}), false);
}
assert.equal(matchesPrintingHandoff(order, "Afiş istiyorum", expected, {}), false);
assert.equal(matchesPrintingHandoff(order, order.text, expected, { lamination: "Yok" }), false);
assert.equal(matchesPrintingHandoff(order, order.text, expected, { productType: "kartvizit" }), false);
assert.equal(readPrintingHandoff(undefined), undefined);
for (const invalid of [null, { ...order, job: {} }, { ...order, district: 2 }, { ...order, city: "Ankara" }, { ...order, district: "Çankaya" }, { ...order, details: null }]) {
  assert.equal(readPrintingHandoff(invalid), null);
}
console.log("Printing handoff and draft round trips passed.");
