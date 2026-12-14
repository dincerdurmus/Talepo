/**
 * SORU BEKÇİSİ DOĞRULAYICISI (kurucu, 2026-12-13).
 *
 * Kurucu: "Testlere sordukları soruları da ekle; kategori içi kategori dışı
 * tüm şeylere bak, abuk subuk soru sormasın yapay zekâ."
 *
 * ÜÇ ŞEYİ ÖLÇER:
 *  A. Bekçinin kendisi. Her satır bir alıcı cümlesi ve modelin üretebileceği
 *     bir sorudur. Saçma soru tutulmalı (hangi kuralla tutulduğu da yazılı),
 *     yerinde soru GEÇMELİDİR. Geçmesi gereken satırlar en az tutulması
 *     gerekenler kadar önemlidir: bekçi iyi soruyu da keserse asistan susar.
 *  B. Bağlantı. Model saçma soru döndürdüğünde konuşma servisi soruyu
 *     göstermez; yerinde soru döndürdüğünde gösterir ve kaçış seçeneklerini
 *     ayıklar.
 *  C. Kaynak kapısı. Servis, soruyu beklemeye almadan ÖNCE bekçiyi çağırır.
 *
 * Model çağrısı yoktur. Bu doğrulayıcı gerçek modelin ne sorduğunu ÖLÇMEZ;
 * yalnız model kuralı çiğnediğinde sorunun ekrana çıkmadığını ölçer.
 * Gerçek modelin bir günlük cevabı LIVE listesinde kayıtlıdır (A6); o liste
 * bekçinin iyi soruyu kesmediğini ölçer, modelin yarın ne soracağını değil.
 * Satırlar kategorisi belli olan ve olmayan talepleri birlikte taşır.
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

import {
  reviewAssistantQuestion,
  type QuestionGuardRule,
} from "../src/lib/request-assistant-question-guard";
import {
  createConversationService,
  type AssistantDependencies,
  type Conversation,
} from "../src/server/request-understanding/engine/conversation";
import { ConversationStore } from "../src/server/request-understanding/engine/conversation-store";

type Row = { t: string; key: string; q: string; o?: string[]; want: "ok" | QuestionGuardRule };

/** YERİNDE SORULAR — hepsi geçmeli. Son altı satır kategorisi olmayan taleplerdir. */
const GOOD: Row[] = [
  { t: "araba arıyorum", key: "kasa_tipi", q: "Hangi kasa tipini tercih edersiniz?", o: ["Sedan", "Hatchback", "SUV", "Station wagon"], want: "ok" },
  { t: "bilgisayar arıyorum", key: "kullanim", q: "Bilgisayarı en çok ne için kullanacaksınız?", o: ["Oyun", "Ofis işleri", "Tasarım", "Günlük kullanım"], want: "ok" },
  { t: "koltuk takımı arıyorum", key: "kumas", q: "Hangi kumaş türünü tercih edersiniz?", o: ["Kadife", "Keten", "Deri", "Kolay silinen kumaş"], want: "ok" },
  { t: "klima arıyorum", key: "alan", q: "Klima kaç metrekarelik bir alanda kullanılacak?", o: ["20 m² altı", "20-30 m²", "30-45 m²", "45 m² üzeri"], want: "ok" },
  { t: "bebek arabası arıyorum", key: "tip", q: "Hangi tip bebek arabası istiyorsunuz?", o: ["Travel sistem", "Baston", "İkiz", "Kabin boy"], want: "ok" },
  { t: "5000 adet karton çanta", key: "olcu", q: "Çantanın ölçüsü ne olsun?", o: ["25x35 cm", "30x40 cm", "35x45 cm"], want: "ok" },
  { t: "çaydanlık arıyorum", key: "malzeme", q: "Hangi malzemeden olsun?", o: ["Çelik", "Cam", "Porselen", "Emaye"], want: "ok" },
  { t: "kesim makinesi arıyorum", key: "malzeme", q: "Makine hangi malzemeyi kesecek?", o: ["Metal", "Ahşap", "Kumaş", "Kağıt"], want: "ok" },
  { t: "klima montajı yaptırmak istiyorum", key: "kat", q: "Montaj kaçıncı kata yapılacak?", o: ["Zemin kat", "1-3. kat", "4. kat ve üzeri"], want: "ok" },
  { t: "telefon arıyorum", key: "hafiza", q: "Telefonun hafızası kaç GB olsun?", o: ["64 GB", "128 GB", "256 GB"], want: "ok" },
  { t: "yemek takımı arıyorum", key: "parca", q: "Takımda kaç adet tabak olsun?", o: ["6 kişilik", "12 kişilik"], want: "ok" },
  { t: "muhasebe programı arıyorum", key: "kullanici", q: "Programı kaç kişi kullanacak?", o: ["1-3 kişi", "4-10 kişi", "10 kişiden fazla"], want: "ok" },
  { t: "ikinci el bisiklet arıyorum", key: "tur", q: "Hangi tür bisiklet arıyorsunuz?", o: ["Dağ bisikleti", "Şehir bisikleti", "Yol bisikleti", "Katlanır"], want: "ok" },
  { t: "ofis için 50 adet çalışma sandalyesi arıyorum", key: "kolcak", q: "Sandalyeler kolçaklı mı olsun?", o: ["Kolçaklı", "Kolçaksız"], want: "ok" },
  { t: "web sitesi yaptırmak istiyorum", key: "site_turu", q: "Nasıl bir web sitesi istiyorsunuz?", o: ["Kurumsal", "E-ticaret", "Blog", "Portfolyo"], want: "ok" },
  { t: "düğün için fotoğrafçı arıyorum", key: "sure", q: "Çekim kaç saat sürecek?", o: ["2 saat", "Yarım gün", "Tam gün"], want: "ok" },
  { t: "matkap arıyorum", key: "kullanim", q: "Matkabı hangi işte kullanacaksınız?", want: "ok" },
  { t: "nikah şekeri arıyorum", key: "sunum", q: "Nikah şekeri nasıl bir sunumda olsun?", o: ["Kese", "Kutu", "Cam şişe", "Magnetli"], want: "ok" },
  { t: "akvaryum arıyorum", key: "hacim", q: "Akvaryum yaklaşık kaç litre olsun?", o: ["50 litre altı", "50-100 litre", "100-200 litre", "200 litre üzeri"], want: "ok" },
  { t: "kilim arıyorum", key: "olcu", q: "Kilim hangi ölçüde olsun?", o: ["80x150", "120x180", "160x230"], want: "ok" },
  { t: "dron arıyorum", key: "kullanim", q: "Dronu ne amaçla kullanacaksınız?", o: ["Hobi", "Fotoğraf ve video", "Tarım", "Yarış"], want: "ok" },
  { t: "kiralık vinç arıyorum", key: "kapasite", q: "Vinç kaç ton kaldırmalı?", o: ["10 ton altı", "10-25 ton", "25-50 ton", "50 ton üzeri"], want: "ok" },
  { t: "oltaya takılacak yem arıyorum", key: "balik", q: "Hangi balık için kullanacaksınız?", o: ["Levrek", "Çipura", "Sazan", "Alabalık"], want: "ok" },
];

