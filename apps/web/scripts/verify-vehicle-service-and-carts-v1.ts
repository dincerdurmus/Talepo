/**
 * ARACA YAPILAN İŞ OTOMOTİVDİR; ARAÇ OLMAYAN ARABA OTOMOTİV DEĞİLDİR
 * (2026-12-05, ölçüldü).
 *
 * İki sınıf aynı turda kapandı.
 *
 * Araç hizmetleri: "araba için klima bakımı" Beyaz Eşya'ya, "arabam için yağ
 * değişimi" genel hizmete gidiyordu. Otomotive giden cümlelerde de hizmet türü
 * araç sözcüğünü ya da bağlacı taşıyordu ("için motor tamiri", "araba yağ
 * değişimi") ve başlık bozuluyordu ("Araba için için motor tamiri",
 * "Araçım için klima bakımı"). Ölçüm: 20 hizmet × 8 yazım = 160 cümle. Önce
 * 45 yanlış kök, 61 bozuk hizmet türü, 31 bozuk başlık; sonra 0, 0, 0.
 *
 * Araç olmayan arabalar: "market arabası", "el arabası", "pazar arabası" ve
 * benzerleri Otomotiv'e gidiyordu. Ölçüm: 11 araba türü × 4 yazım = 44 cümle.
 * Önce 36'sı Otomotiv'deydi, sonra 0.
 */
import assert from "node:assert/strict";
import { produceRequestView } from "./lib/request-view-v1";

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

const SERVICES = [
  "klima bakımı", "yağ değişimi", "motor tamiri", "fren balatası değişimi", "debriyaj değişimi", "triger seti değişimi", "klima gazı dolumu",
  "akü değişimi", "cam değişimi", "far tamiri", "şanzıman tamiri", "periyodik bakım", "kaporta tamiri", "egzoz tamiri", "koltuk tamiri",
  "silecek değişimi", "lastik değişimi", "balata değişimi", "radyatör tamiri", "kalorifer bakımı",
];
const LEADS: ((service: string) => string)[] = [
  (s) => `araba için ${s}`, (s) => `arabam için ${s}`, (s) => `aracım için ${s}`, (s) => `arabama ${s}`,
  (s) => `araca ${s} lazım`, (s) => `oto ${s}`, (s) => `araç ${s}`, (s) => `aracımın ${s}`,
];

const wrongRoot: string[] = [];
const badType: string[] = [];
const badTitle: string[] = [];
let sentences = 0;
for (const service of SERVICES) {
  for (const lead of LEADS) {
    sentences += 1;
    const text = lead(service);
    const view = produceRequestView(text);
    if (view.root !== "automotive") wrongRoot.push(`${text} → ${view.root || "-"}`);
    const serviceType = String(view.fields.serviceType ?? "");
    if (/(?:^|\s)(?:için|icin|araba\p{L}*|arac\p{L}*|araç\p{L}+|oto)(?:\s|$)/iu.test(serviceType)) badType.push(`${text} → ${serviceType}`);
    if (/için için|araçım/iu.test(view.title)) badTitle.push(`${text} → ${view.title}`);
  }
}
check(`in ${sentences} sentences a service done to a vehicle goes to automotive`, wrongRoot.length === 0, `${wrongRoot.length}: ${wrongRoot.slice(0, 6).join(" | ")}`);
check(`in ${sentences} sentences the service type carries neither the vehicle word nor "için"`, badType.length === 0, `${badType.length}: ${badType.slice(0, 6).join(" | ")}`);
check(`in ${sentences} sentences the title is not broken`, badTitle.length === 0, `${badTitle.length}: ${badTitle.slice(0, 6).join(" | ")}`);

const view = (text: string) => produceRequestView(text);
check(
  "the service type is the service itself",
  view("araba için motor tamiri").fields.serviceType === "motor tamiri" && view("aracımın yağ değişimi").fields.serviceType === "yağ değişimi" &&
    view("arabamın bakımı yapılacak").fields.serviceType === "araç bakımı",
  ["araba için motor tamiri", "aracımın yağ değişimi", "arabamın bakımı yapılacak"].map((t) => `${t} → ${view(t).fields.serviceType ?? "-"}`).join(" | "),
);
check("a verb next to the service is not part of its name", view("arabamın kliması soğutmuyor gaz dolumu").fields.serviceType === "kliması gaz dolumu", String(view("arabamın kliması soğutmuyor gaz dolumu").fields.serviceType ?? "-"));
check("a gas refill is read as the service", view("araba için klima gazı dolumu").fields.serviceType === "klima gazı dolumu", String(view("araba için klima gazı dolumu").fields.serviceType ?? "-"));
/* Araç olmayan hizmet otomotive gitmez. Beyaz eşya bakımı 2026-12-06 kurucu kararıyla (81e06ff) Hizmetler'dedir; beklenti o tarihten beri eskiydi. */
check("a service with no vehicle stays where it was", view("ev için klima bakımı").root === "services", view("ev için klima bakımı").root || "-");

const CARTS = ["market arabası", "el arabası", "pazar arabası", "alışveriş arabası", "çay arabası", "temizlik arabası", "çocuk arabası", "kahve arabası", "takım arabası", "ilaç arabası", "at arabası"];
const carted: string[] = [];
let cartSentences = 0;
for (const cart of CARTS) {
  for (const text of [cart, `${cart} arıyorum`, `${cart} istanbul 2000 tl`, `${cart} için teker`]) {
    cartSentences += 1;
    if (view(text).root === "automotive") carted.push(text);
  }
}
check(`in ${cartSentences} sentences a cart that is not a vehicle does not go to automotive`, carted.length === 0, `${carted.length}: ${carted.slice(0, 6).join(" | ")}`);
check("a child's pram goes where a baby's pram goes", view("çocuk arabası").root === "baby", view("çocuk arabası").root || "-");
check(
  "a car is still a car",
  ["araba", "ikinci el araba", "Ikinci el araba almak istiyorum", "2. el araba arıyorum", "araba lastiği", "araba yıkama"].every((t) => view(t).root === "automotive"),
  ["araba", "ikinci el araba", "Ikinci el araba almak istiyorum", "2. el araba arıyorum", "araba lastiği", "araba yıkama"].map((t) => `${t} → ${view(t).root || "-"}`).join(" | "),
);

if (fail > 0) {
  console.log(`\nFAILED ${fail} / ${pass + fail}`);
  process.exit(1);
}
console.log(`\nALL ${pass} PASSED`);
assert.equal(fail, 0);
