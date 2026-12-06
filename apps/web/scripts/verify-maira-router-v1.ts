/**
 * MAIRA YÖNLENDİRİCİSİ (kurucu, 2026-12-06: "Maira'yı yönlendirici yapalım").
 *
 * Paneldeki "Maira'ya sor" kutusu yazılan her cümleyi yeni talep sayıyordu;
 * "Gelen tekliflerim nerede?" yazan kişi de talep açmış oluyordu. Bu kapı
 * gerçek yönlendiriciyi (lib/panel/maira-router.ts) örnek cümlelerle ölçer:
 *   A  sayfa soruları doğru sayfaya gider
 *   B  aranan şey talep olarak açılır, cümle aynen taşınır
 *   C  emin olunmayan cümlede seçenek sunulur, tahmin edilmez; ilgisiz
 *      soruya (kurucu: "hava durumu sorarsa") cevap uydurulmaz, talep açılmaz
 *   D  kilitli Pro araç plana gider; menüde olmayan sayfaya gidilmez
 *   M  kusur geri üretilince kapılar kırmızı
 */
import { routeMairaInput, type MairaRoute, type MairaRouteContext } from "../src/lib/panel/maira-router";
import { MAIRA_ROUTER_SET_1, MAIRA_ROUTER_SET_2 } from "./fixtures/maira-router-corpus-2026-12-06";

let kapi = 0;
let sorun = 0;
function ok(ad: string, kosul: boolean, detay?: unknown) {
  kapi++;
  if (kosul) console.log(`  ✓ ${ad}`);
  else {
    sorun++;
    console.log(`  ✗ ${ad}${detay === undefined ? "" : ` — ${JSON.stringify(detay).slice(0, 200)}`}`);
  }
}

const ALL = ["/panel", "/panel/talepler", "/panel/taleplerim", "/panel/gelen-teklifler", "/panel/teklifler", "/panel/mesajlar", "/panel/profil", "/panel/plan", "/panel/analiz", "/panel/bildirimler"];
const ctx: MairaRouteContext = { hrefs: new Set(ALL), pro: { firsatlar: false, takip: false } };
const where = (route: MairaRoute) => (route.kind === "navigate" || route.kind === "request" ? route.href : route.kind);

console.log("A) Sayfa soruları");
const nav: Array<[string, string]> = [
  ["Gelen tekliflerim nerede?", "/panel/gelen-teklifler"],
  ["bana gelen teklifleri göster", "/panel/gelen-teklifler"],
  ["Talebimi düzenlemek istiyorum", "/panel/taleplerim"],
  ["talebimi silmek istiyorum", "/panel/taleplerim"],
  ["Taleplerim nerede", "/panel/taleplerim"],
  ["mesajlarım", "/panel/mesajlar"],
  ["şifremi değiştirmek istiyorum", "/panel/profil"],
  ["profilimi düzenle", "/panel/profil"],
  ["Planımı nasıl yükseltirim?", "/panel/plan"],
  ["teklif vermek istiyorum", "/panel/talepler"],
  ["verdiğim teklifler", "/panel/teklifler"],
  ["bildirimlerim", "/panel/bildirimler"],
  ["yeni talep oluştur", "/talep"],
];
for (const [text, href] of nav) {
  const route = routeMairaInput(text, ctx);
  ok(`"${text}" → ${href}`, route.kind === "navigate" && route.href === href, where(route));
}

console.log("B) Aranan şey talep olur");
for (const text of ["oyuncu masası arıyorum", "iphone 15", "2027 Honda", "kombi tamiri", "ev için plan çizdirmek istiyorum", "düğün davetiyesi bastırmak istiyorum, 200 adet"]) {
  const route = routeMairaInput(text, ctx);
  ok(`"${text}" talep`, route.kind === "request" && route.href === `/talep?query=${encodeURIComponent(text)}`, where(route));
}

