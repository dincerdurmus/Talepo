/**
 * İSTENEN ŞEYİN ROLÜ — tek yetkili tanım (KB-12, 2026-08-24; rol sınıflaması 1G).
 *
 * Bu modül iki soruyu birden yanıtlar ve ikisi de "bağlacın SAĞINDA duran şey
 * nedir?" sorusunun parçasıdır:
 *
 *   1) KONUMSAL rol — istenen şey üst ürünün modeli olamaz
 *      (`isRequestedItemNotModel`, KB-12).
 *   2) SEMANTİK rol — istenen şey bütün bir ürün mü, bir bileşen/aksesuar mı,
 *      yoksa bir hizmet mi (`classifyRequestedTargetRole`, 1G).
 *
 * Kural hem `understand-request.ts` hem `build-state.ts` hem `part-relation.ts`
 * hem de `semantic-subject.ts` tarafından kullanılır; üç yerde birden
 * tanımlanmasın diye tek adres burasıdır. `semantic-subject.ts` doğrudan
 * buradan okur: `understand-request.ts` zaten `semantic-subject.ts`'i içe
 * aktardığı için ters yönde bir içe aktarım döngü yaratırdı.
 *
 * Bu modül YENİ BİR PARALEL SÖZLÜK KURMAZ. Rol sözcük dağarcığının tamamı —
 * parça, aksesuar ve hizmet lemmaları — daha önce `semantic-subject.ts`
 * içinde dağınık duruyordu ve BURAYA TAŞINDI; `semantic-subject.ts` artık
 * onları buradan içe aktarır. Kanonik taksonomi hâlâ üstün yetkidir: sözlük
 * yalnız taksonomide düğümü OLMAYAN baş sözcükler için konuşur.
 */
import {
  classifyTaxonomyPhrase,
  isCanonicalWholeProductPhrase,
  listCanonicalPhraseNodeTypes,
} from "@/lib/taxonomy/phrase-classification";
import { getTaxonomyAncestorIds } from "@/lib/taxonomy";

/** Türkçe katlama — rol kuralı için (KB-12). */
export function foldRoleToken(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/[çÇ]/g, "c")
    .replace(/[ğĞ]/g, "g")
    .replace(/[ıİ]/g, "i")
    .replace(/[öÖ]/g, "o")
    .replace(/[şŞ]/g, "s")
    .replace(/[üÜ]/g, "u");
}

/**
 * İSTENEN ŞEY, ÜST ÜRÜNÜN MODELİ OLAMAZ (KB-12, 2026-08-24).
 *
 * Türkçede uyumluluk bağlacı "için" cümleyi ikiye böler: solunda parçanın ait
 * olduğu ÜST ÜRÜN, sağında İSTENEN ŞEY durur. Model, üst ürünü niteler; bu
 * yüzden yalnızca bağlacın sağında geçen bir jeton model olamaz.
 *
 * Ölçülen hata: "Arçelik bulaşık makinesi için rezistans arıyorum" →
 * `model = "rezistans"`, "Siemens ankastre fırın için termostat lazım" →
 * `model = "termostat"`. Siemens vakasında parça kataloğu "termostat"ı zaten
 * PARÇA olarak tanıyordu; aynı jeton iki rol birden üstleniyordu.
 *
 * Kural kelimeye özel DEĞİL, konumsaldır — yeni parça adları için liste
 * güncellemesi gerektirmez. `isProductTypePhrase` guard'ının kardeşidir:
 * o "bu şey NE" sorusunu, bu "bu şey KİMİN İÇİN" sorusunu korur.
 *
 * Bağlaç yoksa kural uygulanmaz ("Dyson V15 filtresi" → V15 model kalır).
 * Jeton bağlacın solunda da geçiyorsa model olmaya devam eder
 * ("Heidelberg SM 74 için …" → SM 74 solda, korunur).
 */
export function isRequestedItemNotModel(input: string, token: string): boolean {
  const hay = foldRoleToken(String(input ?? ""));
  const needle = foldRoleToken(token).trim();
  if (!hay.trim() || !needle) return false;
  const match = hay.match(/(^|[^a-z0-9])icin([^a-z0-9]|$)/);
  if (!match || match.index == null) return false;
  const before = hay.slice(0, match.index);
  const after = hay.slice(match.index);
  if (after.includes(needle) && !before.includes(needle)) return true;

  /**
   * SENTEZLENMİŞ JETON — ilişkinin İKİ YAKASINI birden kapsayan aday (1B).
   *
   * Kimlik katmanı bitişik olmayan sözcükleri birleştirip aday model
   * üretebiliyor. Ölçülen uydurmalar:
   *   "Bosch kampanya için destek arıyorum" → model = "kampanya destek"
   *   "Bosch acil için servis arıyorum"     → model = "acil servis"
   * İkisi de metinde HİÇ geçmez; "kampanya"/"acil" solda, "destek"/"servis"
   * sağdadır. Bütün olarak arandığında bulunamadıkları için yukarıdaki
   * kontrolden kaçıyorlardı.
   *
   * Model üst ürünü niteler; üst ürün ise bağlacın SOLUNDA durur. Bu yüzden
   * adayın herhangi bir sözcüğü yalnız SAĞDA geçiyorsa aday ilişki sınırını
   * ihlal ediyordur ve model olamaz.
   *
   * Solda da geçen jetonlar korunur: "Heidelberg SM 74 için …" → "sm" ve "74"
   * solda, model bozulmaz.
   */
  const parts = needle.split(/[^a-z0-9]+/).filter(Boolean);
  if (parts.length < 2) return false;
  return parts.some((w) => after.includes(w) && !before.includes(w));
}

