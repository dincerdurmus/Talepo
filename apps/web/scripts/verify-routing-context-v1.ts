/** Talep motoruyla formun aynı kararı taşıdığını gerçek metinlerle denetler. */
import assert from "node:assert/strict";
import { syncFromText } from "../src/lib/request-composer/sync";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import { understandRequest } from "../src/lib/request-understanding/understand-request";
import { readPharmacyScope } from "../src/lib/request-understanding/pharmacy-scope-gate";

let passed = 0;
let failed = 0;
function check(label: string, run: () => void) {
  try {
    run();
    passed++;
  } catch (error) {
    console.error(label, error);
    failed++;
  }
}
const cases: Array<[string, string | null]> = [
  ["çocuk bisikleti 16 jant", "baby"],
  ["16 jant çocuk bisikleti arıyorum", "baby"],
  ["İstanbul 16 jant çocuk bisikleti arıyorum", "baby"],
  ["çocuk bisikleti 16 jant 1 adet", "baby"],
  ["16 jant bisiklet", null],
  ["16 jant kırmızı çocuk bisikleti", "baby"],
  ["çocuk bisikleti 16 jant arıyorum bütçem 5000 TL", "baby"],
  ["sürücü kursuna kayıt yaptırmak istiyorum", "services"],
  ["sürücü kursu fiyatları", "services"],
  ["satılık otel arıyorum", "real-estate"],
  ["12V inverter", null],
  ["solar inverter", null],
  ["elektrikli araç için inverter", "automotive"],
  ["Samsung Galaxy S24 Ultra", "technology"],
  ["BMW için 16 jant", "automotive"],
  ["jant 16", "automotive"],
  ["sürücü kursu", "services"],
  ["sürücü kursu arıyorum", "services"],
  ["SÜRÜCÜ KURSU", "services"],
  ["İstanbul sürücü kursu arıyorum", "services"],
  ["sürücü kursu için broşür bastırmak istiyorum", "printing"],
  ["otel rezervasyonu", "services"],
  ["otel rezervasyonu yaptırmak istiyorum", "services"],
  ["priz anahtar", null],
  ["anahtar ve priz", null],
  ["inverter", null],
  ["inverter klima", "appliances"],
  ["Samsung telefon", "technology"],
  ["Samsung televizyon", "technology"],
  ["Samsung buzdolabı", "appliances"],
  ["Bosch matkap", "machinery"],
  ["Bosch çamaşır makinesi", "appliances"],
  ["logo tasarımı yaptırmak istiyorum", "services"],
  ["kahve makinesi arıyorum", "appliances"],
  ["İstanbul Zeytinburnu’nda 10.000 adet 20x15x5 cm tek renk baskılı kraft kutu yaptırmak istiyorum. Toplam bütçem 50.000 TL.", "printing"],
];
for (const [text, expected] of cases) {
  check(text, () => {
    const state = syncFromText(null, text).state;
    const result = state.understanding;
    assert.equal(result.rawInput, text);
    assert.equal(result.requestScope.value, "DEMAND");
    assert.equal(result.category.value, expected);
    assert.equal(state.categoryId, expected);
    if (expected === "baby") {
      assert.equal(result.category.status, "TENTATIVE");
      assert.notEqual(state.fields.needType?.value, "tire");
    }
    if (expected === null) assert.equal(state.taxonomyNodeId, null);
    if (expected === "printing" && text.includes("kraft")) {
      assert.equal(result.quantity?.value.value, 10000);
      assert.equal(result.budget?.value.max, 50000);
    }
  });
}
for (const text of ["Samsung", "Bosch", "Samsung arıyorum", "Bosch lazım"]) {
  check(text, () => {
    const state = syncFromText(null, text).state;
    assert.equal(state.categoryId, null);
    assert.equal(state.fields.brand?.value, text.split(" ")[0]);
    const plan = scheduleComposerQuestions({
      categoryId: state.categoryId ?? "", fieldStates: state.fields,
      rawText: text, candidates: [], values: {},
    });
    assert.equal(plan.visible[0]?.fieldKey, "productIdentity");
    assert.ok(plan.blockingFieldKeys.includes("productIdentity"));
  });
}
check("Elle seçilen kategori korunur", () => {
  const result = understandRequest({ rawInput: "inverter", structured: { categoryId: "machinery" } });
  assert.equal(result.category.value, "machinery");
});
check("Diğer kapsam sinyalleri korunur", () => {
  assert.equal(readPharmacyScope("surucu").kind, "AMBIGUOUS");
  assert.equal(readPharmacyScope("surucu kursu surucu").kind, "AMBIGUOUS");
  assert.equal(readPharmacyScope("surucu kursu surup").kind, "MEDICINE_ITSELF");
  assert.equal(understandRequest("sürücü kursu şurup").requestScope.value, "UNSUPPORTED_PHARMACY");
});
console.log({ passed, failed });
if (failed) process.exitCode = 1;
