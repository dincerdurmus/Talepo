import assert from "node:assert/strict";
import { syncFromText } from "../src/lib/request-composer/sync";
import { buildDiscoveryProjectionFromState } from "../src/lib/discovery/build-projection";
import { classifyBrandEvidence } from "../src/lib/product-identity/brand-extraction";

function project(raw: string) {
  const {state} = syncFromText(null, raw);
  return buildDiscoveryProjectionFromState(state);
}
for (const text of ["Kürek sapı arıyorum", "Muhasebe yazılımı lisansı arıyorum"]) {
  const {state} = syncFromText(null,text);
  assert.ok(!state.understanding.attributes.brandCandidate?.value, text);
  assert.ok(!state.understanding.identity.brand?.value, text);
  assert.ok(state.fields.productType?.kind === "VALUE", text);
}
assert.equal(classifyBrandEvidence("Kürek marka çanta","Kürek").status,"USER_ASSERTED");
const ram = project("Dizüstü bilgisayar arıyorum, 16 GB RAM olsun");
assert.equal(ram.attributes.ram,"16 GB");
assert.equal(ram.attributes.storage,undefined);
assert.equal(ram.entityRefs?.brandId,undefined);
const both=project("Dizüstü bilgisayar 512 GB SSD 16 GB RAM arıyorum");
assert.match(String(both.attributes.storage),/512/);
assert.match(String(both.attributes.ram),/16/);
assert.equal(project("Restoran olmaya uygun kiralık dükkan arıyorum").attributes.loanEligibility,undefined);
assert.ok(project("Krediye uygun satılık daire arıyorum").attributes.loanEligibility);
assert.equal(project("CNC marka bir ürün arıyorum").attributes.machiningControl,undefined);
assert.ok(project("CNC tezgahı arıyorum").attributes.machiningControl);
const box=project("Ambalaj için özel kesim kutu arıyorum, ölçüler 20x15x10");
assert.equal(box.attributes.productType,"özel kesim kutu");
assert.equal(box.attributes.dimensions,"20x15x10");
assert.notEqual(project("100 kutu steril eldiven arıyorum").attributes.productType,"özel kesim kutu");
console.log("PASS marka adayı, bellek, kredi, kontrol tipi ve ambalaj");
