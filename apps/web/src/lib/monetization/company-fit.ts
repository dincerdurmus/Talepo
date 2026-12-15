import {
  isAllDistrictsSelection, resolveDistrictLocation, splitDistrictSelection,
} from "@/lib/geo/turkey-districts";
import {
  explicitQuantity, explicitUnitCount, knownProvince, preferenceConflict, type CompanyMatchPreference, type QuantityField,
} from "./company-match-preference";
import type { MatchResult } from "./types";

type Location = { id: string; city: string | null; district: string | null };
type RequestForMatch = Location & {
  categoryId: string;
  fieldValues: QuantityField[];
};
type CompanyForMatch = Location & { categories: { categoryId: string }[] };

// A supplier-declared specialty can corroborate a structured product or service
// field. Titles, summaries, category labels and free-form bios are not evidence.
const SPECIALTY_FIELDS = new Set([
  "productName", "productType", "printType", "printMethod", "lamination", "material",
  "machineType", "applianceType", "serviceType", "solutionType", "furnitureType", "part",
  "kitchenProductType", "babyProductType", "healthProductType", "propertyType", "bodyType",
]);
function words(value: string) {
  return value.normalize("NFC").toLocaleLowerCase("tr-TR").match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? "";
}
function matchingSpecialty(request: RequestForMatch, specialties: string[]) {
  if (!specialties.length) return null;
  const terms = specialties.map(words);
  for (const { field, textValue } of request.fieldValues) {
    if (!textValue || !SPECIALTY_FIELDS.has(field.key)) continue;
    const value = words(textValue);
    if (/(?:^| )(?:değil|hariç|yok|istemiyorum|istenmiyor|olmasın|istemiyoruz|belirsiz)(?:$| )/u.test(value)) continue;
    const term = terms.find((term) => term && (" " + value + " ").includes(" " + term + " "));
    if (term) return term;
  }
  return null;
}

function districtOf(location: Location) {
  return location.district?.trim() || location.city?.split("/")[1]?.trim() || null;
}

export function scoreCompanyRequestMatch(
  company: CompanyForMatch,
  request: RequestForMatch,
  preference?: CompanyMatchPreference,
): MatchResult {
  const ids = { companyId: company.id, requestId: request.id };
  if (!company.categories.some((c) => c.categoryId === request.categoryId)) {
    return { ...ids, score: 0, reasons: ["Kategori firmanızın hizmet alanlarında kayıtlı değil."] };
  }
  const quantity = explicitQuantity(request.fieldValues);
  const conflict = preferenceConflict(preference, request.city, quantity);
  if (conflict) return { ...ids, score: 0, reasons: [conflict] };

  let score = 40;
  const reasons = ["Kategori hizmet alanlarınızda (+40)"];
  const province = knownProvince(request.city);
  const sameCity = province && knownProvince(company.city) === province;
  if (province && preference?.cities.includes(province)) {
    score += 25;
    reasons.push(province + " seçtiğiniz hizmet illerinde (+25)");
  } else if (sameCity) {
    score += 25;
    reasons.push("Firma ve talep aynı ilde · " + province + " (+25)");
  }
  const district = districtOf(company);
  const requested = districtOf(request);
  if (sameCity && district && requested && !isAllDistrictsSelection(requested)) {
    const location = resolveDistrictLocation(district, province);
    if (location && splitDistrictSelection(requested).some(
      (part) => resolveDistrictLocation(part, province)?.ilce === location.ilce,
    )) {
      score += 15;
      reasons.push("Firma ilçeniz talepte yer alıyor · " + location.ilce + " (+15)");
    }
  }
  const units = explicitUnitCount(quantity);
  if (units && preference?.minUnits && units >= preference.minUnits) {
    score += 10;
    reasons.push(units.toLocaleString("tr-TR") + " adet, belirlediğiniz alt sınırı karşılıyor (+10)");
  }
  const specialty = matchingSpecialty(request, preference?.specialties ?? []);
  if (specialty) {
    score += 10;
    reasons.push("Uzmanlık alanınız talepte belirtilmiş · " + specialty + " (+10)");
  }
  return { ...ids, score, reasons };
}
