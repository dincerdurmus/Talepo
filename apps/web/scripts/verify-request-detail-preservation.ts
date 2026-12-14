import assert from "node:assert/strict";
import { syncFromText, composeNaturalRequestText } from "../src/lib/request-composer";
import { toResolverFieldBag } from "../src/lib/request-composer/build-state";
import { resolveRequestSchema } from "../src/lib/knowledge/request-schema";
import { buildDiscoveryProjectionFromState } from "../src/lib/discovery/build-projection";
import { buildRequestRoutingEnvelope } from "../src/lib/matching-v3/routing-envelope";
import { walkQuestionWavesFromText } from "./lib/question-wave-walk-v1";

const read = (raw: string) => syncFromText(null, raw).state;
const box = read("Karton kutu ürettirmek istiyorum");
const catalogBox = read("karton kutu");
assert.equal(catalogBox.fields.productType.value, "Karton Kutu");
assert.equal(toResolverFieldBag(catalogBox).productType, "karton-kutu");
const values = toResolverFieldBag(box);
assert.equal(box.fields.productType.value, "Karton kutu");
assert.equal(values.productType, "karton-kutu");
const schema = resolveRequestSchema({ categoryId: "printing", subcategorySlug: box.subcategorySlug, values });
for (const key of ["depth", "lamination"]) assert.ok(schema.fields.some(f => f.key === key), key);
assert.doesNotMatch(composeNaturalRequestText(box), /karton-kutu/);
for (const raw of ["20x15x10 cm özel kesim kutu istiyorum", "Özel kesim kutu 200x150x100 mm istiyorum"]) {
  const {state, asked} = walkQuestionWavesFromText(raw);
  assert.equal(state.categoryId, "printing");
  assert.notEqual(state.fields.productType.kind, "VALUE");
  assert.ok(asked.includes("productType"));
}
assert.notEqual(read("Kutu istiyorum").categoryId, "printing");
assert.notEqual(read("20x15x10 cm saklama kutusu arıyorum").categoryId, "printing");

const sofa = read("Koltuk takımı arıyorum");
const project = buildDiscoveryProjectionFromState(sofa);
const env = buildRequestRoutingEnvelope({requestId: "local-check", categorySlug: "furniture", discoveryProjection: project});
assert.equal(env.product, "koltuk takımı");
assert.equal(sofa.fields.productType.value, "Koltuk Takımı");
const support = composeNaturalRequestText(read("Koltuk destek mekanizması arıyorum, tel 0555 000 00 00"));
assert.match(support, /koltuk destek mekanizması/iu);
assert.doesNotMatch(support, /0555|tel\b/iu);
assert.doesNotMatch(composeNaturalRequestText(sofa), /destek mekanizması/iu);
console.log("Kutu alanları, özel kesim, eşleştirme ve güvenli metin kontrolleri geçti.");
