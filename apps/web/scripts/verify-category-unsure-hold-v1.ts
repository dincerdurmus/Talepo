/**
 * ONAYSIZ + EMİN OLUNMAYAN KATEGORİ ANINDA YAYINLANMAZ (kurucu kararı, 2026-11-27).
 *
 * "Emin değilse emin gibi davranmasın."
 *
 * NEYİ MÜHÜRLER. Yayınlanan kökün arkasında iki dayanaktan biri olmalıdır:
 * motorun aynı kök için EMİN kararı ya da kullanıcının kategoriyi kendi
 * eliyle seçmesi. İkisi de yoksa talep reddedilmez, kaybolmaz. Kural
 * `requestPublishDisposition` içinde yaşar (tek otorite) ve sunucu şeması onu
 * kullanıcının kendi metninden türettiği kararla besler.
 *
 * 2026-11-28 DEĞİŞİKLİĞİ — BEKLETME YERİNE KATEGORİSİZ YAYIN. Hüküm aynı
 * (`REVIEW` + `category-unconfirmed`), ama sunucu şeması bu hükmü artık
 * inceleme kuyruğuna çevirmez: talebi KATEGORİ İDDİA ETMEDEN yayınlar ve
 * istemcinin göndermek istediği kökü `categoryDowngradedFrom` ile kayda geçer.
 * Sebep ölçümdür (popülasyon simülasyonu, 300 hesap): taleplerin yüzde 11'i
 * bir yöneticinin elle onayını bekledi ve bekleyen kök taleplerin hepsinde
 * öneri zaten doğruydu. Mühürlenen söz değişmedi: emin olunmayan kök, onaysız
 * hiçbir zaman O KÖKLE yayınlanmaz. D bölümü bu yüzden "inceleme" değil
 * "kategorisiz" bekler; A bölümündeki hüküm tablosu aynen durur.
 *
 * NEYİ KORUR. Kategori onayı yayın için ZORUNLU DEĞİLDİR (2026-09-12): bu
 * kapı hiçbir vakada BLOCK beklemez. Kapsam hükümleri kategori onayıyla
 * atlanamaz. Kategorisiz yayın bu kuralın dışındadır.
 *
 * MUTASYON. `--mutate` kuralı kapatır (hükme kategori kararı verilmez); kapı
 * o durumda KIRMIZI vermek zorundadır. Normal koşu aynı kontrolü kendi içinde
 * de yapar: mutasyon altında hiçbir kontrol düşmüyorsa kapı kördür.
 *
 * SAF: ağ yok, veritabanı yok.
 */
import {
  CATEGORY_DECISION_DIVERGENCE,
  CATEGORY_UNCONFIRMED,
  requestPublishDisposition,
  type PublishDispositionInput,
} from "../src/lib/request-understanding/publish-disposition";
import {
  parseCreateRequestInput,
  readCategoryChosenByUser,
} from "../src/server/request/request-schema";

const MUTATE = process.argv.includes("--mutate");

type Check = { name: string; ok: boolean; detail: string };

/** Kural kapalıyken hüküm: kategori kararı hükme hiç verilmez. */
function disposition(input: PublishDispositionInput, ruleOff: boolean) {
  if (!ruleOff) return requestPublishDisposition(input);
  const withoutRule = { ...input };
  delete withoutRule.categoryDecision;
  return requestPublishDisposition(withoutRule);
}

function payload(
  text: string,
  slug: string,
  name: string,
  categoryResolution?: unknown,
) {
  return {
    title: text.slice(0, 60),
    description: text,
    rawInput: text,
    category: { slug, name },
    city: "İstanbul",
    district: "Kadıköy",
    budgetMax: 10000,
    /* 2026-11-30: sunucu yayını bütçe, konum ve ürün kategorilerinde miktar
       olmadan reddediyor (kurucu kararı); ölçülen kategori kuralı değişmedi. */
    budget: "10000",
    quantity: "1 adet",
    fields: [],
    ...(categoryResolution === undefined
      ? {}
      : {
          discoveryProjection: {
            kind: "discovery_projection",
            version: 1,
            taxonomyNodeIds: [],
            understanding: { categoryResolution },
          },
        }),
  };
}

/**
 * Gerçek sunucu ayrıştırıcısının hükmü.
 *   PUBLISH       — gönderilen kökle anında yayın
 *   UNCATEGORIZED — yayın var, ama kök iddia edilmeden (onaysız kök düşürüldü)
 *   REVIEW        — kategori dışı bir sebeple inceleme
 * Kural kapalıyken (mutasyon) kök düşürme okunmaz: gönderilen kök yayınlanmış
 * sayılır, yani kapının yakalaması gereken kusurun ta kendisi.
 */
