/**
 * Composer publish readiness — gates review CTA and hard publish.
 */

import { requiresPurchaseQuantity, isPurchaseQuantityComplete } from "../application-fields";
import { MODERATION_SLA_HOURS } from "@/lib/moderation/sla-hours";
import { isUnsupportedRequestScope } from "@/lib/request-understanding/types";
import type { RequestScope } from "@/lib/request-understanding/types";
import type { ScheduleResult } from "./question-profile-types";
import { readRequestSubject, SUBJECT_BLOCKING_LABEL } from "./request-subject";
import {
  isBudgetSatisfiedForPublish,
  isLocationSatisfiedForPublish,
} from "./global-core-profile";

export type PublishReadiness = {
  canReview: boolean;
  canPublish: boolean;
  blockingLabels: string[];
  remainingCriticalCount: number;
  primaryCta: "continue" | "review" | "publish";
  primaryCtaLabel: string;
  /**
   * Kapsam dışı (arz ilanı) talepte kullanıcıya gösterilecek yönlendirme.
   * `null` ise talep kapsam içindedir. Metnini değiştirmesi için ne
   * yazabileceğini SÖYLER — yalnız reddetmez.
   */
  outOfScopeNotice: string | null;
  /**
   * Kapsam dışı talepte kullanıcıya sunulan eylem. Kullanıcı çıkmaza
   * sokulmaz: metnini düzenleyip geçerli bir talebe çevirebilir.
   */
  editActionLabel: string | null;
};

/**
 * Kapsam dışı talepte gösterilen tek metin (kurucu dili, 2026-08-25).
 *
 * Kısa, suçlayıcı değil ve yol gösterir: ne olduğunu söyler, ne
 * yapılamayacağını söyler, sonra kullanıcıya bir çıkış verir. "Yasak",
 * "ihlal", "uygunsuz" gibi sözcükler bilerek kullanılmaz — kullanıcı hata
 * yapmadı, yalnız platformun konusu dışında bir şey yazdı.
 */
export const OUT_OF_SCOPE_SUPPLY_NOTICE =
  "Talepo, ürün veya hizmet arayanların talep oluşturduğu bir platformdur. Satış ilanı yayınlayamazsınız. Satış için bir hizmet arıyorsanız ihtiyacınızı yazabilirsiniz — örneğin \"aracımı satmak için ekspertiz hizmeti arıyorum\".";

/** Kapsam dışı talepte tek eylem: metne dön ve düzenle. */
export const OUT_OF_SCOPE_EDIT_ACTION = "Metnimi düzenle";

/**
 * Tıbbi tavsiye sorusunda gösterilen tek metin (kurucu kararı, 2026-08-31 —
 * FD-9). Aynı ilkeler: kısa, suçlayıcı değil, yol gösterir. Kullanıcının
 * SATIN ALMA niyeti varsa onu yazması yeterlidir.
 */
export const OUT_OF_SCOPE_MEDICAL_ADVICE_NOTICE =
  "Talepo, ürün veya hizmet arayanların talep oluşturduğu bir platformdur. Hangi ilacın ya da tedavinin kullanılacağı sorusu tıbbi danışmanlık gerektirir; bunun için lütfen bir eczacıya veya hekime başvurun. Bir sağlık CİHAZI ya da klinik donanımı arıyorsanız ihtiyacınızı yazabilirsiniz — örneğin \"tansiyon aleti arıyorum\".";

/**
 * İLAÇ / ECZANE ÜRÜNÜ (kurucu kararı, 2026-09-21 — D-0028).
 *
 * Aynı ilkeler: kısa, suçlayıcı değil, yol gösterir. AMA bu metin diğerlerinden
 * bir yönüyle ayrılır: burada neden bir tercih değil bir SINIRDIR. İlaç satışı
 * mevzuata tabidir ve Talepo o alanda aracılık etmez; kullanıcı "biraz daha
 * doğru yazarsam geçer" diye denemeye itilmemeli. Bu yüzden metin bir düzeltme
 * önerisi vermez, doğru mercii söyler.
 *
 * Ayrım ürün düzeyindedir, onu da söyler: ilacın kendisi kapsam dışı, ilacın
 * etrafındaki ürün (kutu, dolap, cihaz) Sağlık kategorisinde geçerli talep.
 * Kullanıcının gerçekten aradığı şey buysa çıkış yolu açık kalır.
 */
export const OUT_OF_SCOPE_PHARMACY_NOTICE =
  "İlaç ve eczane ürünleri Talepo'nun kapsamı dışındadır — ilaç satışı mevzuata tabidir ve bu talep güvenlik gereği aranamaz, yayınlanamaz. İlaç için lütfen eczanenize ya da hekiminize başvurun. Sağlık tarafında aradığınız şey bir CİHAZ, klinik donanımı veya saklama ürünüyse onu yazabilirsiniz — örneğin \"tansiyon aleti arıyorum\" ya da \"ilaç dolabı arıyorum\".";

