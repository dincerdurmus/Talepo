/**
 * KANONİK ALAN EVRENİ TABANI — TEK TANIM (2026-09-25 akşam).
 *
 * NEDEN BU DOSYA VAR. Aynı iki sayı DÖRT doğrulayıcıda ayrı ayrı yazılıydı
 * (`verify-common-field-response-v1` E2/E3, `verify-field-response-authority-v1`
 * F2/F3, `verify-generated-field-answer-v1` G2/G3,
 * `verify-nonvalue-answer-authority-v1` H2). Dördü de `CATEGORY_COVERAGE_V1`
 * korpusunu `createTextOnlyState` ile koşup aynı evreni sayıyor; yani tek bir
 * ölçüm dört yerde elle tutuluyordu. Bir taban tazelenip diğerleri
 * güncellenmediğinde CI dört ayrı kırmızı verir ve hangisinin gerçek olduğu
 * belirsizleşir — ölçüldü, 2026-09-25'te tam bu oldu.
 *
 * Sayı değiştiğinde tek yer güncellenir ve gerekçe burada, delta enumerasyonu
 * ile birlikte durur.
 *
 * ── TAZELEME GÜNLÜĞÜ ──────────────────────────────────────────────────────
 *
 * 1306 → 1307 · unknown 975 → 976 (2026-09-25 akşam)
 *
 * Delta `scripts/probe-field-delta.ts` (gitignore'da) ile iki durumda
 * dökülüp diff'lendi. TEK senaryo değişti:
 *
 *   health-04  "Klinik için steril eldiven arıyorum, 100 kutu"
 *     needType  VALUE "part"  →  UNKNOWN
 *     usageArea      (yok)    →  VALUE "Klinik"
 *
 * Sebep bir DÜZELTMEDİR. Eski durumda bu cümle **printing/CONFIDENT**
 * çözülüyordu (ölçüldü: detector=printing/5): matbaa sözlüğü "kutu"
 * sözcüğünü cümlenin her yerinde ürün sayıyordu ve bir kutu steril eldiven
 * MATBAACININ ücretli akışına düşüyordu. Ambalaj sözcüğü artık üretim kanıtı
 * ister (`ai/parser/category`; F holdout kümesinde yanlış EMİN iddia
 * 322 → 0) ve cümle doğru kökte, **health**'te çözülüyor.
 *
 * `usageArea="Klinik"` BENİM HÜKMÜM DEĞİL, DONDURULMUŞ TABANIN HÜKMÜ.
 * `verify-projection-authority-v1` aynı düzeltmeyle 108 → 104 ihlale indi ve
 * düşen dört satırın hepsi health-04'tür: `health-04/usageArea`
 * (attributes+constraints) daha önce "ölçüm evreninden KAYBOLDU" diye ihlal
 * sayılıyordu — yani dondurulmuş fixture o alanı BEKLİYOR ve düzeltme onu geri
 * getirdi; `health-04/needType` (attributes+constraints) ise "dondurulmuş
 * tabanda YOK — açıklanamayan yeni kimlik" diye ihlal sayılıyordu ve düştü.
 * OL-0011 notunun "Klinik kullanım bağlamıdır" cümlesi cümle BAŞKA bir
 * kökteyken yazılmıştı; kürasyonun kendi defteri tersini söylüyor. Karar yine
 * de kurucuya raporda açıkça bildirildi.
 */


