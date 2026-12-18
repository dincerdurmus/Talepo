// Run from apps/web with node --import tsx scripts/verify-print-conversation.ts
// The real composer supplies category and scope. No model, DB or delivery API.
import assert from "node:assert/strict";
import { products } from "../src/lib/printing/catalog";
import {
  begin, chosen, nextTurn, normalizedReply, productHints, readAmount, readPlace,
  replyOf, saveReply, searchProducts, toDraft, turn,
  type Conversation, type Turn,
} from "../src/lib/printing/chat";
import { syncFromText } from "../src/lib/request-composer/sync";
import { resolveHybridQuestions } from "../src/lib/request-composer/questions";

function start(text: string) {
  const canonical = syncFromText(null, text).state;
  const c = begin(text);
  assert.equal(c.category, canonical.categoryId, text);
  assert.equal(c.blocked, resolveHybridQuestions(canonical).suppressed.some(k => k.startsWith("unsupported-")), text);
  return c;
}

function reply(c: Conversation, prompt: Turn | null | undefined, raw: string) {
  assert.ok(prompt, "No prompt for " + raw);
  const answer = normalizedReply(prompt, raw);
  assert.ok(answer, prompt.key + " rejected " + raw);
  return saveReply(c, prompt, answer);
}

function edit(c: Conversation, key: string, value: string) {
  return reply(c, c.replies.find(row => row.prompt.key === key)?.prompt, value);
}

function complete(c: Conversation, custom: Record<string, string> = {}) {
  const defaults: Record<string, string> = {
    location: "İstanbul / Zeytinburnu", time: "7 gün",
    partner: "Kendi bünyesinde üretsin", budget: "Teklifleri görmek istiyorum",
  };
  for (let i = 0; i < 24; i++) {
    const next = nextTurn(c);
    if (!next) {
      assert.ok(toDraft(c), c.text);
      assert.equal(new Set(c.replies.map(r => r.prompt.key)).size, c.replies.length);
      return c;
    }
    assert.notEqual(next.kind, "amount", "Known amount asked again " + c.text);
    assert.notEqual(next.kind, "product", "Confirmed product asked again " + c.text);
    assert.equal(replyOf(c, next.key), undefined, next.key);
    assert.equal(toDraft(c), null);
    c = reply(c, next, custom[next.key] ?? defaults[next.key] ?? next.choices[0] ?? "Firma önersin");
  }
  throw new Error("Conversation did not finish for " + c.text);
}

function select(c: Conversation, id: string) {
  const product = products.find(p => p.id === id);
  assert.ok(product, id);
  const prompt = nextTurn(c);
  assert.equal(prompt?.kind, "product");
  assert.ok(prompt.choices.includes(product.name), c.text + " missing " + id);
  assert.equal(toDraft(c), null);
  return reply(c, prompt, product.name);
}

const input = "1.000 tane firmama cepli dosya yaptırmak istiyorum.";
const initial = start(input);
assert.equal(initial.category, "printing");
assert.equal(replyOf(initial, "amount"), "1.000 adet");
assert.equal(chosen(initial), undefined);
let folder = select(initial, "cepli-dosya");
assert.equal(nextTurn(folder)?.key, "format");
folder = reply(folder, nextTurn(folder), "Farklı ölçü");
assert.equal(nextTurn(folder)?.key, "insert");
folder = reply(folder, nextTurn(folder), "17 × 24 cm");
folder = edit(folder, "format", "Evet, A4");
assert.equal(replyOf(folder, "insert"), undefined);
assert.equal(nextTurn(folder)?.key, "pocket");
folder = complete(folder, {
  pocket: "Ayrı yapıştırılsın", paper: "350 g/m² kuşe", finish: "Mat selefon",
});
const draft = toDraft(folder)!;
assert.equal(draft.text, input);
assert.equal(draft.budget, "Teklifleri görmek istiyorum");
assert.equal(draft.district, "Zeytinburnu");
assert.deepEqual(draft.job, {
  productId: "cepli-dosya", quantity: 1000, unit: "adet", city: "İstanbul", days: 7,
  allowPartner: false, operations: ["Mat selefon", "Özel kesim", "Cep yapıştırma"],
});
assert.doesNotMatch(draft.details, /17 × 24/);

