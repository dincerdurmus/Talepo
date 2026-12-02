import {
  formatNeighborhoodsLabel,
  parseNeighborhoods,
  serializeNeighborhoods,
} from "@/lib/geo/neighborhoods";
import {
  findProvinceAndDistrictInText,
  formatRealEstateCity,
  isMultiDistrictSelection,
  isValidRealEstateLocation,
  parseRealEstateCity,
  resolveDistrictLocation,
  splitDistrictSelection,
} from "@/lib/geo/turkey-districts";

export type RealEstateLocation = {
  il: string;
  ilce: string;
  mahalleler: string[];
};

export function resolveRealEstateLocationFromSources(options: {
  /** When true, never override with AI/text — even if only il is set. */
  preferManual?: boolean;
  manual?: RealEstateLocation;
  parsedCity?: string | null;
  rawText?: string;
  parsedNeighborhoods?: string | null;
}): RealEstateLocation {
  const parsedMahalleler = parseNeighborhoods(options.parsedNeighborhoods);

  if (options.preferManual && options.manual) {
    const completion = !options.manual.il && options.manual.ilce ? resolveDistrictLocation(options.manual.ilce) : null;
    return {
      il: completion?.il ?? options.manual.il ?? "",
      ilce: completion?.ilce ?? options.manual.ilce ?? "",
      mahalleler: options.manual.mahalleler ?? [],
    };
  }

  if (
    options.manual?.il &&
    options.manual.ilce &&
    isValidRealEstateLocation(options.manual.il, options.manual.ilce)
  ) {
    return {
      ...options.manual,
      mahalleler: options.manual.mahalleler ?? [],
    };
  }

  const fromCity = parseRealEstateCity(options.parsedCity);
  if (fromCity?.il && fromCity.ilce) {
    return {
      il: fromCity.il,
      ilce: fromCity.ilce,
      mahalleler: parsedMahalleler,
    };
  }

  const fromText = options.rawText
    ? findProvinceAndDistrictInText(options.rawText)
    : null;
  if (fromText?.il && fromText.ilce) {
    return {
      il: fromText.il,
      ilce: fromText.ilce,
      mahalleler: parsedMahalleler,
    };
  }

  if (fromCity?.il) {
    return { il: fromCity.il, ilce: "", mahalleler: [] };
  }
  if (fromText?.il) {
    return { il: fromText.il, ilce: "", mahalleler: [] };
  }

  return { il: "", ilce: "", mahalleler: [] };
}

export function realEstateLocationToCity(location: RealEstateLocation): string {
  /* Birden çok ilçe ya da "Tümü" tek ilçeye çözülmez; geçerliyse olduğu gibi yazılır. */
  if (isMultiDistrictSelection(location.ilce)) {
    return isValidRealEstateLocation(location.il, location.ilce)
      ? formatRealEstateCity(location.il, splitDistrictSelection(location.ilce).join(", "))
      : "";
  }
  const complete = resolveDistrictLocation(location.ilce, location.il || undefined);
  return complete ? formatRealEstateCity(complete.il, complete.ilce) : "";
}

export function realEstateLocationError(
  location: RealEstateLocation,
): string | null {
  if (!location.il?.trim() && resolveDistrictLocation(location.ilce)) return null;
  if (!location.il?.trim()) return location.ilce?.trim() ? "Bu ilçe için ili doğrulayamadık; ilini netleştirin." : "İlçe veya il belirtin.";
  if (!location.ilce?.trim()) return "İlçe seçimi zorunludur.";
  if (!isValidRealEstateLocation(location.il, location.ilce)) {
    return "Geçerli bir il ve ilçe seçiniz.";
  }
  return null;
}

export function neighborhoodsFieldValue(location: RealEstateLocation): string {
  return serializeNeighborhoods(location.mahalleler ?? []);
}

export function neighborhoodsDisplayValue(location: RealEstateLocation): string {
  return formatNeighborhoodsLabel(location.mahalleler ?? []);
}
