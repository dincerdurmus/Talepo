/**
 * YAYIN ÇIKARIM OTORİTESİ — DONDURULMUŞ TABAN V1 (D3c-a, 2026-08-27).
 *
 * BU DOSYA BAĞIMSIZ VERİ OTORİTESİDİR. İçerik, HEAD `eb317dc` üzerinde
 * `verify-publish-inference-authority-v1.ts` ölçümünden BİR KEZ okunarak ELLE
 * donduruldu. Üretim kodundan, verifier ölçümünden ya da başka bir koddan
 * ÇALIŞMA ANINDA TÜRETİLMEZ ve otomatik güncellenmez — bu dosyada import
 * olmaması verifier tarafından ayrıca denetlenir.
 *
 * NEDEN DONDURULDU. Bir çıkarım kimliği ölçüm evreninden sessizce kaybolursa
 * (anlama katmanı o alanı artık çıkaramazsa), "sızan 0" hükmü yanlış başarıya
 * dönüşür: sızacak kimse kalmadığı için sıfırdır. Taban dondurulunca kaybolan
 * kimlik de, açıklanamayan yeni kimlik de ayrı ayrı KIRMIZI olur; toplam sayı
 * tek başına başarı sayılmaz.
 *
 * BU LİSTELERİ DEĞİŞTİRMEK BİR SÖZLEŞME KARARIDIR. Anlama katmanı bilinçli
 * olarak yeni bir çıkarım kazandığında ya da bir çıkarım bilinçli olarak
 * kaldırıldığında, fark burada TEK TEK kimlik olarak ve karar gerekçesiyle
 * güncellenir; verifier çıktısından kopyalanarak "yeşile boyanmaz".
 *
 * SIRALAMA SÖZLEŞMESİ: her iki liste kod-birimi (`Array.prototype.sort`
 * varsayılanı) sırasında ve benzersizdir; verifier bunu da denetler.
 */

/**
 * Ölçülen çıkarım evreni: 108 senaryoluk kapsama tabanında, serbest metin
 * sonrası kanonik durumda `INFERRED` otoriteyle değer taşıyan 85 kimlik
 * (`senaryo/alanAnahtarı`). İç kanıt alanları (`brandCandidate`,
 * daralması demektir.
 */
/**
 * Wave L (2026-08-31): home-06/brandCandidate bilinçli düştü (75) — FD-10
 * kürasyonu + yüzey-kimliği düzeltmesiyle sahte "Kürek" adayı artık
 * üretilmiyor; kanarya kaydı snapshot-internal-evidence fixture'ında.
 */
/**
 * Kurucu sözleşme kararı (2026-09-01): TALEP TÜRÜ, cümlenin güvenli yeniden
 * ifadesiyse artık ÇIKARIM DEĞİL AÇIK BEYANDIR (deriveExplicitNeedType —
 * tek karar sahibi; D1 oraklı aynı fonksiyonla EXPLICIT_TEXT sayar).
 * solutionType aynası (2026-09-01): productType açık beyansa çözüm/ürün aynı
 * sözcükle kapanır — health-06 ve tech-01/02/03/10 solutionType kimlikleri
 * INFERRED evreninden ve dokunuşsuz aileden bilinçli düştü.
 * Bu kararla (eşik 0.7 + hw/sw ekseni dahil, 2. sayım: tech-01, tech-03 de düştü) 23 needType kimliği INFERRED evreninden, 10'u ayrıca
 * dokunuşsuz-yayın ailesinden TEK TEK çıkarıldı: auto-01…auto-10,
 * mach-01/02/03/05/07/08, print-07, tech-05/06/07/11. Kayıtlar kaybolmadı;
 * USER_EXPLICIT otoriteyle projection-authority tabanında yaşıyorlar.
 */
