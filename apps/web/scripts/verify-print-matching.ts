// Run from apps/web with node --import tsx scripts/verify-print-matching.ts
import assert from "node:assert/strict";
import { TURKEY_IL_NAMES } from "../src/lib/geo/turkey-districts";
import { groups, products } from "../src/lib/printing/catalog";
import { matchPrinting, parsePrintCapabilities, parsePrintJob } from "../src/lib/printing/match";
import { jobUnits, operations, type PrintCapability, type PrintJob } from "../src/lib/printing/types";

const job: PrintJob = {
  productId: "cepli-dosya", quantity: 1000, unit: "adet", city: "İstanbul", days: 7,
  allowPartner: false, operations: ["Mat selefon", "Özel kesim", "Cep yapıştırma"],
};
const supplier: PrintCapability = {
  productId: job.productId, min: 1000, max: 2500, unit: "adet",
  cities: ["İstanbul"], days: 7, partner: false, operations: [...job.operations, "Yaldız"],
};
const outcome = (fields: Partial<PrintJob>, profile: Partial<PrintCapability>) =>
  matchPrinting({ ...job, ...fields }, [{ ...supplier, ...profile }]).status;

assert.deepEqual(parsePrintJob(job), job);
assert.deepEqual(parsePrintCapabilities([supplier]), [supplier]);
assert.deepEqual(parsePrintCapabilities([]), []);
for (const invalid of [null, {}, [], "baskı", 1, undefined]) {
  assert.equal(parsePrintJob(invalid), null);
  assert.equal(parsePrintCapabilities([invalid]), null);
}
for (const bad of [
  { extra: true }, { productId: "Matbaa ve Ambalaj" }, { productId: "herhangi" },
  { days: 0 }, { days: 7.7 }, { days: 366 }, { unit: "ton" },
  { operations: null }, { operations: ["Bilinmeyen işlem"] }, { operations: ["Yaldız", "Yaldız"] },
]) {
  assert.equal(parsePrintJob({ ...job, ...bad }), null);
  assert.equal(parsePrintCapabilities([{ ...supplier, ...bad }]), null);
}
for (const key of Object.keys(job)) {
  assert.equal(parsePrintJob({ ...job, [key]: undefined }), null);
}
for (const key of Object.keys(supplier)) {
  assert.equal(parsePrintCapabilities([{ ...supplier, [key]: undefined }]), null);
}
for (const bad of [
  { city: "Topkapı" }, { quantity: "1000" }, { quantity: -1 }, { quantity: 1.5 },
  { quantity: 1_000_000_001 }, { quantity: 0 }, { quantity: Infinity }, { quantity: NaN },
  { allowPartner: "false" }, { smallestLot: 0 }, { smallestLot: 1001 }, { smallestLot: null },
]) assert.equal(parsePrintJob({ ...job, ...bad }), null);
for (const bad of [
  { cities: ["Türkiye"] }, { cities: ["İstanbul", "İstanbul"] }, { partner: 1 },
  { min: 0 }, { min: 1.1 }, { min: 2501 }, { max: 1_000_000_001 },
  { minLot: -1 }, { minLot: 2501 }, { minLot: null },
]) assert.equal(parsePrintCapabilities([{ ...supplier, ...bad }]), null);
assert.equal(parsePrintCapabilities([supplier, { ...supplier, days: 5 }]), null);
assert.equal(parsePrintCapabilities([supplier, { ...supplier, unit: "bobin" }])?.length, 2);
assert.equal(parsePrintCapabilities([supplier, { ...supplier, productId: "invalid" }]), null);
for (const unit of jobUnits) {
  const continuous = ["kg", "metre", "m²"].includes(unit);
  assert.equal(!!parsePrintJob({ ...job, unit, quantity: 1.001 }), continuous);
  assert.equal(!!parsePrintCapabilities([{ ...supplier, unit, min: 0.001 }]), continuous);
  assert.equal(parsePrintJob({ ...job, unit, quantity: 1.0001 }), null);
}

assert.equal(outcome({}, {}), "eligible");
assert.equal(outcome({ quantity: 2500, days: 365 }, {}), "eligible");
assert.equal(outcome({ quantity: 999 }, {}), "excluded");
assert.equal(outcome({ quantity: 2501 }, {}), "excluded");
assert.equal(outcome({ days: 6 }, {}), "excluded");
assert.equal(outcome({}, { partner: true }), "excluded");
assert.equal(outcome({ allowPartner: true }, { partner: true }), "eligible");
assert.equal(outcome({}, { operations: ["Mat selefon", "Özel kesim"] }), "excluded");
assert.equal(outcome({ city: "Ankara" }, {}), "excluded");
for (const city of TURKEY_IL_NAMES) assert.equal(outcome({ city }, { cities: [] }), "eligible");
for (const operation of operations) {
  assert.equal(outcome({ operations: [operation] }, { operations: [] }), "excluded");
  assert.equal(outcome({ operations: [operation] }, { operations: [operation] }), "eligible");
}

for (const profile of [null, undefined, []]) assert.equal(matchPrinting(job, profile).status, "confirm");
assert.equal(outcome({ unit: "tabaka" }, {}), "confirm");
assert.equal(outcome({}, { minLot: 500 }), "confirm");
assert.equal(outcome({ smallestLot: 500 }, { minLot: 500 }), "eligible");
assert.equal(outcome({ smallestLot: 400 }, { minLot: 500 }), "excluded");
assert.equal(outcome({}, { minLot: 1001 }), "excluded");
assert.equal(outcome({ city: "Ankara" }, { minLot: 500 }), "excluded");
assert.equal(matchPrinting(job, [
  { ...supplier, operations: ["Mat selefon"] },
  { ...supplier, productId: "kartvizit" },
  { ...supplier, unit: "tabaka" },
]).status, "excluded");

assert.equal(groups.length, 14);
assert.equal(products.length, 174);
assert.equal(new Set(products.map(p => p.id)).size, products.length);
for (const requested of products) {
  for (const offered of products) {
    const actual = outcome({ productId: requested.id, operations: [] }, { productId: offered.id, operations: [] });
    assert.equal(actual, requested.id === offered.id ? "eligible" : "excluded", requested.id + " / " + offered.id);
  }
}
console.log("Matbaa eşleştirmesi geçti.", products.length ** 2, "ürün çifti ve firma koşulları doğrulandı.");
