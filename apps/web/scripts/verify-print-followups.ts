import { deepStrictEqual as equal, ok } from "node:assert";
import { groups, products } from "../src/lib/printing/catalog";
import { printingDetails, requestedOperations } from "../src/lib/printing/followups";
import { operations } from "../src/lib/printing/types";

const folder = "cepli-dosya";
const label = "rulo-etiket";
const box = "ayri-kapakli-sivama-kutu";
function keys(id: string, text = "", replies: Record<string,string> = {}) {
  return printingDetails(id, text, replies).map(q => q.key);
}
equal(groups.length, 14);
equal(products.length, 174);
equal(keys("missing"), []);
equal(requestedOperations("missing", "montaj", {}), []);

for (const product of products) {
  const replies: Record<string,string> = {};
  const initial = printingDetails(product.id, product.name, replies);
  ok(initial.length >= 1 && initial.length <= 5, product.id);
  for (let i = 0; ; i++) {
    const prompts = printingDetails(product.id, product.name, replies);
    const list = prompts.map(x => x.key);
    equal(new Set(list).size, list.length, product.id);
    for (const key of Object.keys(replies)) ok(list.includes(key), product.id + " lost " + key);
    const next = prompts.find(p => !replies[p.key]);
    if (!next) break;
    ok(i < 8, product.id + " should terminate");
    ok(!["amount","location","time","budget","partner","product"].includes(next.key));
    ok(next.label.trim() && next.question.trim() && next.choices.length);
    replies[next.key] = next.choices[0];
  }
  const result = requestedOperations(product.id, product.name, replies);
  equal(result, operations.filter(op => result.includes(op)));
}

equal(keys(folder, "İstanbul’a 1000 cepli dosya"), ["format", "pocket", "paper", "finish"]);
equal(keys(folder, "33 × 48,7 cm tabakaya, cepler sonradan yapıştırılsın"), ["format", "paper", "finish"]);
equal(keys(folder, "A4 evrak için tek parça 350 g/m² kuşe mat selefonlu"), []);
equal(keys(folder, "", { format: "Farklı ölçü" })[1], "insert");
ok(!keys(folder, "", { format: "Evet, A4", insert: "22×31" }).includes("insert"));
equal(keys(folder, "", { format: "Evet, A4. Cepler sonradan yapıştırılsın. 350 g/m² kuşe" }), ["format", "finish"]);
equal(requestedOperations(folder, "", { pocket: "Ayrı yapıştırılsın", finish:"Mat selefon" }), ["Mat selefon","Özel kesim","Cep yapıştırma"]);
equal(requestedOperations(folder, "Tek parça, yaldız istemiyorum, kaplama olmasın",{}), ["Özel kesim"]);
equal(requestedOperations("selefon-filmi", "10 bobin mat selefon filmi", {}), []);
equal(requestedOperations("selefon-kaplama", "3.000 tabakaya mat selefon", {}), ["Mat selefon"]);
equal(keys("selefon-kaplama", "3.000 tabaka 33 × 48,7 cm, 350 gram kartona mat selefon"), ["faces"]);
equal(keys("selefon-kaplama", "Tabaka üzerine çift yüz parlak selefon"), ["size", "material"]);
equal(keys("urun-katalogu", "64 sayfa Amerikan cilt A4"), ["coverCount","detail"]);
equal(keys("urun-katalogu", "64 iç sayfa, ayrıca 4 sayfa kapak. A4, Amerikan cilt"), ["detail"]);
ok(!keys("tarama-ve-dijital-arsiv").includes("ink"));
equal(keys(box,"20 x 20 x 8 cm ayrı kapaklı sıvama kutu")[0],"reference");
ok(!keys(box,"iç ölçü 20 × 20 × 8 cm, 2 mm mukavva").includes("board"));
ok(!keys(box,"iç ölçü 20 × 20 × 8 cm, 2 mm mukavva").includes("reference"));
ok(keys(box,"", { detail:"Kısmen" }).includes("lip"));
ok(!keys(box,"", { detail:"Tamamen", lip:"3 cm" }).includes("lip"));
ok(!keys("ip-sapli-karton-veya-kraft-canta", "26 × 12 × 35 cm pamuk ip saplı kraft çanta 2 kg taşıyacak").includes("detail"));
ok(keys(label,"", {detail:"Etiketleme hattında"}).includes("winding"));
ok(!keys(label,"", {detail:"Elle", winding:"Dış sarım"}).includes("winding"));
equal(requestedOperations(label,"", {detail:"Etiketleme hattında"}),["Hatta uygun sarım"]);
ok(!keys(label,"karton kutuya elle uygulanacak, 30 x 50 mm").includes("detail"));
equal(requestedOperations("vinil-branda", "Montaj istemiyorum", {}), []);
equal(requestedOperations("vinil-branda", "Montaj dahil", {}), ["Montaj"]);
equal(requestedOperations("otomatik-tabanli-kutu", "Mat selefon, logoda yaldız", {}), ["Mat selefon","Yaldız","Otomatik taban"]);
equal(requestedOperations("pizza-kutusu", "gıdayla doğrudan temas etmeyecek", {}), []);
equal(requestedOperations("pizza-kutusu", "", {contact:"Doğrudan temas edecek"}), ["Gıda temasına uygunluk"]);
equal(requestedOperations(folder, "Mat selefon istiyorum ama yaldız istemiyorum", {}), ["Mat selefon","Özel kesim"]);
equal(requestedOperations(folder, "Yaldız veya gofre, cep yapıştırılmasın", {}), ["Özel kesim"]);
equal(requestedOperations("ilac-veya-kozmetik-kutusu", "Cilt kremi kutusu", {}), []);
ok(!keys("vinil-branda", "Yalnız uygulama").includes("artwork"));
equal(requestedOperations("vinil-branda", "Sadece uygulama", {}), ["Montaj"]);
equal(requestedOperations("selefon-kaplama", "", {finish:"Mat"}), ["Mat selefon"]);
ok(!keys("fason-tabaka-baski", "Elimdeki 33x48,7 cm kartona tek renk baskı").includes("size"));
for (const variants of ["300 + 700", "3 + 7"]) {
  ok(keys("kartvizit", "A4", {detail: "Birden fazla isim", variants}).includes("faces"));
}
ok(keys("kartvizit", "300 + 700 kartvizit").includes("faces"));
ok(!keys("kartvizit", "4+4 kartvizit").includes("faces"));
console.log("Printing follow-ups passed for all 174 products and contextual scenarios.");