/**
 * NETLEŞTİRME (2026-09-23). Bu metin bir RET değildir — kapı kararsız kaldı.
 * Kullanıcıya suç yüklemez, iki okumayı yan yana koyar ve hangisini istediğini
 * sorar. İlacın kendisini istiyorsa oradan kapsam-dışı metni devreye girer;
 * saklama/taşıma ürününü istiyorsa cümlesini netleştirmesi yeter.
 */
export const SCOPE_CLARIFICATION_PHARMACY_NOTICE =
  "Talebinizi iki türlü okuyabiliyoruz: ilacın KENDİSİNİ mi arıyorsunuz, yoksa ilacı saklayan/taşıyan bir ÜRÜNÜ mü (kutu, dolap, çanta, cihaz)? İlaç ve eczane ürünleri Talepo kapsamı dışında; saklama ve cihaz talepleri Sağlık kategorisinde geçerli. Emin olamadığımız için talebi bu hâliyle yayına almıyoruz — lütfen tek cümleyle netleştirin, örneğin \"ilaç dolabı arıyorum\" ya da \"ilaç saklama kabı arıyorum\".";

export const OUT_OF_SCOPE_REMOVED_NOTICE =
  "Bu tıbbi test / tahlil hizmeti şu an Talepo'da aktif bir kategori olarak sunulmuyor. Talep Teknik Servis'e veya başka bir aktif kategoriye yönlendirilmez.";

/**
 * KAPSAM → METİN EŞLEMESİ, VARSAYILANA DÜŞMEDEN (2026-09-21).
 *
 * Önceki hâli bir ternary zinciriydi ve SON DALI varsayılandı: tanımadığı her
 * kapsam değeri sessizce "satış ilanı yayınlayamazsınız" metnini alıyordu.
 * Ölçüldü: `UNSUPPORTED_PHARMACY` eklenince "Ağrı kesici arıyorum" yazan
 * kullanıcıya satış ilanı açmaya çalıştığı söyleniyordu — susmaktan daha kötü,
 * çünkü yanlış bilgi veriyor.
 *
 * `Record<...>` tam eşlemedir: `RequestScope`'a yeni bir kapsam-dışı değer
 * eklendiği gün BU DOSYA DERLENMEZ ve metni yazmak zorunda kalırsınız.
 * Kapsam listesini elle sayan bir dal kalmaz.
 */
/**
 * YASAKLI ÜRÜN (2026-11-28). Neyin yasak olduğunu tek tek saymaz; kapının
 * hangi sözcüğe takıldığını da söylemez. Meşru bir talep yanlışlıkla
 * takıldıysa kullanıcıya ne yapacağını söyler.
 */
export const OUT_OF_SCOPE_PROHIBITED_NOTICE =
  "Bu talep Talepo'da yayınlanamaz. Yasa dışı, ruhsata tabi ya da sahte ürün ve belgeler için talep oluşturulamaz. Talebiniz bunlardan biri değilse ne aradığınızı daha açık yazarak yeniden deneyin.";

const OUT_OF_SCOPE_NOTICES: Record<
  Exclude<RequestScope, "DEMAND">,
  string
> = {
  UNSUPPORTED_SUPPLY: OUT_OF_SCOPE_SUPPLY_NOTICE,
  UNSUPPORTED_MEDICAL_ADVICE: OUT_OF_SCOPE_MEDICAL_ADVICE_NOTICE,
  UNSUPPORTED_PHARMACY: OUT_OF_SCOPE_PHARMACY_NOTICE,
  UNSUPPORTED_REMOVED_SCOPE: OUT_OF_SCOPE_REMOVED_NOTICE,
  UNSUPPORTED_PROHIBITED: OUT_OF_SCOPE_PROHIBITED_NOTICE,
  NEEDS_SCOPE_CLARIFICATION: SCOPE_CLARIFICATION_PHARMACY_NOTICE,
};

/**
 * İNCELEME BEKLEYEN TALEBİN KULLANICIYA GÖRÜNEN METNİ (D-0032).
 *
 * Süre uydurulmaz: moderasyon SLA'sının HIGH önceliği tek yetkili kaynaktır
 * (`server/admin/moderation-sla.ts`). Metne elle "24 saat" yazmak, SLA
 * değiştiği gün kullanıcıya yalan söylemek olurdu.
 */
const REVIEW_HOLD_TARGET_HOURS = MODERATION_SLA_HOURS.HIGH;

export function reviewHoldNotice(targetHours: number = REVIEW_HOLD_TARGET_HOURS): string {
  return (
    "Talebiniz kısa bir kontrolden sonra yayınlanacak. Genellikle " +
    `${targetHours} saat içinde sonuçlanır ve sonuç size bildirilir. ` +
    "Bu sırada talebiniz kimseye gösterilmez."
  );
}

export function outOfScopeNoticeFor(scope: string | null | undefined): string {
  return (
    OUT_OF_SCOPE_NOTICES[scope as Exclude<RequestScope, "DEMAND">] ??
    OUT_OF_SCOPE_SUPPLY_NOTICE
  );
}

