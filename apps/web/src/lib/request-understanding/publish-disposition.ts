/**
 * YAYIN HÜKMÜ — TEK OTORİTE (kurucu kararı D-0032, 2026-09-23).
 *
 * "Emin olunamayan ya da sorunlu görülen talep anında yayınlanmaz; admin
 * panelinde onaylanınca yayınlanır."
 *
 * ÜÇ SONUÇ, TEK YER:
 *   BLOCK   — kesin kapsam dışı. Bugünkü davranış: engel + uyarı metni.
 *   REVIEW  — şüpheli. Kaydedilir ama YAYINLANMAZ; admin kuyruğuna düşer.
 *   PUBLISH — temiz. Bugünkü akış, anında.
 *
 * NEDEN TEK YARDIMCI. `isUnsupportedRequestScope` ile aynı sebep: kapı kapı
 * eşitlik denetimi çoğaltılırsa yeni bir şüphe sinyali eklendiği gün bir kapı
 * sessizce açık kalır. Soru motoru, yayın kapısı, sunucu şeması ve admin
 * kuyruğu bu fonksiyonu okur; kendi kararını kurmaz.
 *
 * BU MODÜL METİN ÜRETMEZ. Kullanıcıya gösterilen metinlerin tek yetkilisi
 * `publish-readiness.ts` içindeki eşlemedir; hüküm oraya bağımlı olsaydı iki
 * modül birbirini import edecekti. Karar burada, metin orada.
 *
 * SAF MODÜL: ağ yok, veritabanı yok, yan etki yok.
 */
import { isUnsupportedRequestScope } from "./types";

export type PublishDecision = "BLOCK" | "REVIEW" | "PUBLISH";

export type PublishDisposition = {
  decision: PublishDecision;
  /**
   * Kararın dayandığı sinyaller. REVIEW'da admin ekranında "neden kuyrukta"
   * olarak görünür; kanıtsız bir kuyruk kaydı, moderatöre hiçbir şey anlatmaz.
   */
  evidence: string[];
};

/**
 * Jev'in bu karardaki YERİ (bayrak KAPALI kalır — USE_JEV_IN_PRODUCTION=false).
 *
 * Jev yalnız KUYRUĞA GÖNDEREBİLİR. Tek başına engelleyemez, engellenmiş bir
 * talebi geçiremez. Bant bilerek geniş ve ortada: 0.40 altı ve 0.80 üstü
 * kararlı okumalardır, aradaki bölge "model de emin değil" demektir ve emin
 * olunamayan yerde karar insana bırakılır.
 */
export const JEV_REVIEW_BAND_MIN = 0.4;
export const JEV_REVIEW_BAND_MAX = 0.8;

/**
 * Kapsam kararının kendi güveni bu eşiğin altındaysa talep şüphelidir.
 *
 * `understandRequest` kararsız kapsamı zaten 0.5 ile işaretler; eşik onun
 * hemen üstündedir, yani "kararsız" etiketi taşıyan her karar kuyruğa düşer.
 */
export const LOW_SCOPE_CONFIDENCE_THRESHOLD = 0.6;

/**
 * İKİ BAĞIMSIZ KARARIN AYRIŞMASI — KANIT ETİKETİ (kurucu kararı, 2026-09-25).
 *
 * Kural motoru ile Jev farklı kök söylüyorsa ya da biri "kök yok" derken öteki
 * emin bir kök söylüyorsa otomatik karar yoktur: talep admin kuyruğuna gider.
 * Etiket TEK yerde tanımlıdır; onu ÜRETEN tek yer Jev sağlayıcısı, OKUYAN tek
 * yer aşağıdaki hükümdür. Yeni tablo ya da yeni bayrak yoktur.
 *
 * BUGÜN ÜRETİMDE HİÇ DOLMAZ: `USE_JEV_IN_PRODUCTION = false` olduğu sürece Jev
 * sağlayıcısı devreye girmez, dolayısıyla bu yol da açılmaz.
 */
export const CATEGORY_DECISION_DIVERGENCE = "category-decision-divergence" as const;

