/**
 * YAYIN ÖNCESİ KATEGORİ SORUSU — kullanıcı uyarılmadan incelemeye düşmez
 * (2026-11-28).
 *
 * NEDEN VAR. Kurucu kararı (2026-11-27): "emin değilse emin gibi davranmasın."
 * Sunucu, arkasında motorun EMİN kararı ya da kullanıcının kendi seçimi
 * olmayan bir kökü anında yayınlamıyor; talep inceleme kuyruğuna düşüyor.
 * Kural doğru ama tek başına bırakılınca kullanıcı bunu ancak SONUÇ ekranında
 * öğreniyordu: "Talebin incelemeye alındı". Oysa tek dokunuşla — kategoriyi
 * onaylayarak — talebi hemen yayınlanabilirdi ve bunu ona kimse söylememişti.
 *
 * NE YAPAR. /talep'in yayın penceresi açılmadan hemen önce sorar: bu talep şu
 * kökle gönderilirse sunucu onu tutar mı? Tutacaksa pencere kategoriyi sorar.
 * Kullanıcı onaylarsa talep kullanıcı seçimiyle gider ve anında yayınlanır;
 * "emin değilim" derse aynı talep incelemeye gider — ama artık bilerek.
 * Kategori onayı yayın için hâlâ ZORUNLU DEĞİLDİR (kurucu kararı,
 * 2026-09-12): iki yol da talebi gönderir, hiçbiri engellemez.
 *
 * İKİNCİ BİR KURAL YOKTUR. Karar `requestPublishDisposition` ile verilir —
 * sunucu şemasının çağırdığı AYNI yayın hükmü. Motorun kararı da sunucunun
 * yaptığı gibi YALNIZ yayınlanacak metinden türetilir; sayfadaki canlı anlama
 * (gezinme sabitlemeleri, yapısal girdiler) burada OKUNMAZ, çünkü sunucu
 * onları görmez. İki taraf farklı girdiden karar verseydi kullanıcı ya boşuna
 * sorulur ya da sorulmadan incelemeye düşerdi; parite
 * `verify-publish-category-check-v1` ile 473 cümlede ölçülür.
 *
 * VERİLEN SÖZ TUTULUR. Soru yalnız iki koşul birlikte doğruysa sorulur: talep
 * onaysız giderse SIRF kategori yüzünden tutulacak, onaylı giderse anında
 * yayınlanacak. Kapsamı şüpheli bir talep onaylansa da incelemeye gider;
 * orada "onaylarsanız hemen yayınlanır" demek yalan olurdu, o yüzden sorulmaz.
 *
 * SAF MODÜL: ağ yok, veritabanı yok, yan etki yok. Metin de burada, tek yerde.
 *
 * 2026-11-28 — BEKLETME KALKTI. Onaylanmamış kök artık inceleme kuyruğuna
 * gitmez; sunucu talebi kategori iddia etmeden yayınlar ve motorun önerisini
 * yalnız "olası" etiketiyle dağıtımda kullanır (tentative-routing.ts). Sorunun
 * ne zaman sorulacağı değişmedi; "emin değilim" demenin sonucu değişti ve
 * metin artık bir inceleme vaat etmez.
 */
import { getCategoryById } from "@/lib/request-category-engine";
import {
  UNRESOLVED_CATEGORY_SLUG,
  isSystemCategorySlug,
  sanitizeRawInput,
} from "@/lib/request/raw-input";
import type { CategoryUserChoice } from "@/lib/request/understanding-snapshot";
import {
  CATEGORY_MISSING,
  CATEGORY_UNCONFIRMED,
  isCategoryChosenByUser,
  requestPublishDisposition,
} from "@/lib/request-understanding/publish-disposition";
import { understandRequest } from "@/lib/request-understanding/understand-request";

/**
 * Yayınlanacak kategori — TEK TANIM. `/talep` yayın yükü ile yayın öncesi
 * soru aynı fonksiyonu çağırır; "Talepo karar versin", "bunlardan hiçbiri"
 * ve kilitlenmemiş "başka alan" seçimleri kök iddia ETMEZ.
 */
export function resolvePublishCategorySlug(input: {
  categoryUserChoice: CategoryUserChoice;
  categoryLockedByUser: boolean;
  selectedCategoryId: string | null | undefined;
}): string {
  const selected = input.selectedCategoryId?.trim() ?? "";
  if (
    input.categoryUserChoice === "defer_to_talepo" ||
    input.categoryUserChoice === "none_of_these" ||
    (input.categoryUserChoice === "other_domain" &&
      !input.categoryLockedByUser) ||
    !selected
  ) {
    return UNRESOLVED_CATEGORY_SLUG;
  }
  return selected;
}

