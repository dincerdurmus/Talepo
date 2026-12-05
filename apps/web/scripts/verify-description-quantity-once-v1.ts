/**
 * AÇIKLAMADA ADET BİR KEZ YAZILIR (2026-12-05, canlı denemede görüldü).
 *
 * "1000 adet kartvizit istanbul 3000 tl" yayınlandığında açıklamada hem
 * "Satın alma miktarı ve birimi: 1000 adet" hem "Miktar: 1000 adet" satırı
 * vardı. Ek "Miktar" satırı yalnız büyük harfli "Miktar" sözcüğünü arıyordu;
 * alanın etiketi küçük harfle "miktarı" diye yazıldığından ikinci satır da
 * ekleniyordu. Kontrol artık büyük küçük harfe bakmaz.
 */
import assert from "node:assert/strict";
import { composeProfessionalDescription } from "../src/lib/ai/request-text-composer";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) {
    pass += 1;
    console.log(`PASS — ${label}`);
  } else {
    fail += 1;
    console.log(`FAIL — ${label}${detail ? `: ${detail}` : ""}`);
  }
}

const base = {
  categoryId: "printing",
  rawText: "1000 adet kartvizit istanbul 3.000 TL",
  city: "İstanbul",
  quantity: "1000",
  unit: "adet",
};
const withLabel = composeProfessionalDescription({
  ...base,
  fields: [{ key: "quantity", label: "Satın alma miktarı ve birimi" }],
  fieldValues: { quantity: "1000 adet" },
  attributes: { quantity: "1000 adet" },
} as never);
const quantityLines = withLabel.split("\n").filter((line) => /miktar/iu.test(line));
check("the quantity is written once when the field carries its own label", quantityLines.length === 1, quantityLines.join(" | "));

const withoutLabel = composeProfessionalDescription({ ...base, fields: [], fieldValues: {}, attributes: {} } as never);
check(
  "with no quantity field the quantity line is still added",
  withoutLabel.split("\n").some((line) => /^• Miktar: 1000 adet$/u.test(line.trim())),
  withoutLabel,
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
