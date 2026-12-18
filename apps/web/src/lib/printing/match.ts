import { TURKEY_IL_NAMES } from "@/lib/geo/turkey-districts";
import { groups } from "./catalog";
import { jobUnits, operations, type JobUnit, type PrintCapability, type PrintJob } from "./types";

const productIds = new Set(groups.flatMap(group => group.products.map(product => product.id)));
const jobKeys = new Set(["productId", "unit", "quantity", "smallestLot", "days", "city", "allowPartner", "operations"]);
const capabilityKeys = new Set(["productId", "unit", "min", "max", "minLot", "days", "cities", "partner", "operations"]);

function isRecord(value: unknown, allowed: Set<string>): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
    Object.keys(value).every(key => allowed.has(key));
}

function listOf<T extends string>(value: unknown, allowed: readonly T[]): value is T[] {
  if (!Array.isArray(value) || value.length > allowed.length || new Set(value).size !== value.length) return false;
  for (const item of value) if (!allowed.includes(item)) return false;
  return true;
}

function validBase(row: Record<string, unknown>) {
  return typeof row.productId === "string" && productIds.has(row.productId) &&
    jobUnits.some(unit => unit === row.unit) &&
    typeof row.days === "number" && Number.isInteger(row.days) && row.days >= 1 && row.days <= 365 &&
    listOf(row.operations, operations);
}

function amount(n: unknown, unit: unknown): n is number {
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0 || n > 1_000_000_000) return false;
  // Never round fractional sheets, rolls or individual pieces into eligibility.
  return unit === "kg" || unit === "metre" || unit === "m²"
    ? Math.round(n * 1000) / 1000 === n
    : Number.isInteger(n);
}

function validJob(value: unknown): value is PrintJob {
  return isRecord(value, jobKeys) && validBase(value) &&
    typeof value.allowPartner === "boolean" &&
    typeof value.city === "string" && TURKEY_IL_NAMES.includes(value.city) &&
    amount(value.quantity, value.unit) &&
    (value.smallestLot === undefined ||
      (amount(value.smallestLot, value.unit) && value.smallestLot <= value.quantity));
}

function validCapability(value: unknown): value is PrintCapability {
  return isRecord(value, capabilityKeys) && validBase(value) &&
    typeof value.partner === "boolean" && listOf(value.cities, TURKEY_IL_NAMES) &&
    amount(value.min, value.unit) && amount(value.max, value.unit) && value.min <= value.max &&
    (value.minLot === undefined ||
      (amount(value.minLot, value.unit) && value.minLot <= value.max));
}

export function parsePrintJob(value: unknown): PrintJob | null {
  return validJob(value) ? value : null;
}

export function parsePrintCapabilities(value: unknown): PrintCapability[] | null {
  if (!Array.isArray(value) || value.length > productIds.size * jobUnits.length) return null;
  const seen = new Set<string>();
  const rows: PrintCapability[] = [];
  for (const row of value) {
    if (!validCapability(row)) return null;
    const key = row.productId + "/" + row.unit;
    if (seen.has(key)) return null;
    seen.add(key);
    rows.push(row);
  }
  return rows;
}

export type PrintingDecision = {
  status: "eligible" | "excluded" | "confirm";
  reason: string;
};

function describe(n: number, unit: JobUnit) {
  return n.toLocaleString("tr-TR") + " " + unit;
}

// Only a confirmed, explicit product can match. Never infer a capability from a
// category, combine two product rows, or convert units to force a match.
export function matchPrinting(
  job: PrintJob, capabilities: PrintCapability[] | null | undefined,
): PrintingDecision {
  if (!validJob(job)) return { status: "confirm", reason: "Talebin üretim bilgileri doğrulanmalı." };
  const rows = parsePrintCapabilities(capabilities);
  if (!rows?.length) return { status: "confirm", reason: "Firmanın üretim bilgileri doğrulanmalı." };
  const product = rows.filter(row => row.productId === job.productId);
  if (!product.length) return { status: "excluded", reason: "Bu ürün firmanın hizmetleri arasında yok." };

  const row = product.find(row => row.unit === job.unit);
  if (!row) return { status: "confirm", reason: "Firma kapasitesini farklı bir birimle belirtmiş." };

  if (row.partner && !job.allowPartner)
    return { status: "excluded", reason: "Firma bu iş için dışarıdan destek alıyor." };
  if (row.cities.length && !row.cities.includes(job.city))
    return { status: "excluded", reason: job.city + " firmanın teslimat bölgesi dışında." };
  if (row.days > job.days)
    return { status: "excluded", reason: "Firma teslimat için " + row.days + " gün istiyor." };
  if (job.quantity < row.min)
    return { status: "excluded", reason: "En az " + describe(row.min, row.unit) + " sipariş gerekiyor." };
  if (job.quantity > row.max)
    return { status: "excluded", reason: "Üretim kapasitesi " + describe(row.max, row.unit) + " ile sınırlı." };
  const missing = job.operations.filter(op => !row.operations.includes(op));
  if (missing.length)
    return { status: "excluded", reason: missing.join(", ") + " firmanın sunduğu işlemler arasında yok." };

  if (row.minLot !== undefined) {
    if ((job.smallestLot ?? job.quantity) < row.minLot)
      return { status: "excluded", reason: "Her tasarımdan en az " + describe(row.minLot, row.unit) + " gerekiyor." };
    if (job.smallestLot === undefined && row.minLot > (["kg", "metre", "m²"].includes(job.unit) ? 0.001 : 1))
      return { status: "confirm", reason: "Her tasarımdan istenen miktar doğrulanmalı." };
  }
  return {
    status: "eligible",
    reason: (row.partner ? "İş ortağıyla" : "Kendi bünyesinde") + " üretip " + row.days + " günde teslim edebilir.",
  };
}