/**
 * Kurucu kararı (2026-12-02, "tek sözcük ürün adında hep sor"): dört ev
 * kategorisine (beyaz eşya, mobilya, bebek, ev ve mutfak) "Ne istiyorsunuz?"
 * sorusu eklendi. Şemada seçenek doğunca 2026-09-01 kuralı orada da işledi:
 * cümlenin kendisi olan talep türü çıkarım değil açık beyandır. Beş kimlik
 * (appl-06/07/08/09 ve auto-12 needType; hepsi beyaz eşya cümlesi) INFERRED
 * evreninden USER_EXPLICIT'e geçti. Aynı kararla parça talebi mobilya ve
 * bebekte de tanınıyor: furn-04/needType ve baby-08/needType yeni INFERRED
 * kimliktir ("masa için bağlantı aparatı", "bebek arabası için tekerlek").
 * furn-04 parça olunca kullanım alanı sorusu görünmüyor; furn-04/usageArea
 * dokunuşsuz aileden düştü, evrende duruyor.
 */
/**
 * Kurucu kararı (2026-12-06, "Hizmet'e gitsin"): beyaz eşyanın tamiri,
 * montajı ve bakımı Hizmetler'e gider. appl-07/08/09 artık `services`
 * kökünde; hizmet kökünde talep türü ("service") svc-* satırlarında olduğu
 * gibi INFERRED'dır. Üç kimlik bu yüzden bilinçli olarak evrene girdi.
 */
export const BASELINE_INFERRED_IDENTITIES: readonly string[] = [
  "appl-07/needType",
  "appl-08/needType",
  "appl-09/needType",
  "auto-02/condition",
  "auto-05/brandCandidate",
  "auto-08/condition",
  "auto-09/brandCandidate",
  "auto-11/brandCandidate",
  "baby-08/needType",
  "furn-01/usageArea",
  "furn-03/brandCandidate",
  "furn-04/needType",
  "furn-04/usageArea",
  "furn-05/needType",
  "furn-07/usageArea",
  "furn-08/brandCandidate",
  "furn-08/needType",
  // 15.12.2026 • Dolap ürün olarak kalır, sandalye için kullanım yeri varsayılmaz.
  // Teknik servis ve bakım türleri öneridir, cevapsız yayıma giremez.
  "health-06/needType",
  "home-04/brandCandidate",
  "home-07/brandCandidate",
  "mach-02/needType",
  "mach-03/needType",
  "print-04/brandCandidate",
  "print-11/needType",
  "print-12/brandCandidate",
  "re-01/brandCandidate",
  "re-05/brandCandidate",
  "re-11/brandCandidate",
  "re-12/brandCandidate",
  "svc-01/needType",
  "svc-02/needType",
  "svc-03/needType",
  "svc-04/needType",
  "svc-05/brandCandidate",
  "svc-05/needType",
  "svc-06/brandCandidate",
  "svc-06/needType",
  "svc-07/brandCandidate",
  "svc-07/needType",
  "svc-08/needType",
  "tech-05/brandCandidate",
  "tech-06/brandCandidate",
  "tech-08/needType",
  "tech-09/needType",
  "tech-10/needType",
  "tech-12/needType",
  /** 98+ Faz I: kanonik SERVICE rolü kind'a taşındı — needType=service çıkarımı (tech-12 logo tasarımı). */
];

/**
 * D3c-a öncesi kullanıcı cevabı kanalına SIZAN aile: kullanıcı dokunuşu
 * olmadan yayın adayına dönüşen 23 çıkarım kimliği. Bunlar, görünür bir
 * kategori alanına (ya da beyaz eşyada `brandPreference` kanalına) değer
 * taşıdığı için süzgeç olmasaydı `payload.fields[]`e yazılacak kümedir.
 * Sözleşme: 23'ü de kanal DIŞINDA kalır ama kanonik durumda ve (sorusu
 * render edildiğinde) öneri katmanında değerleriyle DURUR.
 */
export const BASELINE_UNCONFIRMED_PUBLISH_CANDIDATES: readonly string[] = [
  "auto-02/condition",
  "baby-08/needType",
  "furn-01/usageArea",
  "furn-04/needType",
  "furn-07/usageArea",
  // 15.12.2026 • Dolap ürün olarak kalır, sandalye için kullanım yeri varsayılmaz.
  // Teknik servis ve bakım türleri öneridir, cevapsız yayıma giremez.
  "mach-02/needType",
  "mach-03/needType",
  "tech-08/needType",
  "tech-10/needType",
];
