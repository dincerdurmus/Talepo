import neighborhoodsByDistrict from "@/lib/geo/data/neighborhoods-by-district.json";

import { parseNeighborhoods, serializeNeighborhoods } from "@/lib/geo/neighborhoods";

export type NeighborhoodLookup = Record<string, string[]>;

const LOOKUP = neighborhoodsByDistrict as NeighborhoodLookup;

/** Per-district memo for repeated lookups in a single request lifecycle. */
const districtCache = new Map<string, string[]>();

export function neighborhoodDistrictKey(il: string, ilce: string): string {
  return `${il.trim()}|${ilce.trim()}`;
}

export function getNeighborhoodsForDistrict(il: string, ilce: string): string[] {
  if (!il?.trim() || !ilce?.trim()) return [];
  const key = neighborhoodDistrictKey(il, ilce);
  const cached = districtCache.get(key);
  if (cached) return cached;
  const list = LOOKUP[key] ?? [];
  districtCache.set(key, list);
  return list;
}

export function hasNeighborhoodsForDistrict(il: string, ilce: string): boolean {
  return getNeighborhoodsForDistrict(il, ilce).length > 0;
}

export function isValidNeighborhoodSelection(
  il: string,
  ilce: string,
  mahalleler: string[],
): boolean {
  if (!mahalleler.length) return false;
  const allowed = new Set(getNeighborhoodsForDistrict(il, ilce));
  if (!allowed.size) return false;
  return mahalleler.every((name) => allowed.has(name));
}

export function filterValidNeighborhoods(
  il: string,
  ilce: string,
  mahalleler: string[],
): string[] {
  const allowed = new Set(getNeighborhoodsForDistrict(il, ilce));
  return [
    ...new Set(
      mahalleler
        .map((item) => item.trim())
        .filter((name) => name && allowed.has(name)),
    ),
  ];
}

/**
 * YAYINA GİDEN MAHALLE ALANI (2026-12-04). İlçeye ait olmayan adlar düşer,
 * olanlar kalır; birden çok ilçe ya da il geneli seçildiyse o seçimin tek bir
 * mahalle listesi yoktur, hiçbir ad uyuşmaz ve alan boşalır. Dönen değer
 * alanın saklanan biçimidir.
 * Mahalle isteğe bağlı bir tercihtir ve talebi durdurmaz (gerekçe
 * `request-schema.ts` içinde).
 */
export function keepValidNeighborhoodsValue(il: string, ilce: string, raw: string | null | undefined): string {
  const asked = parseNeighborhoods(raw);
  if (asked.length === 0) return "";
  return serializeNeighborhoods(filterValidNeighborhoods(il, ilce, asked));
}

export { parseNeighborhoods };