export function computeComposerPublishReadiness(input: {
  hasUsableText: boolean;
  schedule: ScheduleResult;
  realEstateLocationComplete?: boolean;
  categoryId?: string | null;
  verifiedOutsideProduct?: boolean;
  /** İhtiyaç türü ve talep metni: hizmet, yazılım ve kiralamada miktar kapısı yoktur. */
  needType?: string | null;
  rawText?: string | null;
  quantityValue?: string | null;
  budgetValue?: string | null;
  cityValue?: string | null;
  locationMode?: string | null;
  /** Anlama katmanının kapsam kararı (bkz. RequestScope). */
  requestScope?: string | null;
  /** Kişinin son durduğu kutucuk ve işlem bilgisi: konu kuralının girdileri. */
  tileStopLabel?: string | null;
  listingTypeKnown?: boolean;
}): PublishReadiness {
  /**
   * KAPSAM KAPISI HER ŞEYDEN ÖNCE GELİR (kurucu kararı, 2026-08-25).
   *
   * Arz ilanında review de publish de AÇILMAZ ve bunu eksik bütçe/konum
   * gibi tesadüfi bir engele bırakmayız: kural açıkça yazılır. Sunucudaki
   * kapı bundan bağımsız olarak ayrıca çalışır — bu yalnız kullanıcıyı
   * yayınlanamayacak bir yolda yürütmemek içindir.
   */
  if (isUnsupportedRequestScope(input.requestScope)) {
    return {
      canReview: false,
      canPublish: false,
      blockingLabels: [
        input.requestScope === "NEEDS_SCOPE_CLARIFICATION"
          ? "Talebin netleştirilmeli"
          : "Talepo kapsamı dışında",
      ],
      remainingCriticalCount: 0,
      primaryCta: "continue",
      primaryCtaLabel: "Talebini düzenle",
      outOfScopeNotice: outOfScopeNoticeFor(input.requestScope),
      editActionLabel: OUT_OF_SCOPE_EDIT_ACTION,
    };
  }

  /*
    KONUSU OLMAYAN TALEP YAYINLANMAZ (kurucu, 2026-12-01: "emlakta ne emlak?").
    Karar tek yerdedir (`readRequestSubject`); kapı yalnız sorar. Metni veren
    her çağıran bu kapıdan geçer, böylece kuralı uygulamayı unutan bir ekran
    olamaz. Etiket listenin başındadır: önce ne arandığı, sonra bütçe ve konum.
  */
  const subjectOk =
    input.rawText == null ||
    readRequestSubject({
      text: input.rawText,
      tileStopLabel: input.tileStopLabel,
      listingTypeKnown: input.listingTypeKnown,
    }).named;
  const blocking = [...(subjectOk ? [] : [SUBJECT_BLOCKING_LABEL]), ...input.schedule.blockingLabels];

  const quantityOk = !requiresPurchaseQuantity(input.categoryId, input.verifiedOutsideProduct, { needType: input.needType, rawText: input.rawText }) || isPurchaseQuantityComplete(input.quantityValue);
  if (!quantityOk && !blocking.some((l) => /miktar/i.test(l))) blocking.push("Satın alma miktarı ve birimi");
  const budgetOk = isBudgetSatisfiedForPublish(input.budgetValue);
  const locationOk = isLocationSatisfiedForPublish({
    cityValue: input.cityValue,
    locationMode: input.locationMode,
    realEstateComplete: input.realEstateLocationComplete,
    categoryId: input.categoryId,
  });

  if (!budgetOk && !blocking.some((l) => /bütçe/i.test(l))) {
    blocking.push("Bütçe");
  }
  if (!locationOk) {
    if (input.categoryId === "real-estate") {
      if (!blocking.some((l) => /il|konum/i.test(l))) blocking.push("İl ve ilçe");
    } else if (!blocking.some((l) => /konum|teslimat|il/i.test(l))) {
      blocking.push("Konum");
    }
  }

  const canReview =
    input.hasUsableText &&
    subjectOk &&
    input.schedule.canEnterReview &&
    budgetOk &&
    quantityOk &&
    locationOk;

  const canPublish = canReview;
  const remainingCriticalCount = Math.max(
    input.schedule.remainingCriticalCount,
    subjectOk ? 0 : 1,
    quantityOk ? 0 : 1,
    budgetOk ? 0 : 1,
    locationOk ? 0 : 1,
  );

  let primaryCta: PublishReadiness["primaryCta"] = "continue";
  let primaryCtaLabel = "Devam et";
  if (canReview) {
    primaryCta = "review";
    primaryCtaLabel = "Talebi gözden geçir";
  } else if (remainingCriticalCount > 0) {
    primaryCtaLabel =
      remainingCriticalCount === 1
        ? "1 kritik soru kaldı — devam et"
        : `${Math.min(remainingCriticalCount, 9)} kritik soru kaldı — devam et`;
  }

  return {
    canReview,
    canPublish,
    blockingLabels: blocking,
    remainingCriticalCount,
    primaryCta,
    primaryCtaLabel,
    outOfScopeNotice: null,
    editActionLabel: null,
  };
}