/* ------------------------------------------------------------------ *
 *  ROL SÖZCÜK DAĞARCIĞI — `semantic-subject.ts` içinden taşındı (1G)  *
 * ------------------------------------------------------------------ */

/** Component / spare-part lexicon (generic Turkish) */
export const PART_LEMMAS = [
  "tampon",
  "far",
  "ayna",
  "filtre",
  "kapak",
  "motor",
  "pompa",
  "merdane",
  "balata",
  "kart",
  "parça",
  "parca",
  "yedek parça",
  "yedek parca",
  "kablo",
  "adaptör",
  "adaptor",
  "hazne",
  "batarya",
  "akü",
  "aku",
  "mandren",
  "radyatör",
  "radyator",
  "egzoz",
  "disk",
  "kampana",
  "amortisör",
  "amortisor",
  "rot",
  "şanzıman",
  "sanziman",
  "debriyaj",
  "fren",
  "rulman",
  "şarj adaptörü",
  "sarj adaptoru",
  "şarj adaptoru",
  "sarj adaptörü",
  "conta",
  "rezistans",
  "kulp",
  "kulp",
  "zincir",
  "röle",
  "role",
  "yağmurluk",
  "yagmurluk",
] as const;

export const ACCESSORY_LEMMAS = [
  /** 98+ Faz I: "kask" koruyucu aksesuardır — motosiklet kaskı bütün araç
   * sanılıyordu (ölçüldü). */
  "kask",
  "kılıf",
  "kilif",
  "stand",
  "aparat",
  "çanta",
  "canta",
  "aksesuar",
  "uzatma",
  "başlık",
  "baslik",
  "şarj",
  "sarj",
  "çeki demiri",
  "ceki demiri",
  "tavan bagaj",
  "tavan / bagaj",
  "bagaj sistemi",
  "yağmurluk",
  "yagmurluk",
  "zincir",
] as const;

