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

/** `CATEGORY_COVERAGE_V1` korpusunda kurulan kanonik alan sayısı. */
export const CANONICAL_FIELD_UNIVERSE = 1312;

/** Aynı evrende varsayılan olarak UNKNOWN kalan alan sayısı. */
export const CANONICAL_FIELD_DEFAULT_UNKNOWN = 977;

/** Aynı evrende projeksiyonun attributes ve constraints kayıt sayısı. */
export const CANONICAL_PROJECTION_ROWS = 299;