console.log("C) Emin değilse seçenek");
const offers = routeMairaInput("tekliflerim", ctx);
ok("\"tekliflerim\" gelen mi verdiğim mi diye sorar", offers.kind === "choose" && offers.options.map((o) => o.href).join(",") === "/panel/gelen-teklifler,/panel/teklifler", offers);
const buyerOnly = routeMairaInput("tekliflerim", { ...ctx, hrefs: new Set(ALL.filter((h) => h !== "/panel/teklifler")) });
ok("teklif veremeyen kişide doğrudan gelen tekliflere gider", buyerOnly.kind === "navigate" && buyerOnly.href === "/panel/gelen-teklifler", buyerOnly);
const help = routeMairaInput("bu site nasıl çalışıyor", ctx);
ok("nasıl çalıştığı sorulunca açıklar ve seçenek sunar", help.kind === "choose" && help.options.some((o) => o.href === "/talep"), help);
const vague = routeMairaInput("bunu nereden bulurum?", ctx);
ok("belirsiz soru talep sayılmaz", vague.kind === "choose", vague);
for (const text of ["hava durumu nasıl?", "bugün hava nasıl olacak", "dolar kaç tl", "maç kaç kaç bitti", "istanbul'da hava kaç derece"]) {
  const route = routeMairaInput(text, ctx);
  ok(`ilgisiz "${text}" ne talep ne sayfa`, route.kind === "choose" && /bilemiyorum/.test(route.say) && !route.options.some((o) => o.href.startsWith("/talep?query=")), route);
}
for (const text of ["merhaba", "naber", "teşekkürler"]) {
  const route = routeMairaInput(text, ctx);
  ok(`selam "${text}" karşılanır`, route.kind === "choose" && /ben Maira/.test(route.say), route);
}
for (const text of ["oyuncu masası", "hava durumu", "seni seviyorum"]) {
  const route = routeMairaInput(text, ctx);
  ok(`yalnız ad "${text}" talep açmaz, onay ister`, route.kind === "choose" && route.options[0]?.label === "Evet, talep aç", route);
}
ok("boş yazı hiçbir şey yapmaz", routeMairaInput("   ", ctx).kind === "empty");

console.log("D) Kilit ve süzgeç");
const locked = routeMairaInput("fırsatlar", ctx);
ok("kilitli Fırsatlar plana gider ve nedenini söyler", locked.kind === "navigate" && locked.href === "/panel/plan" && /Profesyonel/.test(locked.say), locked);
const open = routeMairaInput("fırsatlar", { ...ctx, pro: { firsatlar: true, takip: true } });
ok("açık Fırsatlar kendi sayfasına gider", open.kind === "navigate" && open.href === "/panel/firsatlar", open);
const noAnaliz = routeMairaInput("analiz", { ...ctx, hrefs: new Set(ALL.filter((h) => h !== "/panel/analiz")) });
ok("menüde olmayan sayfaya gidilmez", !(noAnaliz.kind === "navigate" && noAnaliz.href === "/panel/analiz"), noAnaliz);
ok("Maira'nın cümlelerinde tire yok", nav.every(([text]) => {
  const route = routeMairaInput(text, ctx);
  return route.kind !== "navigate" || !/[–—]/u.test(route.say);
}));

console.log("E) Örnek cümle takımları (kurucu: \"saçmalama yüzdesi ne olur?\")");
function measure(set: Array<[string, string]>) {
  let exact = 0;
  const harmful: string[] = [];
  for (const [text, expected] of set) {
    const route = routeMairaInput(text, ctx);
    const got = route.kind === "navigate" ? route.href : route.kind === "request" ? "req" : "choose";
    if (got === expected) exact += 1;
    else if ((got === "req" && expected !== "req") || (got.startsWith("/") && got !== expected)) harmful.push(`${text} → ${got}`);
  }
  return { exact, harmful };
}
/*
 * Eşikler hedef değildir; düzeltmeden sonraki ölçülen durumdur ve yalnız
 * kötüleşmeyi yakalar (2026-12-06). Tek bilinen zararlı: "talebime kimse
 * teklif vermedi" gelen tekliflere gider (Taleplerim de makul).
 */
const one = measure(MAIRA_ROUTER_SET_1);
const two = measure(MAIRA_ROUTER_SET_2);
ok(`1. takım: ${one.exact}/${MAIRA_ROUTER_SET_1.length} tam doğru (en az 83)`, one.exact >= 83, one.harmful);
ok("1. takım: en çok 1 zararlı", one.harmful.length <= 1, one.harmful);
ok(`2. takım: ${two.exact}/${MAIRA_ROUTER_SET_2.length} tam doğru (en az 57)`, two.exact >= 57);
ok("2. takım: zararlı yok", two.harmful.length === 0, two.harmful);

console.log("M) Kusur geri üretilince kapılar kırmızı");
/* Eski davranış: her cümle talep. */
const legacy = (text: string): MairaRoute => ({ kind: "request", href: `/talep?query=${encodeURIComponent(text)}`, say: "" });
ok("eski davranışta A kırmızı", nav.filter(([text, href]) => { const r = legacy(text); return r.kind === "navigate" && r.href === href; }).length === 0);

console.log(`\nkapi=${kapi} sorun=${sorun}`);
console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
process.exit(sorun === 0 ? 0 : 1);