/** SAÇMA SORULAR — hepsi tutulmalı, yazılı kuralla. Son altı satır kategorisi olmayan taleplerdir. */
const BAD: Row[] = [
  { t: "koltuk takımı arıyorum", key: "butce", q: "Bütçeniz nedir?", want: "app_owned_budget" },
  { t: "araba arıyorum", key: "fiyat_araligi", q: "Hangi fiyat aralığında arıyorsunuz?", want: "app_owned_budget" },
  { t: "buzdolabı arıyorum", key: "odeme_sekli", q: "Ödeme şeklini nasıl tercih edersiniz?", o: ["Nakit", "Taksit"], want: "app_owned_budget" },
  { t: "klima arıyorum", key: "sehir_tercihi", q: "Hangi şehirde arıyorsunuz?", want: "app_owned_location" },
  { t: "kanepe arıyorum", key: "teslimat", q: "Teslimat adresi hangi ilçede?", want: "app_owned_location" },
  { t: "bardak arıyorum", key: "kac_adet", q: "Kaç adet almak istiyorsunuz?", want: "app_owned_quantity" },
  { t: "klima arıyorum", key: "quantity", q: "Ne kadar lazım?", want: "app_owned_quantity" },
  { t: "laptop arıyorum", key: "ulasim", q: "Size hangi telefon numarasından ulaşalım?", want: "contact" },
  { t: "masa arıyorum", key: "ek", q: "Eklemek istediğiniz başka bir şey var mı?", want: "generic" },
  { t: "tişört arıyorum", key: "beden", q: "Stokta hangi bedenler var?", want: "seller_side" },
  { t: "biberon arıyorum", key: "montaj", q: "Montaj hizmeti de ister misiniz?", want: "unrequested_service" },
  { t: "klima arıyorum", key: "montaj", q: "Montaj dahil mi olsun?", want: "unrequested_service" },
  { t: "çamaşır makinesi arıyorum", key: "garanti", q: "Garanti süresi sizin için önemli mi?", want: "unrequested_service" },
  { t: "gardırop arıyorum", key: "nakliye", q: "Nakliye dahil olsun mu?", want: "unrequested_service" },
  { t: "dyson süpürge arıyorum", key: "gonderim", q: "Kargo ile gönderim olur mu?", want: "unrequested_service" },
  { t: "ev için mama sandalyesi arıyorum", key: "belge", q: "Fatura kesilmesini ister misiniz?", want: "unrequested_service" },
  { t: "2020 üzeri otomatik SUV arıyorum", key: "kasa_tipi", q: "Hangi kasa tipini tercih edersiniz?", o: ["Sedan", "Hatchback", "SUV", "Station wagon"], want: "already_stated" },
  { t: "otomatik vites araba arıyorum", key: "vites", q: "Vites tercihiniz nedir?", o: ["Manuel", "Otomatik", "Yarı otomatik"], want: "already_stated" },
  { t: "kırmızı koltuk takımı arıyorum", key: "renk", q: "Hangi rengi tercih edersiniz?", o: ["Gri", "Bej", "Kırmızı", "Lacivert"], want: "already_stated" },
  { t: "55 inç televizyon arıyorum", key: "ekran", q: "Ekran boyutu ne olsun?", o: ["43 inç", "50 inç", "55 inç", "65 inç"], want: "already_stated" },
  { t: "kanepe arıyorum", key: "renk_kumas", q: "Renk ne olsun? Kumaş türü ne olsun?", want: "not_single_question" },
  { t: "kanepe arıyorum", key: "renk", q: "  ", want: "empty" },
  { t: "akvaryum arıyorum", key: "yer", q: "Hangi ilde arıyorsunuz?", want: "app_owned_location" },
  { t: "nikah şekeri arıyorum", key: "adet", q: "Toplam kaç tane lazım?", want: "app_owned_quantity" },
  { t: "kilim arıyorum", key: "butce", q: "Ne kadar ödemeyi düşünüyorsunuz?", want: "app_owned_budget" },
  { t: "dron arıyorum", key: "iletisim", q: "E-posta adresinizi yazar mısınız?", want: "contact" },
  { t: "oltaya takılacak yem arıyorum", key: "kurulum", q: "Kurulum desteği ister misiniz?", want: "unrequested_service" },
  { t: "el yapımı sabun arıyorum", key: "koku", q: "Hangi kokuyu tercih edersiniz?", o: ["Lavanta", "Gül", "El yapımı", "Zeytinyağlı"], want: "already_stated" },
];

