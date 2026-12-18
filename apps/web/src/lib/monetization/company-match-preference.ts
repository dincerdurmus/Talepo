import { resolveCanonicalProvince, TURKEY_IL_NAMES } from "@/lib/geo/turkey-districts";
import { parsePrintCapabilities } from "@/lib/printing/match";
import type { PrintCapability } from "@/lib/printing/types";

export type CompanyMatchPreference = {
  minUnits: number | null;
  cities: string[];
  specialties: string[];
  paused: boolean;
  printing?: PrintCapability[];
};

export function parseCompanyMatchPreference(value: unknown): CompanyMatchPreference | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const withPrinting = Object.hasOwn(value, "printing");
  if (Object.keys(value).length !== (withPrinting ? 5 : 4)) return null;
  const { minUnits, cities, specialties, paused } = value as Record<string, unknown>;
  if (typeof paused !== "boolean" ||
      (minUnits !== null && (typeof minUnits !== "number" || !Number.isInteger(minUnits) ||
        minUnits < 1 || minUnits > 1_000_000_000)) ||
      !Array.isArray(cities) || cities.length > TURKEY_IL_NAMES.length ||
      !cities.every((city) => typeof city === "string" && TURKEY_IL_NAMES.includes(city)) ||
      !Array.isArray(specialties) || specialties.length > 8) return null;
  const terms = new Map<string, string>();
  for (const raw of specialties) {
    if (typeof raw !== "string" || raw.length > 48) return null;
    const term = raw.trim().replace(/ +/g, " ");
    if (!/^[\p{L}\p{N} -]{2,48}$/u.test(term) || !/\p{L}/u.test(term) || /(?:\d[ -]*){10}/.test(term)) return null;
    terms.set(term.toLocaleLowerCase("tr-TR"), term);
  }
  const printing = withPrinting ? parsePrintCapabilities((value as Record<string, unknown>).printing) : [];
  if (!printing) return null;
  return {
    minUnits, paused, cities: [...new Set<string>(cities)], specialties: [...terms.values()],
    ...(printing.length ? { printing } : {}),
  };
}

export function knownProvince(city: string | null) {
  const province = resolveCanonicalProvince(city?.split("/")[0]);
  return TURKEY_IL_NAMES.includes(province) ? province : null;
}

// Only explicit unit counts are comparable. A weight, range, pack, approximate
// amount or number without a unit must not disqualify a potentially relevant job.
export function explicitUnitCount(quantity: string | null) {
  const match = /^(\d+|\d{1,3}(?:\.\d{3})+)\s*(?:adet|tane)$/i.exec(quantity?.trim() ?? "");
  if (!match) return null;
  const units = Number(match[1].replaceAll(".", ""));
  return units > 0 && Number.isSafeInteger(units) ? units : null;
}

export type QuantityField = {
  field: { key: string };
  textValue: string | null;
  numberValue?: unknown;
};

export function explicitQuantity(values?: readonly QuantityField[]): string | null {
  if (!values) return null;
  const amounts = values.filter(v => v.field.key === "quantity");
  if (amounts.length !== 1) return null;
  const row = amounts[0];
  const amount = row.textValue?.trim() || (row.numberValue == null ? "" : String(row.numberValue));
  const units = values.filter(v => v.field.key === "unit" || v.field.key === "quantityUnit")
    .map(v => v.textValue?.trim()).filter(Boolean);
  if (units.some(unit => !/^(adet|tane)$/i.test(unit!))) return null;
  if (explicitUnitCount(amount)) return amount;
  if (!units.length || !/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(amount)) return null;
  if (!row.textValue?.trim() && !Number.isSafeInteger(Number(amount))) return null;
  return amount + " adet";
}

export function preferenceConflict(
  preference: CompanyMatchPreference | undefined | null,
  city: string | null, quantity: string | null,
): string | null {
  if (!preference) return null;
  if (preference.paused) return "Bu kategoride firma önerileri duraklatıldı.";
  const province = knownProvince(city);
  if (province && preference.cities.length && !preference.cities.includes(province))
    return province + " firmanızın bu kategori için seçtiği hizmet illeri arasında değil.";
  const units = explicitUnitCount(quantity);
  if (units && preference.minUnits && units < preference.minUnits)
    return "Talep, firmanızın belirlediği en az " + preference.minUnits.toLocaleString("tr-TR") + " adet koşulunu karşılamıyor.";
  return null;
}