export const SERVICE_LEMMAS = [
  "bakım",
  "bakim",
  "onarım",
  "onarim",
  "tamir",
  "boyama",
  /**
   * "boya" BU LİSTEDEN ÇIKARILDI (2026-09-25).
   *
   * Yalın "boya" Türkçede bir ÜRÜNDÜR: akrilik boya, saç boyası, ayakkabı
   * boyası, kuru boya kalemi, iç cephe boyası. Hizmet olan şey EYLEMDİR —
   * boyaMA, boyaTMAK, badana. Sözcük hizmet sözlüğünde kaldığı sürece bir boya
   * ÜRÜNÜ talebinin öznesi SERVICE oluyordu ve genel hizmet pazarı onu EMİN
   * biçimde `services` köküne bağlıyordu. Ölçüldü (`qa/open-set`, dev yarısı):
   * "Ayakkabı boyası arıyorum, 50 adet" → services 0.86; boya tedarikçisi o
   * talebi hiç görmüyor, boyacı ustası ise işine yaramayan bir talep görüyordu.
   *
   * Hizmet tarafı kaybolmaz: "boyama" burada, "badana" hemen altta, "boyat"
   * çekimi ise bu modülün fiil bacağında zaten aranıyor.
   */
  "badana",
  "montaj",
  "kurulum",
  "kaplama",
  "servis",
  "revizyon",
  "temizlik",
  /** 98+ Faz I (2026-09-01): "Evden eve nakliye arıyorum" hizmet dilidir;
   * lemma eksik olduğu için kind PRODUCT çıkıyordu (ölçüldü). */
  "nakliye",
  "nakliyat",
  /**
   * Destek, danışmanlık ve hizmet de hizmettir (1G). Taksonomi bunu zaten
   * böyle adlandırıyor: technology/yazilim-gelistirme altında "Bakım /
   * destek sözleşmesi" ve "Yazılım danışmanlığı" SERVICE_TYPE yapraklarıdır.
   * Sözcükler hizmet dilinin tek yetkili yerine eklendi; paralel bir liste
   * kurulmadı.
   */
  "destek",
  "danışmanlık",
  "danismanlik",
  "hizmet",
  /**
   * Hizmetin kendisini ya da hizmeti veren rolü adlandıran sözcükler (1I).
   * "BMW için ekspertiz", "düğün fotoğrafçısı", "özel ders öğretmeni" birer
   * hizmet talebidir; sözcükler müşteri cümlesi değil, hizmet dilinin
   * parçasıdır ve tek yetkili hizmet sözlüğüne eklendi.
   */
  "ekspertiz",
  "entegrasyon",
  "fotoğrafçı",
  "fotografci",
  "öğretmen",
  "ogretmen",
  "ders",
  /**
   * "emlakçı" AYNI SINIFTIR ama ölçülünce eksikti (kapsam kapanışı,
   * 2026-08-25). "Evimi kiraya vermek için emlakçı arıyorum" cümlesinde
   * hedefin rolü UNKNOWN kalıyor, bu yüzden hedef kendi kategorisini
   * üretemiyor ve I45e gereği SOLDAKİ kullanım bağlamının kategorisi
   * (real-estate) ayakta kalıyordu: talep, aracı arayan kişiyi ev satın
   * almak isteyenlerin havuzuna gönderiyor ve ona ilan türü / oda sayısı
   * soruyordu. "emlakçı" bir MÜLK değil, bir hizmet sağlayıcı adıdır.
   */
  /** 98+ Faz I: "muhasebeci" da hizmet sağlayıcı rol adıdır (ölçüldü:
   * "Muhasebeci arıyorum aylık" UNKNOWN kalıyordu). */
  "muhasebeci",
  "tamirci",
  "usta",
  "değişim",
  "degisim",
  "emlakçı",
  "emlakci",
  /**
   * MESLEK ADLARI DA HİZMETTİR (ölçüldü 2026-12-13). 87 meslek ve hizmet
   * cümlesinin 68'i hizmet sayılmıyordu: "avukat arıyorum", "tesisatçı
   * arıyorum", "kuaför arıyorum" kategorisiz kalıyor, metin önceki bir
   * talepten geliyorsa o talebin kategorisini devralıyordu (canlıda görüldü:
   * yazılım talebinden sonra "avukat arıyorum" Teknoloji'de kaldı).
   *
   * Yalnız hizmeti VEREN kişiyi adlandıran ve ürün adına önek olmayan
   * sözcükler eklendi. Bilerek dışarıda kalanlar: sağlık meslekleri (kendi
   * kökleri var, karar asistana kalır), zaten doğru köke giden "yazılımcı",
   * "lastikçi", "marangoz", "tornacı", ve ürün adına önek olan "garson"
   * ("garsoniyer" bir dairedir).
   */
  "avukat",
  "hukuk bürosu",
  "hukuk burosu",
  "mali müşavir",
  "mali musavir",
  "noter",
  "tercüman",
  "tercuman",
  "çevirmen",
  "cevirmen",
  "mimar",
  "mühendis",
  "muhendis",
  "grafiker",
  "tasarımcı",
  "tasarimci",
  "programcı",
  "programci",
  "danışman",
  "danisman",
  "sigortacı",
  "sigortaci",
  "temizlikçi",
  "temizlikci",
  "nakliyeci",
  "boyacı",
  "boyaci",
  "tesisatçı",
  "tesisatci",
  "çilingir",
  "cilingir",
  "bahçıvan",
  "bahcivan",
  "aşçı",
  "asci",
  "şoför",
  "sofor",
  "kuaför",
  "kuafor",
  "berber",
  "terzi",
  "kurye",
  "fayansçı",
  "fayansci",
  "sıvacı",
  "sivaci",
  "parkeci",
  "camcı",
  "camci",
  "kameraman",
  "güvenlik görevlisi",
  "guvenlik gorevlisi",
  "bekçi",
  "bekci",
  "ilaçlama",
  "ilaclama",
  "kaynakçı",
  "kaynakci",
  "catering",
  "acente",
  "ajans",
  /* "bebek bakıcısı" bebek ürünü sanılıyordu, "ingilizce kursu" kategorisizdi (ölçüldü). */
  "bakıcı",
  "bakici",
  "kurs",
  "kaportacı",
  "kaportaci",
  /* "yıkama" bilerek yok: "Kärcher halı yıkama" ve "Kärcher basınçlı yıkama"
   * birer makinedir; sözcük eklenince ikisi de hizmete kaydı (ölçüldü). */
] as const;

/* ------------------------------------------------------------------ *
 *  SEMANTİK ROL — bütün ürün / bileşen / hizmet                       *
 * ------------------------------------------------------------------ */

export type RequestedTargetRole =
  | "WHOLE_PRODUCT"
  | "COMPONENT_OR_ACCESSORY"
  | "SERVICE"
  | "UNKNOWN";

/** Kanonik teknoloji kök kategorisi — taksonomi kök kimliğiyle aynı slug. */
const TECHNOLOGY_DOMAIN = "technology";

export type RequestedTargetRoleVerdict = {
  role: RequestedTargetRole;
  /**
   * Baş sözcüğün adlandırdığı uzmanlık alanı (varsa). Yalnız rol sözlüğünden
   * gelir; taksonomiden çözülen ifadelerde alan kanonik düğümden okunur.
   */
  domain: string | null;
  /** Rolü belirleyen Türkçe baş sözcüğün katlanmış hâli. */
  head: string | null;
  confidence: number;
  provenance:
    | "ROLE_HEAD_VOCABULARY"
    | "TAXONOMY_PHRASE"
    | "TAXONOMY_HEAD"
    | "NONE";
  evidence: string[];
};