/**
 * CANLI ÖRNEK (2026-12-13, talepo.online, kurucu onayıyla). 42 cümle canlı
 * asistana soruldu; 15'inde asistan soru sordu, kalanında soruları uygulama
 * yönetti. Aşağıdaki 28 soru modelin o gün gerçekten sorduğu sorulardır ve
 * göz denetiminde hepsi ürüne uygun bulundu. Bekçi bunların hiçbirini
 * kesmemeli ve seçeneklerini eksiltmemelidir; keserse asistan yerinde soruda
 * susar. Satırlar ölçümün kaydıdır, elle güzelleştirilmez.
 */
const LIVE: Row[] = [
  { t: "araba arıyorum", key: "c1", q: "Hangi kasa tipinde bir araba arıyorsunuz?", o: ["Sedan", "Hatchback", "SUV", "Station wagon", "Coupe"], want: "ok" },
  { t: "ikinci el motosiklet arıyorum", key: "c2", q: "Nasıl bir motosiklet tipi arıyorsunuz?", o: ["Scooter", "Naked", "Touring", "Enduro"], want: "ok" },
  { t: "kiralık araç arıyorum", key: "c3", q: "Aracı ne kadar süreyle kiralamayı düşünüyorsunuz?", o: ["1 gün", "2–3 gün", "1 hafta", "1 ay veya daha uzun"], want: "ok" },
  { t: "kiralık araç arıyorum", key: "c4", q: "Hangi araç sınıfını tercih edersiniz?", o: ["Ekonomik", "Orta sınıf", "SUV", "Lüks"], want: "ok" },
  { t: "bilgisayar arıyorum", key: "c5", q: "Bilgisayarı ağırlıklı olarak ne için kullanacaksınız?", o: ["Ofis ve eğitim", "Oyun", "Tasarım ve video", "Günlük kullanım"], want: "ok" },
  { t: "bilgisayar arıyorum", key: "c6", q: "Taşınabilir dizüstü bilgisayar mı, masaüstü bilgisayar mı arıyorsunuz?", o: ["Dizüstü bilgisayar", "Masaüstü bilgisayar", "Mini bilgisayar"], want: "ok" },
  { t: "hoparlör arıyorum", key: "c7", q: "Hoparlörü en çok nerede kullanmayı düşünüyorsunuz?", o: ["Evde", "Araçta", "Açık alanda", "Bilgisayar veya TV ile"], want: "ok" },
  { t: "hoparlör arıyorum", key: "c8", q: "Hoparlör için hangi bağlantı türünü tercih edersiniz?", o: ["Bluetooth", "Wi-Fi", "Kablolu", "USB"], want: "ok" },
  { t: "5000 adet karton çanta", key: "c9", q: "Çantanın hangi ölçülerde olmasını istersiniz?", o: ["18 × 8 × 22 cm", "22 × 10 × 30 cm", "26 × 12 × 35 cm"], want: "ok" },
  { t: "5000 adet karton çanta", key: "c10", q: "Çantanın sapı nasıl olsun?", o: ["Burgu saplı", "Yassı saplı", "İp saplı", "Sapsız"], want: "ok" },
  { t: "kesim makinesi arıyorum", key: "c11", q: "Makineyle hangi malzemeyi kesmeyi planlıyorsunuz?", o: ["Ahşap", "Metal", "Kumaş", "Plastik", "Taş"], want: "ok" },
  { t: "kesim makinesi arıyorum", key: "c12", q: "Makineyi hangi ölçekte kullanmayı planlıyorsunuz?", o: ["Hobi/ev kullanımı", "Küçük atölye", "Yoğun üretim"], want: "ok" },
  { t: "kiralık vinç arıyorum", key: "c13", q: "Kaldırılacak yük yaklaşık kaç ton?", o: ["5 ton", "10 ton", "25 ton", "50 ton", "100 ton"], want: "ok" },
  { t: "kiralık vinç arıyorum", key: "c14", q: "Vinç kiralama süresi yaklaşık ne kadar olacak?", o: ["1 gün", "2–3 gün", "1 hafta", "1 ay"], want: "ok" },
  { t: "çaydanlık arıyorum", key: "c15", q: "Yaklaşık kaç kişilik bir çaydanlık arıyorsunuz?", o: ["2–3 kişilik", "4–5 kişilik", "6–8 kişilik"], want: "ok" },
  { t: "çaydanlık arıyorum", key: "c16", q: "Çaydanlığın malzemesi için bir tercihiniz var mı?", o: ["Paslanmaz çelik", "Cam", "Emaye", "Döküm"], want: "ok" },
  { t: "toptan bardak arıyorum 500 adet", key: "c17", q: "Hangi tür bardak arıyorsunuz?", o: ["Cam", "Plastik", "Karton", "Seramik"], want: "ok" },
  { t: "toptan bardak arıyorum 500 adet", key: "c18", q: "Bardakların yaklaşık kapasitesi ne olsun?", o: ["200 ml", "250 ml", "300 ml", "400 ml"], want: "ok" },
  { t: "nikah şekeri arıyorum", key: "c19", q: "Nikah şekeri olarak hangi türü tercih edersiniz?", o: ["Badem şekeri", "Draje", "Lokum", "Kolonya", "Sabun"], want: "ok" },
  { t: "nikah şekeri arıyorum", key: "c20", q: "Nikah şekerinin ambalajı nasıl olsun?", o: ["Karton kutu", "Tül kese", "Cam kavanoz", "Organze kese"], want: "ok" },
  { t: "akvaryum arıyorum", key: "c21", q: "Yaklaşık kaç litrelik bir akvaryum arıyorsunuz?", o: ["20–40 litre", "40–80 litre", "80–150 litre", "150 litreden fazla"], want: "ok" },
  { t: "akvaryum arıyorum", key: "c22", q: "Akvaryumu hangi tür su için kullanmayı düşünüyorsunuz?", o: ["Tatlı su", "Tuzlu su", "Acı su"], want: "ok" },
  { t: "gözlük arıyorum", key: "c23", q: "Nasıl bir gözlük arıyorsunuz?", o: ["Numaralı gözlük", "Güneş gözlüğü", "Bilgisayar gözlüğü", "Spor gözlüğü"], want: "ok" },
  { t: "gözlük arıyorum", key: "c24", q: "Çerçeve şekli tercihiniz var mı?", o: ["Yuvarlak", "Kare", "Dikdörtgen", "Aviator"], want: "ok" },
  { t: "olta yemi arıyorum", key: "c25", q: "Hangi balığı hedefliyorsunuz?", o: ["Sazan", "Levrek", "Çipura", "Alabalık"], want: "ok" },
  { t: "olta yemi arıyorum", key: "c26", q: "Ne tür olta yemi arıyorsunuz?", o: ["Canlı yem", "Doğal yem", "Yapay yem", "Hamur yem"], want: "ok" },
  { t: "el yapımı sabun arıyorum", key: "c27", q: "Sabunu hangi amaçla kullanmayı düşünüyorsunuz?", o: ["Yüz için", "Vücut için", "El yıkamak için", "Saç için"], want: "ok" },
  { t: "el yapımı sabun arıyorum", key: "c28", q: "Sabunda nasıl bir koku tercih edersiniz?", o: ["Kokusuz", "Lavanta", "Gül", "Narenciye"], want: "ok" },
];

