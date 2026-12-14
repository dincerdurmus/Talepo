import assert from "node:assert/strict";
import { produceRequestView } from "./lib/request-view-v1";

let failures = 0;
for (const [raw, device, part, brand] of [
  ["Klima için dış ünite fan motoru arıyorum", "Klima", "dış ünite fan motoru", null],
  ["Bosch klima için dış ünite fan motoru arıyorum", "Klima", "dış ünite fan motoru", "Bosch"],
  ["Bulaşık makinesi için rezistans arıyorum", "Bulaşık Makinesi", "rezistans", null],
  ["Klima arıyorum", "Klima", null, null],
] as const) {
  const { state, title, opening } = produceRequestView(raw);
  const value = (key: string) => state.fields[key]?.kind === "VALUE" ? state.fields[key].value : null;
  const text = opening.toLocaleLowerCase("tr-TR");
  try {
    assert.equal(state.categoryId, "appliances");
    if (part) assert.equal(value("applianceType"), device);
    assert.equal(value("brand"), brand);
    assert.equal(value("part"), part);
    assert.ok(text.includes(device.toLocaleLowerCase("tr-TR")));
    if (part) {
      const expected = [brand, device, "için", part].filter(Boolean).join(" ");
      assert.equal(title, expected);
      assert.equal(opening, expected + " arıyorum.");
    }
    console.log("PASS", raw);
  } catch (e) {
    console.error("FAIL", raw, text, String(e));
    failures++;
  }
}
if (failures) process.exitCode = 1;