export const PUBLISH_CATEGORY_CHECK_COPY = {
  eyebrow: "Kategori",
  helper:
    "Onaylarsanız talebiniz bu alandaki firmaların listesine kesin eşleşme olarak düşer. Emin değilseniz bekletmeyiz: talebiniz kategori iddia etmeden yayınlanır ve bu alandaki firmalara “olası” olarak gösterilir.",
  confirmLabel: "Evet, doğru. Yayınla",
  unsureLabel: "Emin değilim",
  changeLabel: "Kategoriyi değiştir",
} as const;

export function publishCategoryCheckPrompt(categoryLabel: string): string {
  return `Talebiniz "${categoryLabel}" kategorisinde yayınlansın mı?`;
}

export type PublishCategoryCheckModel = {
  categoryId: string;
  categoryLabel: string;
  eyebrow: string;
  prompt: string;
  helper: string;
  confirmLabel: string;
  unsureLabel: string;
  changeLabel: string;
};

export type PublishCategoryCheckInput = {
  /** Kullanıcının kendi metni — sunucuya `rawInput` olarak gidecek olan. */
  rawText: string;
  /** `rawInput` boşsa sunucunun okuyacağı açıklama metni. */
  descriptionText?: string | null;
  categoryUserChoice: CategoryUserChoice;
  categoryLockedByUser: boolean;
  selectedCategoryId: string | null | undefined;
  /** Kural motoru ile yapay zekâ aynı kökü söyledi; sunucu imzayı doğrular (kurucu, 2026-12-03). */
  categoryAgreedByAi?: boolean;
  /** Kural motoru emin değilken yapay zekâ bu kökten çok emin; sunucu "yüksek" imzasını doğrular (kurucu, 2026-12-06). */
  categoryDecidedByAi?: boolean;
};

/**
 * Sunucunun kapsam/kategori kararını türettiği metin. `request-schema`
 * `rawInput` doluysa onu, değilse açıklamayı okur ve 3 karakterden kısa
 * metinde hiç karar vermez; burada da aynısı yapılır.
 */
export function publishDecisionText(input: {
  rawText: string;
  descriptionText?: string | null;
}): string {
  const raw = sanitizeRawInput(input.rawText);
  if (raw.length > 0) return raw;
  return (input.descriptionText ?? "").trim();
}

/**
 * Soru gerekiyorsa modeli, gerekmiyorsa `null` döndürür.
 *
 * `null` üç ayrı durumu kapsar ve üçü de "sorma" demektir: kök iddia
 * edilmiyor, kullanıcı zaten seçmiş, ya da motor aynı kök için emin.
 */
export function buildPublishCategoryCheck(
  input: PublishCategoryCheckInput,
): PublishCategoryCheckModel | null {
  const slug = resolvePublishCategorySlug(input);
  if (isSystemCategorySlug(slug)) return null;
  const known = getCategoryById(slug);
  if (!known || known.id !== slug) return null;

  const text = publishDecisionText(input);
  if (text.length < 3) return null;

  const categoryChosenByUser = isCategoryChosenByUser({
    userSelected: input.categoryLockedByUser,
    userChoice: input.categoryUserChoice,
  });
  if (categoryChosenByUser) return null;

  const understood = understandRequest({ rawInput: text });
  const verdict = (chosen: boolean) =>
    requestPublishDisposition({
      requestScope: understood.requestScope.value,
      scopeConfidence: understood.requestScope.confidence,
      scopeEvidence: understood.requestScope.evidence,
      categoryEvidence: understood.category.evidence,
      categoryDecision: understood.category,
      publishedCategoryId: slug,
      categoryChosenByUser: chosen,
      categoryAgreedByAi: input.categoryAgreedByAi === true,
      categoryDecidedByAi: input.categoryDecidedByAi === true,
    });
  const untouched = verdict(false);
  const heldForCategory =
    untouched.decision === "REVIEW" &&
    untouched.evidence.includes(CATEGORY_UNCONFIRMED);
  if (!heldForCategory) return null;
  if (verdict(true).decision !== "PUBLISH") return null;

  return {
    categoryId: known.id,
    categoryLabel: known.label,
    eyebrow: PUBLISH_CATEGORY_CHECK_COPY.eyebrow,
    prompt: publishCategoryCheckPrompt(known.label),
    helper: PUBLISH_CATEGORY_CHECK_COPY.helper,
    confirmLabel: PUBLISH_CATEGORY_CHECK_COPY.confirmLabel,
    unsureLabel: PUBLISH_CATEGORY_CHECK_COPY.unsureLabel,
    changeLabel: PUBLISH_CATEGORY_CHECK_COPY.changeLabel,
  };
}

/**
 * Kullanıcı yayın penceresinde kategoriyi onayladıysa yayın yüküne yazılacak
 * seçim. Daha önce verilmiş bir karar EZİLMEZ: onay yalnız karar yokken
 * `picked_candidate` olur — karttaki "Evet, doğru" ile aynı kayıt.
 */
