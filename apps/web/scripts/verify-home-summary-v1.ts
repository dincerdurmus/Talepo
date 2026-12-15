import assert from "node:assert/strict";
import { homeRequestSummary } from "../src/components/home/home-request-summary";

const box = "İstanbul’a teslim 10.000 adet kraft kutu arıyorum.";
const car = "Mercedes C200 arıyorum.";
const kraft = homeRequestSummary(box);
assert.deepEqual(Object.fromEntries(kraft.rows), {
  Kategori: "Matbaa ve Ambalaj", Ürün: "kraft kutu", Miktar: "10.000 adet", Şehir: "İstanbul",
});
assert.ok(kraft.question?.choices.length);
assert.ok(homeRequestSummary(car).question?.choices.length);
for (const [query, field] of [[box, "Baskı"], [car, "Durum"]]) {
  for (const choice of homeRequestSummary(query).question!.choices) {
    const updated = homeRequestSummary(query + " " + choice.text);
    assert.equal(Object.fromEntries(updated.rows)[field], choice.label);
    assert.equal(updated.question, undefined);
  }
}
for (const query of ["Nikah şekeri", "abc"]) {
  const result = homeRequestSummary(query);
  assert.equal(Object.fromEntries(result.rows).Kategori, undefined);
  assert.equal(result.question, undefined);
}
assert.equal(Object.fromEntries(homeRequestSummary("Logo tasarımı yaptıracağım.").rows).Kategori, "Hizmetler");
assert.equal(Object.fromEntries(homeRequestSummary("İstanbul’da ikinci el CNC torna tezgâhı arıyorum.").rows).Durum, "İkinci el");
console.log("PASS — home summary, corrections and optional answers");