function parsedDecision(value: unknown, ruleOff: boolean): "REVIEW" | "PUBLISH" | "UNCATEGORIZED" {
  const parsed = parseCreateRequestInput(value);
  if (parsed.publishHold?.evidence) return "REVIEW";
  if (parsed.categoryDowngradedFrom && !ruleOff) {
    return parsed.category.slug === "unresolved" ? "UNCATEGORIZED" : "PUBLISH";
  }
  return "PUBLISH";
}

function run(ruleOff: boolean): Check[] {
  const checks: Check[] = [];
  const check = (name: string, ok: boolean, detail = "") =>
    checks.push({ name, ok, detail });

  const demand = { requestScope: "DEMAND", scopeConfidence: 0.9 } as const;

  // A — hüküm tablosu (saf fonksiyon)
  const a1 = disposition(
    { ...demand, categoryDecision: { value: "appliances", status: "TENTATIVE" }, publishedCategoryId: "appliances", categoryChosenByUser: false },
    ruleOff,
  );
  check("A1 TENTATIVE kök onaysız → REVIEW", a1.decision === "REVIEW", a1.decision);
  check(
    "A2 kuyruk kaydı sebebi ve iki kökü taşır",
    a1.evidence.includes(CATEGORY_UNCONFIRMED) &&
      a1.evidence.includes("published=appliances") &&
      a1.evidence.includes("engine=appliances:TENTATIVE"),
    a1.evidence.join(","),
  );
  const a3 = disposition(
    { ...demand, categoryDecision: { value: null, status: "UNKNOWN" }, publishedCategoryId: "machinery", categoryChosenByUser: false },
    ruleOff,
  );
  check("A3 motor kararsız, ipucu kökü onaysız → REVIEW", a3.decision === "REVIEW", a3.decision);
  const a4 = disposition(
    { ...demand, categoryDecision: { value: "real-estate", status: "CONFIDENT" }, publishedCategoryId: "furniture", categoryChosenByUser: false },
    ruleOff,
  );
  check("A4 emin karar başka kök, onaysız → REVIEW", a4.decision === "REVIEW", a4.decision);
  const a5 = disposition(
    { ...demand, categoryDecision: { value: "real-estate", status: "CONFIDENT" }, publishedCategoryId: "real-estate", categoryChosenByUser: false },
    false,
  );
  check("A5 emin karar aynı kök → PUBLISH", a5.decision === "PUBLISH", a5.decision);
  const a6 = disposition(
    { ...demand, categoryDecision: { value: "appliances", status: "TENTATIVE" }, publishedCategoryId: "machinery", categoryChosenByUser: true },
    false,
  );
  check("A6 kullanıcı seçtiyse → PUBLISH", a6.decision === "PUBLISH", a6.decision);
  const a7 = disposition(
    { ...demand, categoryDecision: { value: "appliances", status: "TENTATIVE" }, publishedCategoryId: null, categoryChosenByUser: false },
    false,
  );
  check("A7 kategorisiz yayın kuralın dışında → PUBLISH", a7.decision === "PUBLISH", a7.decision);
  const a8 = requestPublishDisposition({ ...demand });
  check("A8 kategori kararı verilmezse hüküm eskisi → PUBLISH", a8.decision === "PUBLISH", a8.decision);
  check(
    "A9 kural hiçbir vakada BLOCK üretmez",
    [a1, a3, a4].every((d) => d.decision !== "BLOCK"),
    [a1, a3, a4].map((d) => d.decision).join(","),
  );

  // B — kapsam hükümleri kategori onayıyla atlanamaz
  const chosen = { categoryDecision: { value: "health", status: "CONFIDENT" }, publishedCategoryId: "health", categoryChosenByUser: true };
  const b1 = requestPublishDisposition({ requestScope: "UNSUPPORTED_PHARMACY", scopeConfidence: 0.95, ...chosen });
  check("B1 kapsam dışı + kullanıcı onayı → BLOCK", b1.decision === "BLOCK", b1.decision);
  const b2 = requestPublishDisposition({ requestScope: "NEEDS_SCOPE_CLARIFICATION", scopeConfidence: 0.5, ...chosen });
  check("B2 kararsız kapsam + kullanıcı onayı → REVIEW", b2.decision === "REVIEW", b2.decision);
  const b3 = requestPublishDisposition({ ...demand, categoryEvidence: [CATEGORY_DECISION_DIVERGENCE], ...chosen });
  check("B3 ayrışma etiketi + kullanıcı onayı → REVIEW", b3.decision === "REVIEW", b3.decision);
  const b4 = requestPublishDisposition({ requestScope: "DEMAND", scopeConfidence: 0.5, ...chosen });
  check("B4 düşük kapsam güveni + kullanıcı onayı → REVIEW", b4.decision === "REVIEW", b4.decision);

  // C — "kullanıcı seçti" işareti eksik ya da bozuk metadata ile doğmaz
  check("C1 fotoğraf yok → hayır", readCategoryChosenByUser(undefined) === false);
  check("C2 dizi → hayır", readCategoryChosenByUser([]) === false);
  check("C3 metin değer → hayır", readCategoryChosenByUser({ understanding: { categoryResolution: { userSelected: "true", userChoice: "evet" } } }) === false);
  check("C4 Talepo karar versin → hayır", readCategoryChosenByUser({ understanding: { categoryResolution: { userSelected: false, userChoice: "defer_to_talepo" } } }) === false);
  check("C5 elle kilit → evet", readCategoryChosenByUser({ understanding: { categoryResolution: { userSelected: true, userChoice: null } } }) === true);
  check("C6 kartta onay → evet", readCategoryChosenByUser({ understanding: { categoryResolution: { userSelected: false, userChoice: "picked_candidate" } } }) === true);

  // D — gerçek sunucu ayrıştırıcısı, kullanıcının kendi metninden
  const sure = "kadıköyde 2+1 kiralık daire 30 bine kadar";
  /* 2026-12-05: "beton mikseri" artık makineye onaylı bağlanıyor (gündelik ürün adları); bu kontroller
     motorun HİÇBİR kök önermediği bir cümle ister. Ev tekstili kurucu kararıyla kök dışıdır. */
  const unsure = "nevresim takımı arıyorum acil";
  const d1 = parsedDecision(payload(sure, "real-estate", "Emlak"), ruleOff);
  check("D1 emin + aynı kök → anında yayın", d1 === "PUBLISH", d1);
  const d2 = parsedDecision(payload(unsure, "appliances", "Beyaz Eşya"), ruleOff);
  check("D2 emin değil + onaysız → kategorisiz yayın", d2 === "UNCATEGORIZED", d2);
  const d3 = parsedDecision(payload(unsure, "appliances", "Beyaz Eşya", { userSelected: false, userChoice: "picked_candidate" }), ruleOff);
  check("D3 emin değil + kartta onay → anında yayın", d3 === "PUBLISH", d3);
  const d4 = parsedDecision(payload(unsure, "machinery", "Makine", { userSelected: true, userChoice: null }), ruleOff);
  check("D4 emin değil + elle seçim → anında yayın", d4 === "PUBLISH", d4);
  const d5 = parsedDecision(payload(unsure, "unresolved", "Belirsiz kategori (sistem)"), ruleOff);
  /* Kurucu, 2026-12-02: ne seçilmiş ne önerilmiş ne de geri çekilmiş bir kökü olan talep incelemeye
     düşer (önceki beklenti anında yayındı). Geri çekilmiş kökü olan D2 eskisi gibi kategorisiz yayınlanır. */
  check("D5 köksüz ve önerisiz yayın → inceleme", d5 === "REVIEW", d5);
  const d6 = parsedDecision(payload(sure, "furniture", "Mobilya"), ruleOff);
  check("D6 emin karar başka kök + onaysız → kategorisiz yayın", d6 === "UNCATEGORIZED", d6);
  /* 2026-12-02: "termos 1 litre" artık emindir (ölçü kararı zayıflatmaz), bu kontrol emin OLMAYAN cümle ister. */
  const d7 = parsedDecision(payload(unsure, "appliances", "Beyaz Eşya", { userSelected: "yes", userChoice: "evet" }), ruleOff);
  check("D7 bozuk fotoğraf onay sayılmaz → kategorisiz yayın", d7 === "UNCATEGORIZED", d7);
  const d8 = parsedDecision(payload("  KADIKÖYDE 2+1 KİRALIK DAİRE 30 bine kadar ", "real-estate", "Emlak"), ruleOff);
  check("D8 büyük harf / boşluk emin kararı bozmaz → anında yayın", d8 === "PUBLISH", d8);

  return checks;
}

console.log("=== verify-category-unsure-hold-v1 ===");
const checks = run(MUTATE);
for (const c of checks) {
  console.log(`${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.ok || !c.detail ? "" : `  [${c.detail}]`}`);
}
const failed = checks.filter((c) => !c.ok).length;

if (MUTATE) {
  console.log(`MUTASYON (kural kapalı): ${checks.length - failed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

/* Kör kapı denetimi: kural kapatıldığında en az bir kontrol düşmeli. */
const mutated = run(true).filter((c) => !c.ok).length;
console.log(`MUTASYON KONTROLÜ: kural kapatılınca ${mutated} kontrol düşüyor`);
const blind = mutated === 0;
console.log(`${checks.length - failed} passed, ${failed + (blind ? 1 : 0)} failed`);
if (failed > 0 || blind) {
  console.error("KIRMIZI — onaysız ve emin olunmayan kök anında yayınlanabiliyor ya da kapı kör.");
  process.exit(1);
}
console.log("YEŞİL — emin olunmayan kök onaysız anında yayınlanmıyor.");