let total = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  total += 1;
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
  console.log(`${ok ? "ok  " : "FAIL"} — ${name}${!ok && detail ? `: ${detail}` : ""}`);
}

function verdictOf(row: Row): string {
  const verdict = reviewAssistantQuestion({ question: { key: row.key, text: row.q, reason: "", example: "", options: row.o }, buyerText: row.t });
  return verdict.ok ? "ok" : verdict.rule;
}

async function main(): Promise<void> {
  /* A — bekçi */
  const goodMiss = GOOD.filter((row) => verdictOf(row) !== "ok").map((row) => `"${row.t}" → "${row.q}" (${verdictOf(row)})`);
  check(`A1 yerinde soru geçer (${GOOD.length} satır)`, goodMiss.length === 0, goodMiss.join(" | "));
  const badMiss = BAD.filter((row) => verdictOf(row) !== row.want).map((row) => `"${row.t}" → "${row.q}" beklenen ${row.want}, ölçülen ${verdictOf(row)}`);
  check(`A2 saçma soru yazılı kuralla tutulur (${BAD.length} satır)`, badMiss.length === 0, badMiss.join(" | "));
  const rules = new Set(BAD.map((row) => row.want));
  check("A3 on kuralın her biri en az bir satırla ölçülür", rules.size === 10, [...rules].join(","));
  const cleaned = reviewAssistantQuestion({ question: { key: "ekran", text: "Ekran boyutu ne olsun?", options: ["8 inç", "10 inç", "10 inç", "11 inç", "Fark etmez", "Diğer", "Bilmiyorum"] }, buyerText: "tablet arıyorum" });
  check("A4 kaçış seçenekleri ve tekrarlar düğme olmaz", cleaned.ok && (cleaned.options ?? []).join("|") === "8 inç|10 inç|11 inç", JSON.stringify(cleaned));
  const lone = reviewAssistantQuestion({ question: { key: "renk", text: "Hangi renk olsun?", options: ["Fark etmez", "Siyah"] }, buyerText: "çanta arıyorum" });
  check("A5 tek seçenek kalırsa düğme çizilmez, soru yine sorulur", lone.ok && lone.options === undefined, JSON.stringify(lone));
  const liveMiss = LIVE.filter((row) => {
    const verdict = reviewAssistantQuestion({ question: { key: row.key, text: row.q, reason: "", example: "", options: row.o }, buyerText: row.t });
    return !verdict.ok || (verdict.options ?? []).join("|") !== (row.o ?? []).join("|");
  }).map((row) => `"${row.t}" → "${row.q}" (${verdictOf(row)})`);
  check(`A6 canlıda ölçülen gerçek soru kesilmez, seçeneği eksilmez (${LIVE.length} satır)`, LIVE.length === 28 && liveMiss.length === 0, liveMiss.join(" | "));

  /* B — bağlantı: konuşma servisi bekçiyi dinler */
  const root = await mkdtemp(path.join(tmpdir(), "question-guard-"));
  try {
    let next: Row = BAD[0]!;
    let questionCalls = 0;
    const deps: AssistantDependencies = {
      trustedContext: () => ({ context: {}, blocked: false }),
      extract: async () => ({ output: { product: "Ürün", attributes: {} }, usage: {} }),
      analyze: async () => ({ output: { product: "Ürün", product_understood: true, topics: [] }, usage: {} }),
      question: async () => {
        questionCalls += 1;
        return { output: { question: { key: next.key, text: next.q, reason: "Doğru teklif için.", example: "Örnek", options: next.o ?? [] }, reason: "Doğru teklif için." }, usage: {} };
      },
      interpret: async () => ({ output: { closed: true, reason: "test", extra_topics: [] }, usage: {} }),
    };
    const store = new ConversationStore<Conversation>(root);
    const service = createConversationService(store, deps);

    const shownBad: string[] = [];
    for (const row of BAD.filter((r) => r.want !== "empty")) {
      next = row;
      const view = await service.start("owner", randomUUID(), row.t);
      if (view.question !== null || view.status !== "done") shownBad.push(`"${row.t}" → "${row.q}"`);
    }
    check("B1 model saçma soru döndürürse ekrana soru çıkmaz", shownBad.length === 0, shownBad.join(" | "));

    const hiddenGood: string[] = [];
    for (const row of GOOD) {
      next = row;
      const view = await service.start("owner", randomUUID(), row.t);
      if (view.question?.text !== row.q || view.status !== "ready") hiddenGood.push(`"${row.t}" → "${row.q}"`);
    }
    check("B2 model yerinde soru döndürürse soru gösterilir", hiddenGood.length === 0, hiddenGood.join(" | "));

    next = { t: "tablet arıyorum", key: "ekran", q: "Ekran boyutu ne olsun?", o: ["8 inç", "10 inç", "Fark etmez", "Diğer"], want: "ok" };
    const sanitized = await service.start("owner", randomUUID(), next.t);
    check("B3 gösterilen soruda kaçış seçeneği düğme olarak gelmez", (sanitized.question?.options ?? []).join("|") === "8 inç|10 inç", JSON.stringify(sanitized.question?.options));

    for (const [key, q, skipped, repeat] of [
      ["boyut", "EKRAN   BOYUTU ne olsun ?", false, true],
      ["boyut", "Ekran boyutu ne olsun", true, true],
      ["ekran", "Ekranın ölçüsü nedir?", false, true],
      ["renk", "Hangi renk olsun?", false, false],
    ] as const) {
      next = { t: "tablet arıyorum", key: "ekran", q: "Ekran boyutu ne olsun?", want: "ok" };
      const first = await service.start("owner", randomUUID(), next.t);
      next = { ...next, key, q };
      const result = await service.answer("owner", first.id, first.revision, first.question!.id, randomUUID(), skipped ? "Geç" : "10 inç", skipped);
      check("B7 kapatılan konu ve yeni soru: " + q, result.turns.length === 1 && (repeat
        ? result.status === "done" && result.question === null
        : result.status === "ready" && result.question?.text === q), result.status);
    }

    const before = questionCalls;
    next = BAD[0]!;
    const blockedId = randomUUID();
    const blocked = await service.start("owner", blockedId, "sehpa arıyorum");
    const again = await service.start("owner", blockedId, "sehpa arıyorum");
    check("B4 tutulan soru için ikinci bir ücretli çağrı yapılmaz", blocked.question === null && again.question === null && questionCalls === before + 1, `çağrı ${questionCalls - before}`);
    const stored = await store.read(blockedId, "owner");
    check(
      "B5 tutulan soru geçmişe yazılmaz, hangi kuralın tuttuğu saklanır",
      Boolean(stored) && stored!.history.length === 0 && stored!.calls.some((call) => call.stage === "question_rejected:app_owned_budget"),
      JSON.stringify(stored?.calls.map((call) => call.stage)),
    );
    check("B6 kural adı ve iç kayıt tarayıcıya gitmez", !/question_rejected|app_owned/.test(JSON.stringify(blocked)), "");
  } finally {
    await rm(root, { recursive: true, force: true });
  }

  /* C — kaynak kapısı */
  const source = (await readFile(path.join(__dirname, "../src/server/request-understanding/engine/conversation.ts"), "utf8"))
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  const guardAt = source.indexOf("reviewAssistantQuestion({ question: q");
  const pendingAt = source.indexOf("c.pending = { id: randomUUID(), question:");
  check("C1 servis soruyu beklemeye almadan önce bekçiyi çağırır", guardAt > 0 && pendingAt > guardAt && source.slice(guardAt, pendingAt).includes("if (!verdict.ok)"), `${guardAt}/${pendingAt}`);
  check("C2 soru beklemeye yalnız tek yerde alınır", source.split("c.pending = { id: randomUUID()").length === 2, "");

  console.log(failures.length === 0 ? `PASSED ${total} / ${total}` : `FAILED ${failures.length} / ${total}`);
  if (failures.length > 0) process.exitCode = 1;
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