export function categoryUserChoiceAtPublish(input: {
  categoryUserChoice: CategoryUserChoice;
  confirmedAtPublish: boolean;
}): CategoryUserChoice {
  if (input.categoryUserChoice) return input.categoryUserChoice;
  return input.confirmedAtPublish ? "picked_candidate" : null;
}

/* ------------------------------------------------------------------ */
/* ALAN BULUNAMADI HATIRLATMASI (2026-11-28)                           */
/* ------------------------------------------------------------------ */

/**
 * Ölçülen kusur (popülasyon simülasyonu): motorun hiç öneri üretemediği kök
 * talepler kategorisiz yayınlandı ve o alandaki ücretli firmaların hiçbiri
 * görmedi (10 talep, 138 firma eşleşmesi). Kullanıcı bunu ancak sonradan
 * gelen bir bildirimden öğreniyordu.
 *
 * Bu hatırlatma soru DEĞİLDİR ve yayını tutmaz: kategori seçimi isteğe bağlı
 * kalır. Yalnız, alan seçilmezse ne olacağını yayından ÖNCE söyler ve tek
 * dokunuşla alan seçme adımını açar. Kullanıcı "hiçbiri" dediyse ya da talep
 * zaten yayınlanamayacak durumdaysa gösterilmez.
 */
export type PublishMissingCategoryNotice = {
  eyebrow: string;
  prompt: string;
  helper: string;
  chooseLabel: string;
  publishLabel: string;
};

export const PUBLISH_MISSING_CATEGORY_COPY: PublishMissingCategoryNotice = {
  eyebrow: "Kategori",
  prompt: "Talebinizin alanını belirleyemedik.",
  helper:
    "Alan seçerseniz talebiniz o alandaki firmaların listesine düşer. Seçmeden yayınlarsanız talep yayında olur ama hiçbir firmanın listesine düşmez; alanı sonradan da seçebilirsiniz.",
  chooseLabel: "Alan seç",
  publishLabel: "Alan seçmeden yayınla",
};

export const PUBLISH_MISSING_CATEGORY_REVIEW_COPY: PublishMissingCategoryNotice = {
  eyebrow: "Kategori",
  prompt: "Talebinizin alanını belirleyemedik.",
  helper:
    "Alan seçerseniz talebiniz hemen o alandaki firmaların listesine düşer. Seçmeden gönderirseniz talebiniz incelemeye alınır; alanı biz belirleyince firmalara gider.",
  chooseLabel: "Alan seç",
  publishLabel: "Alan seçmeden gönder",
};

/**
 * KATEGORİ DIŞI İLAN UYARISI (kurucu, 2026-12-02: "kategori olarak
 * eşleştiremiyorsak, hiç emin değilsek kategori dışı ilan olduğunu belirten
 * bir uyarı verelim ama bu açmanıza engel değildir"). Talep yazılırken,
 * motorun hiçbir kök önermediği ve kişinin alan seçmediği anda görünür.
 * Yayını tutmaz; köksüz talebin yayından önce kısa bir kontrolden geçtiğini
 * (kurucu, 2026-12-02) önceden söyler.
 */
export const OUT_OF_CATEGORY_NOTICE = {
  eyebrow: "Kategori dışı ilan",
  text: "Bu talebi kategorilerimizden birine eşleştiremedik. Alan seçmezseniz kategori dışı ilan olarak açılır; bu, açmanıza engel değil. Ekibimiz kısa bir kontrolle uygun firmalara yönlendirir.",
} as const;

export function buildPublishMissingCategoryNotice(
  input: PublishCategoryCheckInput,
): PublishMissingCategoryNotice | null {
  if (!isSystemCategorySlug(resolvePublishCategorySlug(input))) return null;
  if (input.categoryUserChoice === "none_of_these") return null;
  const text = publishDecisionText(input);
  if (text.length < 3) return null;
  const understood = understandRequest({ rawInput: text });
  const verdict = requestPublishDisposition({
    requestScope: understood.requestScope.value,
    scopeConfidence: understood.requestScope.confidence,
    scopeEvidence: understood.requestScope.evidence,
    categoryEvidence: understood.category.evidence,
    categoryDecision: understood.category,
    publishedCategoryId: null,
    categoryChosenByUser: false,
  });
  /* Kökü de önerisi de olmayan talep artık incelemeye düşer (kurucu, 2026-12-02);
     kişi bunu yayından ÖNCE öğrenir, habersiz inceleme olmaz. */
  if (verdict.decision === "REVIEW" && verdict.evidence.includes(CATEGORY_MISSING)) {
    return PUBLISH_MISSING_CATEGORY_REVIEW_COPY;
  }
  if (verdict.decision !== "PUBLISH") return null;
  return PUBLISH_MISSING_CATEGORY_COPY;
}