/**
 * TAKSONOMİDE DÜĞÜMÜ OLMAYAN BAŞ SÖZCÜKLERİN ROLÜ — küçük, merkezî, tek
 * yetkili sözlük (1G).
 *
 * Ölçüm: `yazılım`, `uygulama`, `sistem`, `modül`, `eklenti`, `tema`,
 * `entegrasyon`, `bağlantı`, `destek`, `kurulum`, `servis` sözcüklerinin
 * HİÇBİRİ 2151 düğümlük kanonik ağaçta bir düğüm değildir. Kanonik veri bu
 * ayrımı bugün yapamıyor; bu yüzden ayrım burada, TEK yerde ve baş sözcük
 * düzeyinde tanımlanır — kategori regex'i başka bir katmana taşınmaz,
 * müşteri cümleleri üretim koduna yazılmaz.
 *
 * `entegrasyon`, `bağlantı`, `paket` gibi rolü gerçekten belirsiz sözcükler
 * KASITLI olarak dışarıdadır: onlar `UNKNOWN` kalır, talep düşmez, yalnız
 * kesinlik iddia edilmez.
 */
const HEAD_ROLE_VOCABULARY: ReadonlyArray<
  readonly [string, RequestedTargetRole, string]
> = [
  // Bütün dijital ürün — "muhasebe yazılımı", "CRM uygulaması", "ERP sistemi".
  ["yazilim", "WHOLE_PRODUCT", TECHNOLOGY_DOMAIN],
  ["uygulama", "WHOLE_PRODUCT", TECHNOLOGY_DOMAIN],
  ["sistem", "WHOLE_PRODUCT", TECHNOLOGY_DOMAIN],
  ["program", "WHOLE_PRODUCT", TECHNOLOGY_DOMAIN],
  ["platform", "WHOLE_PRODUCT", TECHNOLOGY_DOMAIN],
  // Dijital bileşen / eklenti — bütün üründen ayrı roldür.
  ["modul", "COMPONENT_OR_ACCESSORY", TECHNOLOGY_DOMAIN],
  ["eklenti", "COMPONENT_OR_ACCESSORY", TECHNOLOGY_DOMAIN],
  ["tema", "COMPONENT_OR_ACCESSORY", TECHNOLOGY_DOMAIN],
  ["uzanti", "COMPONENT_OR_ACCESSORY", TECHNOLOGY_DOMAIN],
  ["baglayici", "COMPONENT_OR_ACCESSORY", TECHNOLOGY_DOMAIN],
];

/**
 * Bu sözcüklerin ADLANDIRDIĞI uzmanlık alanı (1I).
 *
 * "ERP sistemi" bir yazılım ürünüdür ve kanonik ağaçta düğümü yoktur; alanı
 * anlatan tek şey baş sözcüğün kendisidir. Alan bilgisi bu yüzden rol
 * sözlüğünün YANINDA durur — ikinci bir eşleme tablosu kurulmaz. Slug,
 * kanonik taksonominin kök kategori kimliğidir; sapma olursa invariant
 * gürültülü biçimde kırılır.
 */
const ROLE_VOCABULARY_DOMAIN: ReadonlyMap<string, string> = new Map(
  HEAD_ROLE_VOCABULARY.map(([head, , domain]) => [head, domain] as const),
);

/**
 * SAĞLAYICI ADLARI — rolü kendi üstlerine almazlar.
 *
 * "danışmanlık firması" bir firma değil, bir danışmanlık talebidir; "montaj
 * ustası" bir usta değil, bir montaj talebidir. Bu sözcükler baş konumunda
 * görüldüğünde rol soldaki sözcüğe devredilir.
 */
const PROVIDER_HEADS: ReadonlySet<string> = new Set([
  "firma",
  "sirket",
  "usta",
  "ekip",
  "ajans",
]);

/** İstek kuyruğu ve bağlaçlar — baş sözcük taraması bunlarda durur. */
const TAIL_TOKENS: ReadonlySet<string> = new Set([
  "ariyorum",
  "arıyorum",
  "ariyoruz",
  /* Sık yazım hataları (ölçüldü 2026-12-13, açık küme): "tamircisi arıyrum"
   * cümlesinde baş isim fiilde kalıyor ve hizmet okunmuyordu. */
  "ariyrum",
  "ariyom",
  "ariorum",
  "ariyorm",
  "lazim",
  "istiyorum",
  "istiyoruz",
  "gerekiyor",
  "gerek",
  "alacagim",
  "alicam",
  /**
   * Satın-alma fiilleri de istek kuyruğudur (2026-08-30): "araba lastiği
   * almak istiyorum" cümlesinde baş isim "almak" değil "lastik"tir. Bunlar
   * eklenmeden geriye tarama fiilde duruyor ve baş isim hiç bulunmuyordu.
   */
  "almak",
  "kiralamak",
  /** 98+ Faz I: aciliyet/selamlama sözleri de istek kuyruğudur — "… acil",
   * "Merhaba, …" baş taramasını ve kanonik ifade adayını bozuyordu. */
  "acil",
  /** 98+ Part IV: periyot sıfatları baş olamaz ve hizmet başlığını bozmaz
   * ("villa temizliği haftalık" ölçüldü). */
  "haftalık",
  "haftalik",
  "aylık",
  "aylik",
  "günlük",
  "gunluk",
  "yıllık",
  "yillik",
  "saatlik",
  "merhaba",
  "selam",
  "bakiyorum",
  "bakıyorum",
  "lütfen",
  "lutfen",
  "satin",
  "yaptirmak",
  "olsun",
  "olmasin",
  "icin",
  "ve",
  "veya",
  "ile",
  "ya",
]);