/**
 * TABAN TAZELENDİ (2026-11-30) — delta satır satır sayıldı (108 senaryo,
 * 18d5e7b → f809809 karşılaştırması). Kanonik alan 1307 → 1313, varsayılan
 * UNKNOWN 976 → 977, attributes/constraints 295 → 300. Kaynağı 2026-11-30
 * konum ve miktar değişikliği; benim düzeltmelerim sayıyı değiştirmedi:
 *   +city (VALUE) yedi emlak/araç senaryosunda: metinde yazılan il/ilçe artık
 *     kanonik alan (re-01, re-02, re-03, re-04, re-05, re-12, auto-05);
 *     attributes/constraints'e city olarak da girer.
 *   quantity birimiyle saklanır ("1000" → "1000 adet"): print-01, print-03,
 *     furn-02, health-04, home-04, auto-06 ("10 araçlık").
 *   propertyType "Daire" çıkarımı kalktı ("Ev arıyorum" ev ≠ daire): re-06,
 *     re-08 (UNKNOWN +2, attribute −2).
 *   tech-09 "Web sitesi yaptırmak istiyorum": needType software, serviceType
 *     "web sitesi", +platform Web; print-11 serviceType "şirket logosu".
 *   furn-03 "Özel ölçü dolap yaptırmak istiyorum": needType/serviceType düştü,
 *     productType "Özel ölçü dolap".
 * Hiçbir satırda kullanıcının yazmadığı bir değer belirmedi; F4 (varsayılan
 * UNKNOWN cevap yüzeyi üretmez) değişmedi.
 */

/**
 * TABAN TAZELENDİ (2026-11-30, akşam) — tek satır: tech-09 "Web sitesi
 * yaptırmak istiyorum" kurucu kararıyla ("hizmet") services kökündedir;
 * teknolojiye özgü `platform: Web` alanı düştü. 108 senaryo öncesi ve
 * sonrası karşılaştırıldı, başka satır değişmedi. Kanonik alan 1313 → 1312,
 * attributes/constraints 300 → 299, varsayılan UNKNOWN 977 aynı.
 */

/**
 * TABAN TAZELENDİ (2026-12-02) — kurucunun "yalnız ürün adı yazıldıysa hep
 * sorulur" kararıyla beyaz eşya, mobilya, bebek ve ev-mutfak şemalarına
 * `needType` alanı eklendi. 108 senaryo yayındaki kodla (8d64ca7) yan yana
 * döküldü; değişen YALNIZ o alandır, 28 senaryoda:
 *   +needType VALUE "product" (alan yoktu), 25 senaryo: "X arıyorum" yazan
 *     kişinin satın alma niyeti cümlenin kendisidir (`deriveExplicitNeedType`,
 *     kurucu 2026-09-01): re-10, appl-01..05, appl-10..12, furn-01, furn-02,
 *     furn-06, furn-07, baby-01..05, baby-07, home-01..05, home-08.
 *   needType UNKNOWN → VALUE "part", 3 senaryo: furn-04 (masa için bağlantı
 *     aparatı), baby-08 (bebek arabası için tekerlek), home-07 (tencere kapağı).
 *     Motor bunları zaten parça okuyordu; şemada karşılığı olmadığı için alan
 *     UNKNOWN kalıyordu.
 * Kanonik alan 1312 → 1337 (+25), varsayılan UNKNOWN 977 → 974 (−3),
 * attributes/constraints 299 → 327 (+28). Başka hiçbir alan değişmedi.
 */

/**
 * TABAN TAZELENDİ (2026-12-02, akşam) — tek satır: home-07 "tencere kapağı".
 * Ev köklerinde metinden gelen parça etiketi artık yalnız kök emin, ürün
 * adlandırılmış ve parçanın adı üründen farklıysa kalır (`dropUnhostedHomePart`;
 * ölçüm: "göğüs pompası" ve "mutfak bataryası" EMİN parça diye kapanıyordu).
 * home-07'de kök emin değil ve ürün adı yok; needType alanı düştü, parça alanı
 * duruyor, soru sorulur. 108 senaryoda değişen başka satır yok: furn-04 ve
 * baby-08 parça olarak kaldı. Kanonik alan 1337 → 1336, attributes/constraints
 * 327 → 326, varsayılan UNKNOWN 974 aynı.
 */