// Reopen both fields. An old district must not survive a new province.
folder = edit(folder, "location", "Ankara");
assert.equal(toDraft(folder)?.district, undefined);
assert.equal(toDraft(folder)?.job?.city, "Ankara");
folder = edit(folder, "location", "Ankara / Çankaya");
assert.equal(toDraft(folder)?.district, "Çankaya");
folder = edit(folder, "location", "Ankara / Mamak");
assert.equal(toDraft(folder)?.district, "Mamak");
assert.equal(readPlace("Ankara / Kadıköy"), null);
assert.equal(readPlace("İstanbul / Kadıköy / Çankaya"), null);
folder = edit(folder, "amount", "2.500 adet");
folder = edit(folder, "time", "2 hafta");
folder = edit(folder, "finish", "Parlak selefon");
folder = edit(folder, "pocket", "Tek parça");
folder = edit(folder, "partner", "İş ortağı olabilir");
const changed = toDraft(folder)!.job!;
assert.equal(changed.days, 14);
assert.equal(changed.quantity, 2500);
assert.equal(changed.allowPartner, true);
assert.deepEqual(changed.operations, ["Parlak selefon", "Özel kesim"]);
assert.equal(replyOf(initial, "location"), undefined);

const known = start("İstanbul Zeytinburnu’na 7 günde 1.000 adet cepli dosya, cep ayrı yapıştırılacak.");
assert.equal(replyOf(known, "time"), "7 gün");
assert.equal(replyOf(known, "location"), "İstanbul / Zeytinburnu");
const prefilled = complete(select(known, "cepli-dosya"));
assert.equal(replyOf(prefilled, "pocket"), undefined);
assert.ok(toDraft(prefilled)?.job?.operations.includes("Cep yapıştırma"));

const box = start("500 adet 20 × 20 × 8 cm kutu yaptırmak istiyorum.");
assert.deepEqual(productHints(box.text).map(p => p.id).sort(), [
  "ayri-kapakli-sivama-kutu", "gecme-kapakli-urun-kutusu", "kilitli-e-ticaret-kutusu",
]);
let rigid = select(box, "ayri-kapakli-sivama-kutu");
assert.equal(nextTurn(rigid)?.key, "reference");
rigid = complete(rigid, { reference: "İç ölçü", detail: "Kısmen", lip: "3 cm", board: "2 mm mukavva" });
assert.equal(replyOf(rigid, "lip"), "3 cm");
rigid = edit(rigid, "detail", "Tamamen");
assert.equal(replyOf(rigid, "lip"), undefined);
const corrugated = edit(rigid, "product", "Kilitli e-ticaret kutusu");
assert.equal(chosen(corrugated)?.id, "kilitli-e-ticaret-kutusu");
assert.equal(replyOf(corrugated, "amount"), "500 adet");
assert.equal(replyOf(corrugated, "location"), "İstanbul / Zeytinburnu");
assert.equal(replyOf(corrugated, "partner"), undefined);
assert.equal(corrugated.replies.some(r => r.prompt.kind === "detail"), false);
assert.equal(toDraft(corrugated), null);
assert.equal(toDraft(complete(corrugated))?.job?.productId, "kilitli-e-ticaret-kutusu");

const coating = start("Elimde 33 × 48,7 cm ebadında 3.000 tabaka baskılı karton var. Mat selefon çektireceğim.");
assert.equal(replyOf(coating, "amount"), "3.000 tabaka");
const coated = complete(select(coating, "selefon-kaplama"));
assert.equal(replyOf(coated, "finish"), undefined);
assert.equal(replyOf(coated, "size"), undefined);
assert.deepEqual(toDraft(coated)?.job?.operations, ["Mat selefon"]);
assert.equal(toDraft(coated)?.job?.unit, "tabaka");
const film = complete(select(start("10 bobin mat selefon filmi lazım."), "selefon-filmi"));
assert.equal(toDraft(film)?.job?.unit, "bobin");
assert.deepEqual(toDraft(film)?.job?.operations, []);
assert.ok(searchProducts("ceplİ dosya").some(p => p.id === "cepli-dosya"));

const phone = start("iPhone 15 Pro 256 GB arıyorum");
assert.equal(phone.category, "technology");
assert.equal(nextTurn(phone)?.kind, "general");
assert.equal(toDraft(complete(phone))?.job, undefined);
for (const text of ["Arabamı satıyorum", "iPhone 13 satıyorum", "Matbaa makinesi satıyorum"]) {
  const blocked = start(text);
  assert.equal(blocked.blocked, true, text);
  assert.equal(nextTurn(blocked), null);
  assert.equal(toDraft(blocked), null);
}
assert.equal(toDraft(begin("Matbaa makinesi satıyorum", products[0])), null);