/**
 * İSTEK FİİLLERİNDE BİR HARF HATA PAYI (ölçüldü 2026-12-13, açık küme).
 * "arıyoum", "yapırmak" gibi tek harflik yazım hataları baş taramasını fiilde
 * durduruyor ve hizmet cümlesi ürün köküne gidiyordu. Pay yalnız uzun istek
 * fiillerine tanınır; ürün sözcükleri bu listede olmadığı için etkilenmez.
 */
const FUZZY_TAIL_VERBS = ["ariyorum", "ariyoruz", "istiyorum", "istiyoruz", "yaptirmak", "gerekiyor"] as const;
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (la > lb) i++; else if (lb > la) j++; else { i++; j++; }
  }
  return edits + (la - i) + (lb - j) <= 1;
}
function isTailToken(form: string): boolean {
  if (TAIL_TOKENS.has(form)) return true;
  return form.length >= 7 && FUZZY_TAIL_VERBS.some((verb) => withinOneEdit(form, verb));
}


const ROLE_BY_HEAD: ReadonlyMap<string, RequestedTargetRole> = new Map([
  ...HEAD_ROLE_VOCABULARY.map(([h, r]) => [h, r] as const),
  ...PART_LEMMAS.map(
    (l) => [foldRoleToken(l), "COMPONENT_OR_ACCESSORY"] as const,
  ),
  ...ACCESSORY_LEMMAS.map(
    (l) => [foldRoleToken(l), "COMPONENT_OR_ACCESSORY"] as const,
  ),
  ...SERVICE_LEMMAS.map((l) => [foldRoleToken(l), "SERVICE"] as const),
]);

const MAX_ROLE_HEAD_WORDS = Math.max(
  ...[...ROLE_BY_HEAD.keys()].map((head) => head.split(/\s+/u).length),
);

/**
 * Bir sözcüğün olası kök biçimleri — Türkçe iyelik eki ve ünsüz yumuşaması.
 *
 * "yazılımı→yazılım", "modülü→modül", "eklentisi→eklenti", "desteği→destek",
 * "ayağı→ayak", "danışmanlığı→danışmanlık". Adaylar sırayla denenir ve
 * BİLİNEN ilk biçim kabul edilir; hiçbiri bilinmiyorsa sözcük olduğu gibi
 * kalır, uydurma kök üretilmez.
 */
function headForms(word: string): string[] {
  const w = foldRoleToken(word).replace(/[^a-z0-9]+$/u, "");
  if (!w) return [];
  const out = [w];
  if (/g[iu]$/u.test(w) && w.length > 3) out.push(`${w.slice(0, -2)}k`);
  if (/(?:si|su)$/u.test(w) && w.length > 3) out.push(w.slice(0, -2));
  if (/[iu]$/u.test(w) && w.length > 2) out.push(w.slice(0, -1));
  return out;
}

const NONE: RequestedTargetRoleVerdict = {
  role: "UNKNOWN",
  domain: null,
  head: null,
  confidence: 0,
  provenance: "NONE",
  evidence: [],
};

function roleForNodeTypes(types: readonly string[]): RequestedTargetRole {
  if (!types.length) return "UNKNOWN";
  if (types.includes("SERVICE_TYPE") && !types.some((t) => t !== "SERVICE_TYPE")) {
    return "SERVICE";
  }
  if (types.includes("PART_TYPE") && !types.some((t) => t !== "PART_TYPE")) {
    return "COMPONENT_OR_ACCESSORY";
  }
  return "UNKNOWN";
}

/**
 * İSTENEN ŞEYİN SEMANTİK ROLÜ — tek kanonik sınıflandırıcı (1G).
 *
 * Kanıt sırası ve gerekçesi:
 *
 *   1) TÜRKÇE BAŞ SÖZCÜK. Ad tamlamasında baş SONDADIR: "muhasebe yazılımı"
 *      bir yazılımdır, "e-fatura modülü" bir modüldür, "destek ayağı" bir
 *      ayaktır. Baş sözcüğün rolü bilinmiyorsa karar taksonomiye devredilir.
 *      Sağlayıcı adları ("firma", "usta") baş sayılmaz, rol soluna geçer.
 *   2) İFADENİN TAMAMI kanonik taksonomide. Bütün adaylar değerlendirilir;
 *      bir ifade herhangi bir kategoride bütün ürün adıysa bütün üründür.
 *   3) BAŞ SÖZCÜK kanonik taksonomide.
 *   4) Hiçbiri değilse `UNKNOWN` — bu bir RET DEĞİLDİR. Talep düşmez;
 *      yalnız kesinlik iddia edilmez.
 *
 * Sıra bilerek böyledir: taksonomi "danışmanlık"ı bir SUBCATEGORY olarak
 * tutar ve tek başına sorulursa "bütün ürün" gibi görünür; oysa baş sözcük
 * onu hizmet olarak adlandırır (ölçüldü).
 */
