import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TalepStartPanel } from "../src/components/request/talep/TalepStartPanel";
import { readConnectFile, reviewDraft } from "../src/lib/request/connect";

const need = "10.000 adet 33 × 48,7 cm kraft kutu";
const data = { need, details: "Ofset baskı", location: "İstanbul", budget: "120.000 TL" };
const preview = { mode: "local_preview", canPublish: false, data };
const read = (obj: unknown) => reviewDraft(JSON.stringify(obj));
assert.equal(reviewDraft("  " + need + "  ").text, need);
assert.equal(read(preview).text, need + "\nOfset baskı\nKonum: İstanbul\nToplam bütçe: 120.000 TL");
assert.equal(read({ ...preview, data: { need } }).text, need);
assert.equal(read({ ...preview, missing: ["budget"], data: { need, budget: "" } }).text, need);
for (const invalid of [
  { ...preview, canPublish: true }, { ...preview, mode: "publish" },
  { ...preview, data: { ...data, conversation: "özel" } },
  { ...preview, data: { ...data, budget: 50 } }, { ...preview, data: null },
  { ...preview, data: { need: "a".repeat(601) } },
  { ...preview, data: { ...data, details: "test@example.org" } },
]) assert.ok(read(invalid).error);
for (const input of ["", "ab", "a".repeat(1501), "a".repeat(6001), "{", "[]",
  "Bana 0555 555 55 55 ile ulaş", "https://example.org", "test@example.org", "TR00 0000 0000 0000 0000 0000 00"]) {
  assert.ok(reviewDraft(input).error);
  assert.equal(reviewDraft(input).text, "");
}

const noop = () => {};
for (const text of ["", "Önceden yazılmış talep"]) {
  const html = renderToStaticMarkup(createElement(TalepStartPanel, {
    text, detected: [], examples: [], roots: [],
    onTextChange: noop, onSubmit: noop, onPickExample: noop,
    onOpenCategories: noop, onOpenCategory: noop,
  }));
  assert.equal(html.includes("Taslak aktar"), !text);
  assert.ok(html.includes('id="talep-composer"'));
}
async function checkFiles() {
  assert.deepEqual(await readConnectFile(new Blob([JSON.stringify(preview)])), read(preview));
  for (const input of [need, "{}", "{", "x".repeat(24001), JSON.stringify({ ...preview, canPublish: true })]) {
    assert.ok((await readConnectFile(new Blob([input]))).error);
  }
}
checkFiles().then(() => console.log("Talepo Connect kontrolleri geçti.")).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
