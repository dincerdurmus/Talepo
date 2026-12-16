import { isMultiDistrictSelection, parseRealEstateCity, TURKEY_IL_NAMES } from "@/lib/geo/turkey-districts";
import { parseLocationStatus } from "./global-core-profile";

/**
 * KONUM SORUSUNUN TASLAĞI. Taslak, soru değişiminde kaybolmasın diye ebeveynde
 * metin olarak tutulur (bkz. FocusedQuestionsPanel, `draftByKey`). Okuma ve
 * taslaktan çıkan kararlar burada durur ki ekran dışında da sınanabilsin.
 */

export type LocationDraft = {
  ils: string[];
  all: boolean;
  ilce: string;
  filter: string;
  /** İl biliniyorken kişi "Değiştir" dediyse il listesi açıktır. */
  pickIl: boolean;
  /** İkinci ili yalnızca kişi açıkça ekleme modunu seçtiğinde ekle. */
  multiple?: boolean;
};

export const EMPTY_LOCATION_DRAFT: LocationDraft = {
  ils: [],
  all: false,
  ilce: "__all__",
  filter: "",
  pickIl: false,
};

/**
 * İL BİLİNİYORSA İL SORULMAZ (kurucu, 2026-12-04: "istanbul yazmama rağmen
 * hala il seçeneği çıkıyor, işaretli geliyor ama kullanıcı onu anlamaz").
 * Emlakta ilçe zorunludur; il yazıldıysa soru yalnız ilçedir. Seksen bir ilin
 * listesi yerine il tek satırda durur ve "Değiştir" ile açılır; başlık da
 * yalnız ilçeyi sorar. Dönen değer o ilin adıdır, yoksa null.
 */
export function knownProvinceOfLocationDraft(raw: string, requireDistrict: boolean): string | null {
  if (!requireDistrict) return null;
  const draft = parseLocationDraft(raw);
  return !draft.all && !draft.pickIl && draft.ils.length === 1 ? draft.ils[0]! : null;
}

export function parseLocationDraft(raw: string): LocationDraft {
  if (!raw?.trim()) return EMPTY_LOCATION_DRAFT;
  try {
    const parsed = JSON.parse(raw) as Partial<LocationDraft>;
    return {
      ils: Array.isArray(parsed.ils) ? parsed.ils.map(String) : [],
      all: Boolean(parsed.all),
      ilce: typeof parsed.ilce === "string" ? parsed.ilce : "__all__",
      filter: typeof parsed.filter === "string" ? parsed.filter : "",
      pickIl: parsed.pickIl === true,
      multiple: parsed.multiple === true,
    };
  } catch {
    // Taslak bozuksa kullanıcı yazısı kaybolmasın diye filtreye düşürülür.
    return { ...EMPTY_LOCATION_DRAFT, filter: raw };
  }
}

/** Düzenlemeye son kaydedilen konumla başla. Arama metni cevabın parçası değildir. */
export function locationDraftForSelection(city: string, requireDistrict: boolean): LocationDraft {
  const value = city.trim();
  if (!value) return EMPTY_LOCATION_DRAFT;
  if (!requireDistrict && parseLocationStatus(value) === "nationwide") {
    return { ...EMPTY_LOCATION_DRAFT, all: true };
  }
  // İlçe listesinde de virgül olabilir. İl / ilçe ayrımını önce yap.
  if (!requireDistrict && !value.includes("/") && value.includes(",")) {
    const ils = Array.from(new Set(value.split(",").map((s) => s.trim())))
      .filter((name) => TURKEY_IL_NAMES.includes(name));
    return { ...EMPTY_LOCATION_DRAFT, ils, multiple: ils.length > 1 };
  }
  const parsed = parseRealEstateCity(value);
  if (!parsed) return EMPTY_LOCATION_DRAFT;
  return {
    ...EMPTY_LOCATION_DRAFT,
    ils: [parsed.il],
    ilce: !requireDistrict && isMultiDistrictSelection(parsed.ilce)
      ? "__all__"
      : parsed.ilce || "__all__",
  };
}