export function classifyRequestedTargetRole(
  phrase: string,
): RequestedTargetRoleVerdict {
  const t = String(phrase ?? "").trim();
  if (!t) return NONE;
  const tokens = t.split(/\s+/u).filter(Boolean);

  // (1) Baş sözcük — sondan başa, sağlayıcı adlarını atlayarak. Taramanın
  // DURDUĞU sözcük ifadenin başıdır ve (3) numaralı taksonomi denetimi de
  // aynı sözcüğü kullanır; cümledeki literal son sözcük (çoğu zaman istek
  // fiili) değil. Ölçüldü (2026-08-30): "araba lastiği arıyorum" cümlesinde
  // (3) "arıyorum"u deniyor ve taksonomiye baş isim hiç sorulmadan NONE
  // dönüyordu; aynı ifade fiilsiz verilince TAXONOMY_HEAD buluyordu.
  let headToken: string | null = null;
  for (let i = tokens.length - 1; i >= 0; i--) {
    /**
     * SAYI/SPEC JETONU BAŞ OLAMAZ (98+ Faz I, 2026-09-01). Türkçe ad
     * tamlamasının başı bir SÖZCÜKTÜR; "205/55", "R16", "12000" gibi rakam
     * içeren ölçü/spec jetonları başı gizler. Ölçüldü: "Araba lastiği
     * arıyorum 205/55 R16" cümlesinde baş taraması "R16"da durup NONE
     * dönüyor, gerçek baş "lastik" taksonomiye hiç sorulmadan NONE dönüyordu.
     * Kural kelimeye özel DEĞİLDİR: rakam içeren jeton atlanır, karar bir
     * sonraki gerçek sözcüğe kalır.
     */
    if (/\d/.test(tokens[i] ?? "")) continue;
    /** Sayıyı izleyen kısa birim jetonu ("100 kVA") da baş olamaz (98+
     *  Faz I): tarama birimde durup gerçek başı gizliyordu (ölçüldü,
     *  "Jeneratör arıyorum 100 kVA"). */
    if ((tokens[i] ?? "").length <= 4 && /\d/.test(tokens[i - 1] ?? "")) {
      continue;
    }
    /**
     * FİİL KUYRUĞU EKİ (98+ Faz I, 2026-09-01): "aryorum" (typo), "arıyom"
     * (konuşma) TAIL_TOKENS'ta yoktur ama yapıca istek fiilidir; baş
     * sayılırsa gerçek baş isim taksonomiye hiç sorulmuyor ve araç/ürün
     * çöküşü doğuyordu (ölçüldü: "Araba lastği aryorum" → VEHICLE).
     * ≥6 harfli, yorum/iyom ekiyle biten jeton baş olamaz.
     */
    if (
      (tokens[i] ?? "").length >= 6 &&
      /(?:yorum|iyom)$/u.test(foldRoleToken(tokens[i] ?? ""))
    ) {
      continue;
    }
    /**
     * EDAT NESNESİ BAŞ OLAMAZ (98+ Part IV, 2026-09-01). "için"in hemen
     * solundaki jeton edatın nesnesidir — kullanım bağlamı, istenen şey
     * değil. Ölçüldü: "Klima arıyorum salon için" cümlesinde baş "salon"
     * seçilip ürün kanalına iniyordu; gerçek baş "klima"dır. Kural
     * konumsaldır, kelimeye özel değildir.
     */
    {
      const nextFold = foldRoleToken((tokens[i + 1] ?? "").replace(/[^\p{L}\p{N}]+/gu, ""));
      if (nextFold === "için" || nextFold === "icin") continue;
    }
    const forms = headForms(tokens[i] ?? "");
    if (!forms.length) continue;
    if (forms.some((f) => isTailToken(f))) continue;
    if (forms.some((f) => PROVIDER_HEADS.has(f))) continue;
    /**
     * FİİL SONRASI HİZMET BAŞI SEÇİLMEZ (98+ Part IV): istek fiilinin
     * SAĞINDA kalan sözlük SERVICE başı eşlik eden spektir ("akvaryum
     * arıyorum ... kurulum"); tarama gerçek başı bulmak için sola devam
     * eder. Konum kuralının jeton-düzeyi karşılığıdır.
     */
    const isPostVerbServiceHead =
      i > 0 &&
      forms.some((f) => ROLE_BY_HEAD.get(f) === "SERVICE") &&
      (() => {
        const verbIdx = tokens.findIndex((tok) =>
          /^(?:arıyorum|ariyorum|aryorum|arıyom|ariyom|lazım|lazim|istiyorum|istiyom|bakıyorum|bakiyorum|bakıyom)$/iu.test(
            (tok ?? "")
              .replace(/[^\p{L}\p{N}]+/gu, "")
              .toLocaleLowerCase("tr-TR"),
          ),
        );
        return verbIdx >= 0 && verbIdx < i;
      })();
    if (isPostVerbServiceHead) continue;
    // Compound heads share the same vocabulary as single-word heads. Reading
    // only "demiri"/"bagajı" loses the role of "çeki demiri"/"tavan bagajı".
    const phraseForms = Array.from(
      { length: Math.min(MAX_ROLE_HEAD_WORDS, i + 1) },
      (_, offset) => {
        const prefix = tokens.slice(i - offset, i).map(foldRoleToken).join(" ");
        return forms.map((form) => [prefix, form].filter(Boolean).join(" "));
      },
    ).reverse().flat();
    for (const f of phraseForms) {
      const role = ROLE_BY_HEAD.get(f);
      if (role) {
        const namedProduct = tokens.slice(0, i + 1).join(" ");
        // A complete catalog product ("beton pompası") is stronger than
        // the component meaning of its head ("pompa"). Explicit part and
        // service nodes remain governed by their own role.
        const types = i > 0 && role === "COMPONENT_OR_ACCESSORY"
          ? listCanonicalPhraseNodeTypes(namedProduct)
          : [];
        if (types.includes("PRODUCT_TYPE") &&
          !types.includes("PART_TYPE") && !types.includes("SERVICE_TYPE")) {
          return { role: "WHOLE_PRODUCT", domain: null, head: null,
            confidence: 0.9, provenance: "TAXONOMY_PHRASE", evidence: [namedProduct] };
        }
        return {
          role,
          domain: ROLE_VOCABULARY_DOMAIN.get(f) ?? null,
          head: f,
          confidence: 0.8,
          provenance: "ROLE_HEAD_VOCABULARY",
          evidence: [tokens.slice(i + 1 - f.split(/\s+/u).length, i + 1).join(" ") || f],
        };
      }
    }
    // Baş sözcük bulundu ama rolü sözlükte yok — karar taksonomiye kalır.
    headToken = tokens[i] ?? null;
    break;
  }

  // (2) İfadenin tamamı kanonik taksonomide — istek kuyruğu SOYULARAK da
  // denenir. "360 kamera almak istiyorum" cümlesinde kanonik ifade "360
  // kamera"dır; kuyruk fiilleri taksonomi araması yapılmadan önce atılmazsa
  // çok sözcüklü kanonik adlar hiç bulunamıyordu (ölçüldü 2026-08-30).
  let coreEnd = tokens.length;
  while (coreEnd > 0) {
    /**
     * Kuyruktaki rakamlı ölçü/spec jetonları da soyulur (98+ Faz I):
     * "araba lastiği arıyorum 205/55 R16" için kanonik aday "araba
     * lastiği"dir. Tam ifade adayı (t) zaten rakamlı hâliyle deneniyor;
     * burada yalnız EK aday üretilir, bilgi kaybolmaz.
     */
    if (/\d/.test(tokens[coreEnd - 1] ?? "")) {
      coreEnd--;
      continue;
    }
    if (
      (tokens[coreEnd - 1] ?? "").length <= 4 &&
      /\d/.test(tokens[coreEnd - 2] ?? "")
    ) {
      // Sayıyı izleyen kısa birim jetonu ("100 kVA") kuyruktan soyulur.
      coreEnd--;
      continue;
    }
    if (
      (tokens[coreEnd - 1] ?? "").length >= 6 &&
      /(?:yorum|iyom)$/u.test(foldRoleToken(tokens[coreEnd - 1] ?? ""))
    ) {
      coreEnd--;
      continue;
    }
    {
      // Edat nesnesi kuyruktan da soyulur ("… salon için" → "salon" düşer).
      const nextFold = foldRoleToken((tokens[coreEnd] ?? "").replace(/[^\p{L}\p{N}]+/gu, ""));
      if (nextFold === "için" || nextFold === "icin") {
        coreEnd--;
        continue;
      }
    }
    const forms = headForms(tokens[coreEnd - 1] ?? "");
    if (forms.length && forms.some((f) => isTailToken(f))) {
      coreEnd--;
      continue;
    }
    break;
  }
  const corePhrase =
    coreEnd > 0 && coreEnd < tokens.length
      ? tokens.slice(0, coreEnd).join(" ")
      : null;
  /**
   * SON YAN CÜMLE DE ADAYDIR (98+ Faz I, 2026-09-01): "Merhaba, logo
   * tasarımı arıyorum" cümlesinde kanonik ifade son yan cümlededir;
   * selamlama öbeği bütün-ifade adayını bozuyor ve rol UNKNOWN kalıyordu
   * (ölçüldü).
   */
  const lastClause = (() => {
    const parts = t.split(/[,;:!?]/).map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) return null;
    const last = parts[parts.length - 1]!;
    const lt = last.split(/\s+/u).filter(Boolean);
    let end = lt.length;
    while (end > 0) {
      const w = lt[end - 1] ?? "";
      const forms = headForms(w);
      if (/\d/.test(w) || (forms.length && forms.some((f) => isTailToken(f)))) {
        end--;
        continue;
      }
      if (w.length >= 6 && /(?:yorum|iyom)$/u.test(foldRoleToken(w))) { end--; continue; }
      break;
    }
    const core = end > 0 ? lt.slice(0, end).join(" ") : null;
    return core && core !== t ? core : null;
  })();
  const adaylar = [t, ...(corePhrase ? [corePhrase] : []), ...(lastClause ? [lastClause] : [])];
  for (const aday of adaylar) {

    if (isCanonicalWholeProductPhrase(aday)) {
      return {
        role: "WHOLE_PRODUCT",
        domain: null,
        head: null,
        confidence: 0.9,
        provenance: "TAXONOMY_PHRASE",
        evidence: [aday],
      };
    }
    const phraseRole = roleForNodeTypes(listCanonicalPhraseNodeTypes(aday));
    if (phraseRole !== "UNKNOWN") {
      return {
        role: phraseRole,
        domain: null,
        head: null,
        confidence: 0.85,
        provenance: "TAXONOMY_PHRASE",
        evidence: [aday],
      };
    }
  }

  // (3) Baş sözcük kanonik taksonomide — (1)'in bulduğu baş kullanılır.
  const last = headToken;
  if (last && tokens.length > 1) {
    for (const f of headForms(last)) {
      if (isCanonicalWholeProductPhrase(f)) {
        return {
          role: "WHOLE_PRODUCT",
          domain: null,
          head: f,
          confidence: 0.7,
          provenance: "TAXONOMY_HEAD",
          evidence: [last],
        };
      }
      const role = roleForNodeTypes(listCanonicalPhraseNodeTypes(f));
      if (role !== "UNKNOWN") {
        return {
          role,
          domain: null,
          head: f,
          confidence: 0.7,
          provenance: "TAXONOMY_HEAD",
          evidence: [last],
        };
      }
    }
  }

  return NONE;
}

