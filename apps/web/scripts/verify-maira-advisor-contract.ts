import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { originalBagDetails } from "@/lib/maira/advisor";
import { consultationId, parseConsultation } from "@/server/maira-advisor/parse";
import { buildPublishDescriptions } from "@/lib/request/publish-descriptions";

const text = "1.000 adet 32 × 40 × 12 cm, 250 g kuşe, mat selefonlu ip saplı karton çanta bastırmak istiyorum.";
const id = randomUUID();
const order = { id, maxCost: 18, input: {
  category: "printing", text, quantity: "1000 adet", answers: [], details: "test@example.com",
  city: "İstanbul", district: "Zeytinburnu", history: { count: 80, agreed: 4000 },
} };
const clean = parseConsultation(order);
assert(clean);
assert.equal(clean.input.details, "");
assert.ok(!("history" in clean.input));
assert.equal(clean.input.text,text);
assert.equal(parseConsultation({...order,maxCost:0})?.maxCost,0);
for (const maxCost of [true, "18", undefined, 5, 17, -1, 999]) assert.equal(parseConsultation({...order, maxCost}), null);
for (const data of [{category:"nonexistent"},{text:" "},{text:"x".repeat(2001)},{answers:Array(41).fill({})}]) {
  assert.equal(parseConsultation({...order,input:{...order.input,...data}}),null);
}
assert.equal(consultationId("buyer1",id),consultationId("buyer1",id.toUpperCase()));
assert.notEqual(consultationId("buyer2",id),consultationId("buyer1",id));
const product = "ip-sapli-karton-veya-kraft-canta";
const original = originalBagDetails(text,product);
assert.equal(original,"32 × 40 × 12 cm · 250 g kuşe · ip saplı");
assert.equal(originalBagDetails(text,"bez-canta"),"");
assert(!originalBagDetails(text+" veya 31 × 39 × 11 cm",product).includes("32"));
for (const accept of [true,false]) {
  const saved=buildPublishDescriptions({description:original,professionalText:original,userNote:"",
    replies:accept?[{question:"Alternatif fiyat",answer:"Varsa aynı özelliklerde başka üretim seçeneğini ayrıca fiyatlandırın.",skipped:false}]:[]});
  assert(saved);
  for (const body of Object.values(saved)) {
    assert.equal(body.includes("başka üretim seçeneğini"),accept);
    assert(body.includes(original));
  }
}
console.log("PASS consultation consent, contact filtering, idempotency, primary vs optional quote");