/**
 * ONAYSIZ VE EMİN OLUNMAYAN KATEGORİ — KANIT ETİKETİ (kurucu kararı, 2026-11-27).
 *
 * "Emin değilse emin gibi davranmasın."
 *
 * ÖLÇÜLEN KUSUR (`verify-fresh-holdout-routing-v1`, 473 taze cümle): /talep
 * sayfası kategoriyi EMİN karar > composer ipucu > TENTATIVE karar sırasıyla
 * seçer ve kategori onayı yayın için zorunlu değildir. Kullanıcı karta
 * dokunmadan yayınlarsa motorun EMİN OLMADIĞI kök de EMİN bir karar gibi
 * yayınlanır; dağıtım yalnız o kökü seçmiş firmalara gider. Ölçüm: emin
 * olunmayan 86 satırın 12'si yanlış köke düşüyordu ("beton mikseri" → Beyaz
 * Eşya, "hasta karyolası" → Anne & Çocuk). Yanlış kökteki firma talebi görür,
 * doğru kökteki para veren firma hiç görmez — ve bunu kimse fark etmez.
 *
 * KURAL. Yayınlanan kökün arkasında iki dayanaktan biri olmalıdır:
 *   - motorun aynı kök için EMİN kararı (kullanıcının kendi metninden,
 *     sunucuda yeniden türetilir), ya da
 *   - kullanıcının kategoriyi kendi eliyle seçmesi / onaylaması.
 * İkisi de yoksa talep kaydedilir ama anında YAYINLANMAZ; D-0032'nin mevcut
 * inceleme kuyruğuna düşer ve admin onayıyla yayınlanır. Yeni tablo, yeni
 * durum ya da yeni bayrak yoktur.
 *
 * NE DEĞİŞMEZ. Kategori onayı hâlâ yayın için ZORUNLU DEĞİLDİR (kurucu
 * kararı, 2026-09-12): kullanıcı onaylamadan da gönderebilir, talebi
 * reddedilmez ve kaybolmaz; yalnız anında yayın yerine incelemeye girer.
 * Kategorisiz ("Belirsiz kategori") yayın bu kuralın DIŞINDADIR: orada hiçbir
 * kök iddia edilmez, dolayısıyla emin gibi davranılan bir şey de yoktur.
 */
export const CATEGORY_UNCONFIRMED = "category-unconfirmed" as const;

/**
 * "KULLANICI KATEGORİYİ KENDİ SEÇTİ" — TEK TANIM (2026-11-28).
 *
 * Understanding fotoğrafının `categoryResolution` kaydı üstünden okunur:
 * `userSelected` elle kilitlenen kategoriyi, `picked_candidate` ve
 * `multi_candidates` karttaki onayı ya da aday seçimini taşır. Sunucu şeması
 * ile /talep'in yayın öncesi sorusu AYNI tanımı okur; iki yüzey ayrı ayrı
 * yazsaydı biri onay sayarken öteki saymaz, kullanıcı ya uyarılmadan
 * incelemeye düşer ya da boşuna sorulurdu. Tanınmayan her değer HAYIR'dır.
 */
export function isCategoryChosenByUser(resolution: {
  userSelected?: unknown;
  userChoice?: unknown;
}): boolean {
  return (
    resolution.userSelected === true ||
    resolution.userChoice === "picked_candidate" ||
    resolution.userChoice === "multi_candidates"
  );
}

/**
 * YAYINLANAN KÖKÜN DAYANAĞI VAR MI — TEK TANIM (2026-11-28).
 *
 * Kök iddia edilmiyorsa (kategorisiz yayın) sorulacak bir şey yoktur. Kök
 * iddia ediliyorsa dayanak ya kullanıcının kendi seçimidir ya da motorun AYNI
 * kök için EMİN kararıdır. Yayın hükmü de yayın öncesi soru da bu fonksiyonu
 * çağırır; kural iki yerde yazılmaz.
 */
export function isPublishedCategoryBacked(input: {
  categoryDecision?: { value?: string | null; status?: string | null } | null;
  publishedCategoryId?: string | null;
  categoryChosenByUser?: boolean | null;
  /**
   * Kural motoru ile yapay zekâ AYNI kökü söyledi (kurucu, 2026-12-03; 438
   * cümlede 266/266 doğru). Sunucuda imzası doğrulanmadan true olamaz.
   */
  categoryAgreedByAi?: boolean | null;
  /**
   * Kural motoru emin değilken yapay zekâ bu kökten ÇOK EMİN (kurucu,
   * 2026-12-06: "yapay zekâ karar versin"; taze 300 cümlede bu durumda yapay
   * zekâ 50 cümlenin 47'sinde haklı, kural motoru 4'ünde). Sunucuda "yüksek"
   * imzası doğrulanmadan ve yayınlanan kök yapay zekânın kökü değilken true
   * olamaz.
   */
  categoryDecidedByAi?: boolean | null;
}): boolean {
  const published = input.publishedCategoryId ?? null;
  if (!published) return true;
  if (input.categoryChosenByUser === true) return true;
  if (input.categoryAgreedByAi === true && input.categoryDecision?.value === published) return true;
  if (input.categoryDecidedByAi === true) return true;
  const decision = input.categoryDecision ?? null;
  return decision?.status === "CONFIDENT" && decision.value === published;
}

