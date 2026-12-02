/**
 * Global core questions — apply to EVERY category.
 * Category profiles may add questions; they must never suppress these.
 */

import { requiresPurchaseQuantity } from "../application-fields";
import { resolveLocationPair } from "@/lib/geo/turkey-districts";
import type { QuestionProfileDef } from "./question-profile-types";
import {
  budgetBasisForListing,
  budgetPromptForListing,
  budgetSummaryLabelForListing,
} from "./listing-budget-basis";

export const GLOBAL_CORE_FIELD_KEYS = ["budget", "city", "delivery"] as const;

export type GlobalLocationStatus =
  | "city_district"
  /** İl seçildi, ilçe "Tümü" — il geneli geçerli cevaptır (kurucu, 2026-08-23). */
  | "city_wide"
  | "nationwide"
  | "remote"
  | "no_location_preference"
  | "unknown"
  | "missing";

export type GlobalBudgetStatus =
  | "specified"
  | "open_to_offers"
  | "unknown"
  | "no_preference"
  | "missing";

/** Taşınılmayan gayrimenkul türleri: arsa, tarla, fabrika, depo, tesis. */
function isNonResidentialProperty(value?: string | null): boolean {
  const folded = (value ?? "")
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ç/g, "c")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u");
  if (!folded.trim()) return false;
  return /(arsa|tarla|bag|bahce|fabrika|depo|antrepo|tesis|santiye|maden|imalathane)/.test(
    folded,
  );
}