/** A named component or catalog object cannot be a whole-vehicle request. */
export function requestedTargetBlocksVehicle(phrase: string): boolean {
  const role = classifyRequestedTargetRole(phrase);
  if (role.role === "COMPONENT_OR_ACCESSORY") return true;
  const head = role.head ?? (role.provenance === "TAXONOMY_PHRASE" ? role.evidence[0] : null);
  const node = head ? classifyTaxonomyPhrase(head) : null;
  return Boolean(node && ![node.id, ...getTaxonomyAncestorIds(node.id)].some(
    (id) => id.startsWith("tax:automotive:arac-satin-alma"),
  ));
}

/**
 * FİİL SONRASI HİZMET SÖZCÜĞÜ KUYRUK SPEKİDİR (98+ Part IV, 2026-09-01).
 *
 * Türkçede çekimli istek fiili yüklemi kapatır; ondan SONRA gelen çıplak
 * hizmet adı talebin başı değil, eşlik eden ek istektir. Ölçüldü: "akvaryum
 * arıyorum 100 litre bitkili kurulum" %86 güvenle SERVICE'e çöküyordu —
 * istenen şey akvaryumdur, kurulum spektir. Kural konumsaldır: yalnız
 * (a) istek fiili hizmet sözcüğünden ÖNCE geldiğinde ve (b) fiil öncesi
 * baş HİZMET DEĞİLKEN uygulanır. "servis arıyorum acil" (hizmet fiilden
 * önce) ve "klima montajı yaptırmak istiyorum" etkilenmez. Tek yetkili
 * konum kuralı budur; hem 1G baş denetimi hem niyet sinyalleri buradan
 * okur — ikinci bir kopya kurulmaz.
 */