export type PublishDispositionInput = {
  /** Kural motoru ile yapay zekâ aynı kökü söyledi; imza sunucuda doğrulandı. */
  categoryAgreedByAi?: boolean | null;
  /** Kural motoru emin değilken yapay zekâ yayınlanan kökten çok emin; "yüksek" imzası sunucuda doğrulandı. */
  categoryDecidedByAi?: boolean | null;
  /**
   * Satıcı gibi görünen cümlede kişinin cevabı ("arıyorum"). Yalnız
   * `UNSUPPORTED_SUPPLY` hükmünü engelden incelemeye çevirir.
   */
  supplyRole?: "BUYER" | null;
  /**
   * Onaysız olduğu için yayından geri çekilmiş kök (kategorisiz yayında "olası"
   * etiketiyle dağıtımda kullanılır). Varsa talep köksüz sayılmaz.
   */
  tentativeCategoryId?: string | null;
  /** Anlama katmanının kapsam kararı (bkz. RequestScope). */
  requestScope?: string | null;
  /** O kararın güveni. */
  scopeConfidence?: number | null;
  /** O kararın kanıt etiketleri — kuyruk kaydına aynen taşınır. */
  scopeEvidence?: readonly string[] | null;
  /**
   * Jev'in kapsam noul'u. Üretimde bugün HER ZAMAN yoktur; yalnız bayrak
   * açıldığında dolar ve o zaman da yalnız kuyruğa gönderir.
   */
  jevScopeNoul?: number | null;
  /**
   * Kategori kararının kanıt etiketleri. Yalnız AYRIŞMA etiketi okunur; hükmün
   * kategori kararının içine girmesi ("hangi kök" sorusuna karışması) bilerek
   * engellendi — burada sorulan soru "bu talep yayınlanmalı mı"dır.
   */
  categoryEvidence?: readonly string[] | null;
  /**
   * Motorun kategori kararı (kök ve kesinlik). Verilmezse onaysız-kategori
   * kuralı HİÇ çalışmaz ve hüküm birebir eskisidir: kuralı açan çağıranın
   * bu alanı bilerek doldurmasıdır.
   */
  categoryDecision?: {
    value?: string | null;
    status?: string | null;
  } | null;
  /**
   * Talebin yayınlanacağı kök. Kategorisiz yayında (sistem kategorisi)
   * çağıran `null` verir; kök iddia edilmeyen yerde bu kural susar.
   */
  publishedCategoryId?: string | null;
  /** Kullanıcı kategoriyi kendi eliyle seçti ya da kartta onayladı. */
  categoryChosenByUser?: boolean | null;
  /**
   * Talep bir şey adlandırıyor mu (`readRequestSubject`). Verilmezse kural
   * susar; `false` ise talep ENGELLENİR (kurucu kararı, 2026-12-01).
   */
  subjectNamed?: boolean | null;
};

/** Talebin ne seçilmiş ne de önerilmiş bir kökü var; dağıtılamaz, incelemede bekler. */
export const CATEGORY_MISSING = "category-missing";

/** Satıcı gibi görünen cümlede kişi "arıyorum" dedi; talep incelemede bekler. */
export const SUPPLY_BUYER_CLAIMED = "supply-buyer-claimed";

