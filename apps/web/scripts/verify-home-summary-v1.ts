import assert from "node:assert/strict";
import { syncFromText } from "../src/lib/request-composer/sync";
import { understandRequest } from "../src/lib/request-understanding/understand-request";
import { resolveCategoryQuestionContract } from "../src/lib/request-category-engine";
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
// An event favor remains a free-text product until the team approves its route.
// The favor itself, the print order, and a regular candy purchase are distinct.
const summary = (text: string) => Object.fromEntries(homeRequestSummary(text).rows);
for (const text of ["Nikah şekeri", "nikah sekeri", "NİKÂH ŞEKERİ", "Kişiye özel nikah şekerleri"]) {
  assert.equal(summary(text).Ürün, "Nikâh şekeri", text);
  assert.equal(understandRequest(text).subject.kind.value, "PRODUCT", text);
  assert.equal(summary(text).Kategori, undefined, text);
  assert.equal(syncFromText(null, text).state.fields.productType.value, "Nikâh şekeri", text);
}
assert.deepEqual(summary("İstanbul için 500 adet isim baskılı nikah şekeri istiyorum."), {
  Ürün: "Nikâh şekeri", Miktar: "500 adet", Şehir: "İstanbul",
});
assert.equal(summary("Nikâh şekeri için baskı hizmeti arıyorum").Kategori, "Matbaa ve Ambalaj");
assert.equal(summary("Nikâh şekeri için 100 adet etiket").Ürün, "Nikâh şekeri etiketi");
assert.equal(summary("nikah sekeri kutusu").Kategori, "Matbaa ve Ambalaj");
assert.notEqual(summary("Badem şekeri arıyorum").Ürün, "Nikâh şekeri");

const cargo = "1 adet ikinci el Yüksek tavan 40ft yük, İstanbul";
const highCube = "40 ft yüksek tavanlı yük konteyneri";
assert.deepEqual(summary(cargo), {
  Kategori: "Makine", Ürün: highCube, Miktar: "1 adet", Şehir: "İstanbul", Durum: "İkinci el",
});
assert.equal(understandRequest(cargo).subject.productType?.provenance, "INFERRED");
for (const text of ["40 ft High Cube konteyner", "40 HC yük konteyneri", "40HQ konteyner",
  "İstanbul’da ikinci el 40 ft yüksek tavan yük konteyneri arıyorum.", "2 adet 40' HC konteyner arıyorum"]) {
  const { state } = syncFromText(null, text);
  assert.equal(state.understanding.category.value, "machinery", text);
  assert.equal(state.fields.productType.value, highCube, text);
  assert.equal(state.fields.screenSize.kind, "UNKNOWN", text);
  assert.equal(state.understanding.quantity?.value.value, text.startsWith("2 adet") ? 2 : undefined, text);
}
assert.equal(summary("40 adet 20 ft yük konteyneri").Miktar, "40 adet");
assert.equal(summary("40 adet 20 ft yük konteyneri").Ürün, "20 ft yük konteyneri");
assert.equal(summary("40 adet yük konteyneri").Ürün, "yük konteyneri");
assert.equal(understandRequest({rawInput: cargo, structured: { categoryId: "services" }}).category.value, "services");
assert.equal(homeRequestSummary("40ft yük konteyneri satıyorum").rows.length, 0);
const equipment = resolveCategoryQuestionContract({ categoryId: "machinery", productType: highCube });
assert.ok(equipment?.restrictStandardProfiles && !equipment.allowedCandidateFieldKeys.includes("voltage"));
for (const text of ["40 ft konteyner ev", "40ft yük konteyneri için kilit", "Yüksek tavanlı daire",
  "40 ft konteyner nakliyesi", "40 ft yük konteyneri kılıfı", "40 ft yük taşımacılığı", "Plastik çöp konteyneri"]) {
  assert.notEqual(understandRequest(text).category.value, "machinery", text);
}
console.log("PASS — home summary, corrections and optional answers");