assert.deepEqual(readAmount("2,5 m²"), { quantity: 2.5, unit: "m²" });
for (const raw of ["-8", "0", "1,5 adet", "3 ile 7 adet", "1.000.000.001 adet", "500 sayfa"]) {
  assert.equal(readAmount(raw), null, raw);
}
const time = turn("time", "Süre", "Kaç günde?");
assert.equal(normalizedReply(time, "yarın"), "1 gün");
assert.equal(normalizedReply(time, "366 gün"), null);
assert.equal(normalizedReply(time, "0 gün"), null);
assert.equal(normalizedReply(time, "-7 gün"), null);
assert.equal(readPlace("Ankara Kadıköy"), null);
assert.equal(replyOf(start("1.000 adet kartvizit İzmir / Kadıköy"), "location"), undefined);
assert.equal(replyOf(start("2 kg taşıyacak kraft çanta arıyorum"), "amount"), undefined);
assert.equal(replyOf(start("2 kg taşıyacak kraft çanta, 2.000 adet"), "amount"), "2.000 adet");
assert.equal(replyOf(start("1 metre eninde vinil branda baskı istiyorum"), "amount"), undefined);
assert.equal(replyOf(start("1 adet 2 × 3 metre branda"), "amount"), "1 adet");
assert.equal(replyOf(start("10 bobin, her biri 1000 metre mat selefon filmi"), "amount"), "10 bobin");
assert.equal(replyOf(start("1.000 adet cepli dosya için 350 g/m² kuşe, 33 × 48,7 tabaka, İstanbul’a 4 günde"), "amount"), "1.000 adet");
assert.deepEqual(productHints("Mat selefon kaplatacağım").map(p=>p.id), ["selefon-kaplama"]);
assert.ok(productHints("Matbaa işçiliği yaptırmak istiyorum").some(p=>p.id==="kalipli-kesim"));
assert.equal(productHints("Kahve için porselen kupa gerekli").length, 0);
assert.ok(productHints("Logo baskılı kupa").some(p=>p.id==="kupa"));
assert.notEqual(nextTurn(start("Kutusu açılmamış iPhone 15 arıyorum"))?.kind, "product");
const card = select(start("1.000 adet kartvizit bastıracağım"), "kartvizit");
const names = complete(card, {detail:"Birden fazla isim", variants:"300 + 700"});
assert.equal(toDraft(names)?.job?.smallestLot, 300);
assert.equal(toDraft(edit(names, "amount", "1.500 adet"))?.job?.smallestLot, undefined);
assert.equal(toDraft(edit(names, "variants", "Eşit dağılsın"))?.job?.smallestLot, undefined);
const one = edit(names, "detail", "Tek isim");
assert.equal(replyOf(one, "variants"), undefined);
assert.equal(toDraft(one)?.job?.smallestLot, 1000);
const other = reply(box, nextTurn(box), "Başka bir ihtiyaç");
assert.equal(toDraft(complete(other))?.job, undefined);
assert.equal(toDraft(complete(other))?.city, "İstanbul");
const paint = complete(start("Evimi boyatmak için usta arıyorum."));
const onSite = paint.replies.find(r => r.prompt.kind === "location")!.prompt;
assert.equal(onSite.label, "Hizmet yeri");
assert.equal(normalizedReply(onSite, "Uzaktan"), null);
const flat = complete(start("3+1 kiralık daire arıyorum."));
assert.equal(flat.replies.find(r => r.prompt.kind === "location")!.prompt.label, "Konum");
assert.match(flat.replies.find(r => r.prompt.kind === "budget")!.prompt.question, /fiyat aralığı/);
const remote = complete(start("Web sitesi yaptırmak istiyorum."), {location:"Uzaktan"});
assert.equal(toDraft(remote)?.city, "Uzaktan");
assert.equal(toDraft(edit(remote, "location", "Ankara / Çankaya"))?.district, "Çankaya");
assert.equal(normalizedReply(names.replies.find(r => r.prompt.kind === "location")!.prompt, "Uzaktan"), null);
console.log("Sohbet kontrolleri geçti. Mevcut talep motoru, ürün, miktar, teslim yeri, süre, düzenleme ve kapsam sınırları doğrulandı.");