export function requestPublishDisposition(
  input: PublishDispositionInput,
): PublishDisposition {
  const scope = input.requestScope ?? null;
  const evidence = [...(input.scopeEvidence ?? [])];

  /**
   * KARARSIZ KAPSAM ÖNCE OKUNUR.
   *
   * `NEEDS_SCOPE_CLARIFICATION` teknik olarak `isUnsupportedRequestScope`
   * içindedir — çünkü yayın kapılarını kapatması gerekir — ama bir kapsam
   * dışı HÜKMÜ değildir: karar verilememiştir. Sıra ters olsaydı her şüpheli
   * talep BLOCK sayılır, kuyruk hiç dolmaz ve D-0032 kâğıt üstünde kalırdı.
   */
  if (scope === "NEEDS_SCOPE_CLARIFICATION") {
    return {
      decision: "REVIEW",
      evidence: evidence.length ? evidence : ["scope-unresolved"],
    };
  }

  /**
   * SATICI GİBİ GÖRÜNEN CÜMLE, "ARIYORUM" CEVABIYLA İNCELEMEYE DÜŞER (kurucu,
   * 2026-12-02). Sayfa kişiye sorar: ilanın sahibi misiniz, yoksa sahibinden
   * arıyor musunuz? "Arıyorum" deyip cümlesini değiştirmeyen kişinin talebi
   * engellenmez, ama yayınlanmaz da: ekip bakar ve karar verir. Cevap
   * istemciden gelir ve bu yüzden YALNIZ engeli incelemeye çevirir; hiçbir
   * cevap bir arz cümlesini doğrudan yayınlatamaz. Yasaklı ürün ve ilaç
   * hükümleri bu cevaptan etkilenmez.
   */
  if (scope === "UNSUPPORTED_SUPPLY" && input.supplyRole === "BUYER") {
    return { decision: "REVIEW", evidence: [...evidence, SUPPLY_BUYER_CLAIMED] };
  }

  if (isUnsupportedRequestScope(scope)) {
    return { decision: "BLOCK", evidence: evidence.length ? evidence : ["out-of-scope"] };
  }

  /**
   * KONUSUZ TALEP ENGELLENİR, BEKLETİLMEZ (kurucu kararı, 2026-12-01).
   *
   * "Emlak" ya da "merhaba" yazan talebe tedarikçi teklif veremez; bir
   * yöneticinin bakması da onu teklif verilebilir yapmaz. Kapsam hükmünden
   * sonra okunur: kapsam dışı talep kendi nedeniyle reddedilir. Etiket
   * (`no-subject`) çağıranın doğru cümleyi seçmesi içindir.
   */
  if (input.subjectNamed === false) {
    return { decision: "BLOCK", evidence: [...evidence, "no-subject"] };
  }

  const confidence = input.scopeConfidence;
  if (typeof confidence === "number" && Number.isFinite(confidence) && confidence < LOW_SCOPE_CONFIDENCE_THRESHOLD) {
    return {
      decision: "REVIEW",
      evidence: [...evidence, `low-scope-confidence:${confidence.toFixed(2)}`],
    };
  }

  if (input.categoryEvidence?.includes(CATEGORY_DECISION_DIVERGENCE)) {
    return {
      decision: "REVIEW",
      evidence: [...evidence, CATEGORY_DECISION_DIVERGENCE],
    };
  }

  /**
   * ONAYSIZ + EMİN OLUNMAYAN KÖK (bkz. CATEGORY_UNCONFIRMED).
   *
   * Kapsam hükümlerinden SONRA okunur: kapsamı şüpheli ya da kapsam dışı bir
   * talep zaten yukarıda karara bağlanmıştır ve kategori onayı o kararı
   * değiştiremez. Kullanıcının seçimi yalnız BU dalı kapatır.
   */
  const published = input.publishedCategoryId ?? null;
  const decision = input.categoryDecision ?? null;
  if (
    decision &&
    published &&
    !isPublishedCategoryBacked({
      categoryDecision: decision,
      publishedCategoryId: published,
      categoryChosenByUser: input.categoryChosenByUser,
      categoryAgreedByAi: input.categoryAgreedByAi,
      categoryDecidedByAi: input.categoryDecidedByAi,
    })
  ) {
    return {
      decision: "REVIEW",
      evidence: [
        ...evidence,
        CATEGORY_UNCONFIRMED,
        `published=${published}`,
        `engine=${decision.value ?? "none"}:${decision.status ?? "UNKNOWN"}`,
      ],
    };
  }

  /**
   * KÖKÜ DE ÖNERİSİ DE OLMAYAN TALEP İNCELEMEYE DÜŞER (kurucu kararı, 2026-12-02).
   *
   * Kişi kategori seçmeden ilerleyebilir: alıcı engellenmez ve talep kaydolur.
   * Motorun bir önerisi varsa 2026-11-28 kararı geçerlidir ve DEĞİŞMEZ: talep
   * kategorisiz yayınlanır, öneri "olası" etiketiyle dağıtımda kullanılır
   * (`tentative-routing`); o karar taleplerin yüzde 11'inin bir yöneticiyi
   * beklediği ölçülünce alınmıştı. Bu kural yalnız geriye kalan durumu kapatır:
   * ne kişi bir kök seçti, ne motor bir kök önerebildi, ne de onaysız diye
   * geri çekilmiş bir kök var (`tentativeCategoryId`: o kök "olası" diye
   * dağıtımda kullanılır). O talebin gideceği
   * hiçbir tedarikçi listesi yoktur; bir yönetici kategoriyi atayana kadar
   * bekler. Kuralı yukarıdaki gibi çağıran açar: kategori kararını vermeyen
   * çağıranda hüküm eskisidir.
   */
  if (decision && !published && !decision.value && !input.tentativeCategoryId) {
    return { decision: "REVIEW", evidence: [...evidence, CATEGORY_MISSING] };
  }

  const noul = input.jevScopeNoul;
  if (
    typeof noul === "number" &&
    Number.isFinite(noul) &&
    noul >= JEV_REVIEW_BAND_MIN &&
    noul <= JEV_REVIEW_BAND_MAX
  ) {
    return {
      decision: "REVIEW",
      evidence: [...evidence, `jev-scope-band:${noul.toFixed(2)}`],
    };
  }

  return { decision: "PUBLISH", evidence: [] };
}

/** Kuyruğa düşen talebin moderasyon kaydı için kanonik kategori anahtarı. */
export const REQUEST_REVIEW_MODERATION_CATEGORY = "REQUEST_REVIEW";