/**
 * TABAN TAZELENDİ (2026-12-03) — 13 satır, iki bilinçli değişiklik. 108
 * senaryo HEAD (e476909) ile alan alan karşılaştırıldı; başka satır değişmedi.
 *
 * Kiralama (1 satır): mach-04 "Forklift kiralamak istiyorum" needType
 *   "machine" → "rental". Makinede kiralama ayrı talep türü oldu.
 *
 * Ürün ailesi alanı (12 satır): alan ya kayıttaki seçeneğe bağlanır ya da boş
 *   kalır (`product-family-field.ts`). Kayıttaki seçeneğe dönen 8 satır:
 *   baby-01 "Bebek" → "Bebek arabası / puset", baby-02 "koltuğu" → "Oto
 *   koltuğu / ana kucağı", baby-03 "Bebek" → "Bebek bezi / alt değiştirme",
 *   baby-04 "bebek" → "Bebek arabası / puset", baby-07 "Mama" → "Mama
 *   sandalyesi", home-01 "Tencere" → "Tencere / tava", home-02 "yemek" →
 *   "Yemek / tabak takımı", home-04 "bardak" → "Bardak / kadeh". Boşalan 4
 *   satır: health-02 "Hasta", baby-05 "Bebek" (bebek odası takımı), baby-08
 *   "Bebek" (parça talebi), home-07 "tencere" (tencere kapağı).
 *
 * Kanonik alan 1336 → 1332 (−4), attributes/constraints 326 → 322 (−4),
 * varsayılan UNKNOWN 974 aynı.
 */

/**
 * TABAN TAZELENDİ (2026-12-13) — tek satır, 6 Aralık kurucu kararının
 * yazılmamış izi. 81e06ff ("beyaz eşya tamiri ve montajı Hizmet'e gitsin")
 * appl-09 "Buzdolabı tamiri arıyorum" satırında `applianceType` alanını
 * VALUE "Buzdolabı"dan UNKNOWN'a çevirdi (ürün adı `productType`'ta duruyor)
 * ve appl-08 "Klima montajı" needType'ını "installation"dan "service"e
 * taşıdı (sayıyı değiştirmez). 108 senaryo 4 Aralık (8860f51), 7 Aralık,
 * 10 Aralık ve bugünkü kodla alan alan döküldü; bugünkü kodla 4 Aralık
 * arasında başka satır değişmedi. Varsayılan UNKNOWN 974 → 975,
 * attributes/constraints 322 → 321, kanonik alan 1332 aynı. Dört doğrulayıcı
 * 6 Aralık'tan beri bu yüzden kırmızıydı.
 */
/** `CATEGORY_COVERAGE_V1` korpusunda kurulan kanonik alan sayısı. */
// 2026-12-15 svc-01 homeCleaningFrequency eklendi. home-06 productType
// bilinmeyenden açık değere geçti. İki alanda da kullanıcının metni esas.
// 15.12.2026 • Beş yanlış alan çıkarıldı (iki marka adayı, depolama,
// kredi, CNC kontrolü). Özel kesim kutu ürün adı artık bilinmektedir.
export const CANONICAL_FIELD_UNIVERSE = 1328;

/** Aynı evrende varsayılan olarak UNKNOWN kalan alan sayısı. */
// 15.12.2026 · 6c94dd7 ile 108 giriş karşılaştırıldı. Yalnız auto-12 değişti.
// “Klima için dış ünite fan motoru” metninde applianceType artık açıkça
// Klima, productType da Klima. Parça adı ayrı kaldı. İki yüzeyde birer
// yeni alan var. Kalan 107 girişin değerleri ve bilinmeyenleri aynı.
// 2026-12-15 auto-05 ve auto-06 kiralama talebinde needType=vehicle
// eklendi. health-04 steril eldiven part yerine productType, net sayı aynı.
// 784 kartta bu üçü dışındaki girdiler değişmedi.
export const CANONICAL_FIELD_DEFAULT_UNKNOWN = 970;

/** Aynı evrende projeksiyonun attributes ve constraints kayıt sayısı. */
export const CANONICAL_PROJECTION_ROWS = 324;