export function serviceNounIsPostVerbAuxiliary(
  text: string,
  hitIndex: number,
): boolean {
  const src = String(text ?? "");
  const verbM =
    /(?:^|[^\p{L}\p{N}])(?:arıyorum|ariyorum|aryorum|arıyom|ariyom|lazım|lazim|istiyorum|istiyom|bakıyorum|bakiyorum|bakıyom)(?=[^\p{L}\p{N}]|$)/iu.exec(
      src,
    );
  if (!verbM || verbM.index >= hitIndex) return false;
  const prefix = src.slice(0, verbM.index).trim();
  if (!prefix) return false;
  const pre = classifyRequestedTargetRole(prefix);
  return pre.role !== "SERVICE";
}

/**
 * HİZMET LEMMASI GERÇEKTEN BAŞ MI? (1G)
 *
 * Türkçe ad tamlamasında baş sondadır; hizmet adı bir NİTELEYİCİ olarak da
 * geçebilir. Ölçülen hata: "destek ayağı arıyorum" ve "koltuk destek
 * mekanizması arıyorum" yalnız `destek` lemması eşleştiği için SERVICE
 * oluyordu. Bir hizmet sözcüğünün ardından başka bir ad geliyorsa hizmet o
 * adın niteleyicisidir, talebin kendisi değildir.
 *
 * Ardından gelen sözcük istek kuyruğu, bağlaç, sağlayıcı adı ya da yine bir
 * hizmet adıysa ("bakım desteği", "kurulum hizmeti") lemma baş sayılır.
 */
export function serviceLemmaIsPhraseHead(
  text: string,
  hitIndex: number,
  hitRaw: string,
): boolean {
  if (serviceNounIsPostVerbAuxiliary(text, hitIndex)) return false;
  const rest = String(text ?? "").slice(hitIndex + hitRaw.length);
  const next = rest.match(/[\p{L}\p{N}][\p{L}\p{N}-]*/u);
  if (!next || next.index == null) return true;
  /**
   * Noktalama ad tamlamasını KAPATIR. "Ev için klima servisi, İstanbul
   * Kadıköy" cümlesinde virgülden sonrası ayrı bir öbektir; "İstanbul"
   * hizmetin başı değildir. Noktalama görülürse lemma baş sayılır.
   */
  if (/[,;:.!?()/\n]/u.test(rest.slice(0, next.index))) return true;
  const forms = headForms(next[0]);
  if (!forms.length) return true;
  if (forms.some((f) => isTailToken(f) || PROVIDER_HEADS.has(f))) return true;
  return forms.some((f) => ROLE_BY_HEAD.get(f) === "SERVICE");
}
