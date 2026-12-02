import type { Prisma } from "@/generated/prisma/client";

import {
  ALL_DISTRICTS_LABEL,
  parseRealEstateCity,
  TURKEY_PROVINCES,
} from "@/lib/geo/turkey-districts";

export function parseExploreLocationList(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  const seen = new Set<string>();
  const values: string[] = [];
  for (const part of raw.split(",")) {
    const value = part.trim();
    if (!value) continue;
    const key = value.toLocaleLowerCase("tr-TR");
    if (seen.has(key)) continue;
    seen.add(key);
    values.push(value);
  }
  return values;
}

function equalsInsensitive(
  field: "city" | "district",
  value: string,
): Prisma.RequestWhereInput {
  return {
    [field]: { equals: value, mode: "insensitive" as const },
  };
}

export function cityFilterWhere(
  cities: string[],
): Prisma.RequestWhereInput | null {
  if (cities.length === 0) return null;
  if (cities.length === 1) return equalsInsensitive("city", cities[0]!);
  return {
    OR: cities.map((city) => equalsInsensitive("city", city)),
  };
}

/**
 * BİR İLÇE SÜZGECİ, O İLÇEYİ TAŞIYAN HER TALEBİ GETİRİR (2026-12-02).
 *
 * Emlak talebi artık birden çok ilçe ("Kadıköy, Üsküdar") ya da il geneli
 * ("Tümü") taşıyabilir (kurucu kararı). Süzgeç yalnız eşitliğe baksaydı
 * "Kadıköy"e bakan firma, Kadıköy'ü de kapsayan talebi listesinde görmezdi:
 * ücretli tedarikçi uygun talebi sessizce kaçırırdı. İlçe listesi veritabanında
 * ", " ile birleşik tek metindir (`splitDistrictSelection(...).join(", ")`);
 * süzgeç adı tek başına, başta, sonda ve ortada arar. "Tümü" yalnız ili
 * bilinen süzgeçte eşleşir: ili bilinmeyen çıplak ilçe adı başka bir ilin
 * "Tümü" talebini getirmemelidir.
 */
function districtNameWhere(name: string): Prisma.RequestWhereInput[] {
  return [
    equalsInsensitive("district", name),
    { district: { startsWith: `${name}, `, mode: "insensitive" as const } },
    { district: { endsWith: `, ${name}`, mode: "insensitive" as const } },
    { district: { contains: `, ${name}, `, mode: "insensitive" as const } },
  ];
}

/**
 * İl, şehir kolonunda iki biçimde durabilir: yalnız il ("İstanbul") ya da
 * emlakta olduğu gibi "İl / İlçe" ("İstanbul / Kadıköy"). İlçe süzgeci ikisini
 * de aynı il sayar; yalnız eşitliğe baksaydı emlak talebi il koşulundan
 * düşerdi.
 */
function provinceWhere(il: string): Prisma.RequestWhereInput {
  return {
    OR: [
      equalsInsensitive("city", il),
      { city: { startsWith: `${il} /`, mode: "insensitive" as const } },
    ],
  };
}

function provinceOfDistrict(name: string): string | null {
  const key = name.toLocaleLowerCase("tr-TR");
  const owners = TURKEY_PROVINCES.filter((province) =>
    province.ilceler.some((ilce) => ilce.toLocaleLowerCase("tr-TR") === key),
  );
  return owners.length === 1 ? owners[0]!.il : null;
}

export function districtFilterWhere(
  districts: string[],
): Prisma.RequestWhereInput | null {
  if (districts.length === 0) return null;
  const clauses: Prisma.RequestWhereInput[] = [];
  for (const token of districts) {
    const pair = token.includes(" / ") ? parseRealEstateCity(token) : null;
    if (pair?.il && pair.ilce) {
      clauses.push({
        AND: [
          provinceWhere(pair.il),
          { OR: [...districtNameWhere(pair.ilce), equalsInsensitive("district", ALL_DISTRICTS_LABEL)] },
        ],
      });
      continue;
    }
    const il = provinceOfDistrict(token);
    clauses.push({
      OR: [
        ...districtNameWhere(token),
        ...(il
          ? [{ AND: [provinceWhere(il), equalsInsensitive("district", ALL_DISTRICTS_LABEL)] }]
          : []),
      ],
    });
  }
  if (clauses.length === 1) return clauses[0]!;
  return { OR: clauses };
}

export type ExploreDistrictChoice = {
  value: string;
  label: string;
};

export function exploreDistrictChoices(
  selectedCities: string[],
): ExploreDistrictChoice[] {
  if (selectedCities.length === 0) return [];
  const provinces = TURKEY_PROVINCES.filter((province) =>
    selectedCities.includes(province.il),
  );
  const qualify = provinces.length !== 1;
  const choices: ExploreDistrictChoice[] = [];
  for (const province of provinces) {
    for (const district of province.ilceler) {
      choices.push({
        value: qualify ? `${province.il} / ${district}` : district,
        label: qualify ? `${district} · ${province.il}` : district,
      });
    }
  }
  return choices;
}

function resolveDistrictToken(
  token: string,
  selectedCities: string[],
): { il: string; ilce: string } | null {
  if (token.includes(" / ")) {
    const pair = parseRealEstateCity(token);
    if (!pair?.il || !pair.ilce) return null;
    if (!selectedCities.includes(pair.il)) return null;
    return pair;
  }

  const matches = TURKEY_PROVINCES.filter(
    (province) =>
      selectedCities.includes(province.il) &&
      province.ilceler.includes(token),
  );
  if (matches.length !== 1) return null;
  return { il: matches[0]!.il, ilce: token };
}

export function canonicalDistrictValue(
  il: string,
  ilce: string,
  selectedCities: string[],
): string | null {
  if (!selectedCities.includes(il)) return null;
  const province = TURKEY_PROVINCES.find((entry) => entry.il === il);
  if (!province?.ilceler.includes(ilce)) return null;
  return selectedCities.length === 1 ? ilce : `${il} / ${ilce}`;
}

export function pruneExploreDistricts(
  selectedCities: string[],
  selectedDistricts: string[],
): string[] {
  if (selectedDistricts.length === 0 || selectedCities.length === 0) return [];
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const token of selectedDistricts) {
    const pair = resolveDistrictToken(token, selectedCities);
    if (!pair) continue;
    const next = canonicalDistrictValue(pair.il, pair.ilce, selectedCities);
    if (!next) continue;
    const key = next.toLocaleLowerCase("tr-TR");
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(next);
  }
  return kept;
}