export function globalCoreQuestionProfiles(
  categoryId: string,
  extras?: {
    listingType?: string | null;
    needType?: string | null;
    /** Emlakta gayrimenkul türü — teslim/taşınma dilini belirler. */
    propertyType?: string | null;
    verifiedOutsideProduct?: boolean;
    /** Talep metni: kiralama gibi satın alma olmayan ihtiyacı tanımak için. */
    rawText?: string | null;
  },
): QuestionProfileDef[] {
  const isRealEstate = categoryId === "real-estate";
  /**
   * SAĞLIK HER ZAMAN HİZMET DEĞİLDİR (kurucu, 2026-09-12). Sağlık
   * kategorisinin alanları ürün alanlarıdır (cihaz, sarf, ürün adı); tekerlekli
   * sandalye arayan birine "Hizmet nerede verilecek?" diye sormak yanlıştı.
   * Hizmet dili YALNIZ ihtiyaç türü hizmete işaret ettiğinde açılır.
   */
  const needTypeRaw = (extras?.needType ?? "").toLocaleLowerCase("tr-TR");
  const isServiceNeed =
    needTypeRaw === "service" ||
    needTypeRaw === "repair" ||
    needTypeRaw === "maintenance" ||
    needTypeRaw === "installation";
  const isServiceLike =
    categoryId === "services" || (categoryId === "health" && isServiceNeed);

  /* Yazılım / web projesi teslim edilen bir koli değildir; konum sorusu
     hizmet diliyle sorulur ve "Uzaktan" kaçışı zamanlayıcıda açılır
     (kurucu, 2026-09-12). */
  const isSoftwareProject =
    categoryId === "technology" && extras?.needType === "software";
  /*
    ÜRÜN ARAYANA KONUM "NEREDE ARIYORSUNUZ?" DİYE SORULUR (kurucu,
    2026-11-30). "Nereye teslim edilecek?" kargo formu gibi okunuyordu;
    insanlar bir şeyi ararken "nerede arıyorsun" diye düşünüyor ve bu
    cevap tedarikçinin hangi ilde aranacağını söylüyor. Teslimatın kendisi
    konu olan yerlerde (matbaa işi, makine parçası) teslim dili kalır;
    hizmet ve emlak kendi cümlelerini korur.
  */
  const locationPrompt = isRealEstate
    ? "Hangi il ve ilçede arıyorsunuz?"
    : categoryId === "machinery" && extras?.needType === "part"
      ? "Teslimat adresi neresi? Türkiye geneli veya il ve ilçe seçin."
      : isServiceLike || isSoftwareProject
        ? "Hizmet nerede verilecek?"
        : categoryId === "printing"
          ? "Nereye teslim edilecek?"
          : "Nerede arıyorsunuz?";

  const listingRaw = extras?.listingType ?? null;
  const reBasis = isRealEstate ? budgetBasisForListing(listingRaw) : null;

  return [
    ...(requiresPurchaseQuantity(categoryId, extras?.verifiedOutsideProduct, { needType: extras?.needType, rawText: extras?.rawText }) ? [{
      fieldKey: "quantity", prompt: "Kaç adet ya da ne kadar satın alacaksınız?",
      /* Kurucu, 2026-12-02: yayını yalnız ne arandığı, bütçe ve yer tutar. Miktar
         sorulur ve öne alınır ama yayını tutmaz (önceki karar zorunlu kılıyordu). */
      summaryLabel: "Satın alma miktarı ve birimi", importance: "quote_critical" as const,
      rank: 94, inputHint: "text" as const, allowUnknown: false, allowDontCare: false,
    }] : []),
    {
      fieldKey: "budget",
      prompt: isRealEstate
        ? budgetPromptForListing(listingRaw, { isRealEstate: true })
        : "Bütçeniz nedir?",
      summaryLabel: isRealEstate
        ? budgetSummaryLabelForListing(listingRaw, { isRealEstate: true })
        : "Bütçe",
      // Application-owned required field; never a model product question.
      importance: "publish_required",
      rank: 92,
      inputHint: "budget",
      allowUnknown: true,
      allowDontCare: true,
      // Unknown RE listing → no invented monthly/total basis
      budgetBasis: isRealEstate ? (reBasis ?? undefined) : "total",
    },
    {
      fieldKey: "city",
      prompt: locationPrompt,
      summaryLabel: "Konum",
      importance: "publish_required",
      rank: 90,
      inputHint: "location",
      allowUnknown: true,
      allowDontCare: true,
    },
    {
      fieldKey: "delivery",
      /* Taşınma dili YALNIZ oturulacak / kullanılacak bir yer içindir:
         arsa, tarla, fabrika ya da depo için "taşınmak" yanlış düşüyordu
         (kurucu, 2026-09-12). */
      prompt:
        isRealEstate && !isNonResidentialProperty(extras?.propertyType)
          ? "Ne zamana kadar taşınmak istiyorsunuz?"
          : "Ne zamana kadar ihtiyacınız var?",
      summaryLabel: "Zaman",
      importance: "quote_critical",
      rank: 55,
      allowUnknown: true,
      allowDontCare: true,
    },
  ];
}

export function parseLocationStatus(
  value: string | null | undefined,
): GlobalLocationStatus | null {
  if (!value?.trim()) return null;
  const fold = value.trim().toLocaleLowerCase("tr-TR");
  if (
    fold === "nationwide" ||
    fold === "türkiye geneli" ||
    fold === "turkiye geneli" ||
    fold === "kargo uygun" ||
    fold === "türkiye" ||
    fold === "turkiye"
  ) {
    return "nationwide";
  }
  if (
    fold === "remote" ||
    fold === "uzaktan" ||
    fold === "uzaktan uygun" ||
    fold === "online"
  ) {
    return "remote";
  }
  if (
    fold === "no_preference" ||
    fold === "no_location_preference" ||
    fold === "fark etmez" ||
    fold === "farketmez" ||
    fold === "fark-etmez" ||
    fold === "konum fark etmez"
  ) {
    return "no_location_preference";
  }
  if (
    fold === "unknown" ||
    fold === "bilmiyorum" ||
    fold === "henüz bilmiyorum" ||
    fold === "belirtilmedi" || fold === "bilinmiyor"
  ) {
    return "unknown";
  }
  // Concrete city_district only when il + ilçe are both present
  if (value.includes("/")) {
    const [il, ilce] = value.split("/").map((p) => p.trim());
    if (il && ilce) return "city_district";
    return null;
  }
  return null;
}

