import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PostPublishConnect } from "../src/components/request/talep/PostPublishConnect";
import { publishOutcomeFrom } from "../src/lib/request/publish-result-status";
import { TalepStartPanel } from "../src/components/request/talep/TalepStartPanel";
import { assistantInstruction, readConnectFile, reviewDraft } from "../src/lib/request/connect";

assert.ok(assistantInstruction.length <= 1500);
for (const guard of ["açıkça onaylarsam", "tekrar gönderme", "yalnızca önizleme", "https://talepo.online/talep"]) {
  assert.ok(assistantInstruction.includes(guard));
}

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
  for (const action of ["Asistanıma komut ver", "Komutu kopyala", "Talepo Connect", "Asistan komutu"]) {
    assert.ok(!html.includes(action));
  }
  assert.ok(html.includes('id="talep-composer"'));
}
const receipt = { requestId: "private-request-224", status: "PUBLISHED", publishedAt: "2026-12-17T19:00:00Z" };
const renderReceipt = (props: Partial<typeof receipt>) =>
  renderToStaticMarkup(createElement(PostPublishConnect, props));
for (const incomplete of [
  {}, { ...receipt, status: "PENDING_REVIEW" }, { ...receipt, status: "DRAFT" },
  { ...receipt, publishedAt: "" }, { ...receipt, publishedAt: "invalid" },
  { ...receipt, requestId: "" }, { ...receipt, status: undefined },
]) {
  assert.equal(renderReceipt(incomplete), "");
  assert.notEqual(publishOutcomeFrom(incomplete).kind, "published");
}
assert.equal(publishOutcomeFrom(receipt).kind, "published");
assert.equal(publishOutcomeFrom({ ...receipt, publishedAt: new Date(NaN) }).kind, "unconfirmed");
assert.equal(publishOutcomeFrom({ ...receipt, requestId: null }).kind, "unconfirmed");
assert.equal(publishOutcomeFrom({ ...receipt, status: "PENDING_REVIEW" }).kind, "pending_review");
const prompt = renderReceipt(receipt);
for (const part of ["Talepo Connect", "Komutu kopyala", "Şimdi değil", "yapay zekâ asistan", "Asistan komutu"]) {
  assert.ok(prompt.includes(part), part);
}
assert.ok(!prompt.includes(receipt.requestId));
assert.doesNotMatch(prompt, /ChatGPT|Claude|DeepSeek|Gemini|Cursor/i);
assert.ok(assistantInstruction.includes("Her yanıtımdan sonra"));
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
