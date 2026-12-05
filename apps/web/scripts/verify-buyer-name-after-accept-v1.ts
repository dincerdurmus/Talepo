/**
 * ALICININ ADI KABULDEN SONRA GÖRÜNÜR; BAŞLIKTA VE MESAJDA AYNI (2026-12-05).
 *
 * Canlı denemede tedarikçinin sohbet ekranında başlık alıcıyı "Alıcı" diye
 * gösteriyor, mesajın üstünde ise "Deneme Alıcı" yazıyordu. Liste ekranında
 * son mesaj önizlemesi de alıcının adını taşıyordu ve firmasız (bireysel)
 * tedarikçi karşı taraf olarak kendi adını görüyordu. Kural iletişim
 * bilgisininkiyle aynıdır: kabulden önce "Alıcı", kabulden sonra alıcının adı.
 *
 * Sayfalar sunucu bileşenidir ve veritabanı ister; bu yüzden kural kaynakta
 * sınanır: her iki sayfada da etiket tek yerden türetilir ve mesajlar o
 * etiketi kullanır.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean) {
  if (ok) {
    pass += 1;
    console.log(`PASS — ${label}`);
  } else {
    fail += 1;
    console.log(`FAIL — ${label}`);
  }
}
const read = (file: string) => readFileSync(path.resolve(file), "utf8");

const thread = read("src/app/panel/mesajlar/[id]/page.tsx");
check(
  "the thread derives one buyer label from the accepted state",
  /const buyerLabel = offerAccepted \? request\.createdBy\?\.name\?\.trim\(\) \|\| "Alıcı" : "Alıcı";/u.test(thread),
);
check("the thread header uses that label on the supplier side", /: buyerLabel;/u.test(thread));
check(
  "the buyer's own messages carry the same label for the supplier",
  thread.includes("!isBuyer && message.senderUserId === request.createdById && message.senderUser") &&
    thread.includes("{ ...message.senderUser, name: buyerLabel }"),
);

const list = read("src/app/panel/mesajlar/page.tsx");
check(
  "the list treats an individual supplier as the supplier side",
  list.includes("conversation.offer.submittedById === user.id") && list.includes("conversation.offer.request.createdById !== user.id"),
);
check(
  "the list hides the buyer's name before acceptance, in the title and the preview",
  list.includes('conversation.offer.status === "ACCEPTED"') && list.includes("? buyerLabel") &&
    !list.includes("lastMessage.senderUser?.name ??"),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