export function parseBudgetStatus(
  value: string | null | undefined,
): GlobalBudgetStatus | null {
  if (!value?.trim()) return null;
  const fold = value.trim().toLocaleLowerCase("tr-TR");
  if (
    fold === "open_to_offers" ||
    fold === "teklifleri görmek istiyorum" ||
    fold === "teklif bekliyorum" ||
    /* Kurucunun çıkış cümlesi (2026-12-02): "Bütçem yok, teklifleri görmek istiyorum". */
    fold === "bütçem yok" ||
    /^bütçem yok[,.]?\s+teklifleri görmek istiyorum\.?$/u.test(fold)
  ) {
    return "open_to_offers";
  }
  if (
    fold === "unknown" ||
    fold === "bilmiyorum" ||
    fold === "henüz bilmiyorum" ||
    fold === "belirtilmedi" || fold === "bilinmiyor"
  ) {
    return "unknown";
  }
  if (
    fold === "no_preference" ||
    fold === "fark etmez" ||
    fold === "farketmez" ||
    fold === "fark-etmez"
  ) {
    return "no_preference";
  }
  // Numeric / range text
  if (/\d/.test(fold)) return "specified";
  // A non-empty arbitrary answer (including unknown) is not a budget.
  return "missing";
  return null;
}

export function isBudgetSatisfiedForPublish(
  value: string | null | undefined,
): boolean {
  // Kurucu: ya bütçe girilir ya "teklifleri görmek istiyorum" denir.
  const status = parseBudgetStatus(value);
  return status === "specified" || status === "open_to_offers";
}

export function isLocationSatisfiedForPublish(input: {
  cityValue?: string | null;
  locationMode?: string | null;
  realEstateComplete?: boolean;
  categoryId?: string | null;
  districtValue?: string | null;
}): boolean {
  if (input.categoryId === "real-estate") {
    if (input.realEstateComplete === true) return true;
    /* Kurucu, 2026-12-02: emlakta ilçe zorunludur ama birden çok ilçe ve "Tümü"
       seçilebilir. Her ilçe o ilin ilçesi olmalıdır; il tek başına yetmez. */
    const districts = (input.districtValue ?? "").split(",").map((part) => part.trim()).filter(Boolean);
    if (districts.length === 1 && /^(?:tümü|tum[uü]|tüm ilçeler)$/iu.test(districts[0]!)) {
      const status = parseLocationStatus(input.cityValue);
      /* Yalın il adı durum taşımaz (null); "Türkiye geneli", "Uzaktan", "Bilmiyorum" il değildir. */
      return Boolean((input.cityValue ?? "").trim()) && (status === "city_district" || status === null);
    }
    if (districts.length > 1) return districts.every((district) => Boolean(resolveLocationPair(input.cityValue, district)?.ilce));
    const location = resolveLocationPair(input.cityValue, input.districtValue);
    return Boolean(location?.il && location.ilce);
  }
  if (input.districtValue?.trim()) return Boolean(resolveLocationPair(input.cityValue, input.districtValue));
  const fromCity = parseLocationStatus(input.cityValue);
  if (
    fromCity === "nationwide" ||
    fromCity === "remote" ||
    fromCity === "no_location_preference"
  ) {
    return true;
  }
  if (fromCity === "city_district") {
    const raw = (input.cityValue ?? "").trim();
    if (raw.includes("/")) {
      const [il, ilce] = raw.split("/").map((p) => p.trim());
      return Boolean(il && ilce);
    }
    return Boolean(raw && input.districtValue?.trim());
  }
  // Kurucu (2026-08-23): il seçili + ilçe "Tümü" (yalın il / il listesi)
  // il geneli anlamına gelir ve yayın kapısını tatmin eder.
  if (
    fromCity !== "unknown" &&
    fromCity !== "missing" &&
    (input.cityValue ?? "").trim().length > 0
  ) {
    return true;
  }
  const mode = parseLocationStatus(input.locationMode);
  if (mode === "remote" || mode === "nationwide" || mode === "no_location_preference") {
    return true;
  }
  return false;
}
