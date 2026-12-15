import { containsBlockedContactInfo } from "@/lib/membership/contact-filter";

export const REMINDER_SCOPE = "request.reorder.reminder.v1";
export const REORDER_INTERVALS = [30, 60, 90] as const;
export type ReorderInterval = (typeof REORDER_INTERVALS)[number];

// Labels are application-owned. Unknown keys, free notes and commercial terms
// never become purchase preferences, even if the request's form changes.
const labels = {
  productName: "Ürün", productType: "Ürün türü", serviceType: "Hizmet", machineType: "Makine türü",
  furnitureType: "Mobilya türü", kitchenProductType: "Mutfak ürünü",
  applianceType: "Cihaz türü", part: "Parça", brand: "Marka", model: "Model",
  brandPreference: "Marka tercihi", material: "Malzeme", color: "Renk",
  dimensions: "Ölçüler", size: "Ebat", quantity: "Miktar", pieceCount: "Parça sayısı",
  capacity: "Kapasite", power: "Güç", voltage: "Voltaj", energyClass: "Enerji sınıfı",
  fuel: "Yakıt", transmission: "Vites", bodyType: "Kasa tipi", engine: "Motor",
  printType: "Baskı türü", paperWeight: "Gramaj", lamination: "Yüzey işlemi", dieLine: "Bıçak izi",
  paperType: "Kâğıt türü", printColor: "Baskı rengi", boxPrintCoverage: "Baskı alanı",
} as const;

export type ReorderField = { key: string; label: string; value: string };
export type SavedPurchase = {
  requestId: string;
  name: string;
  fields: ReorderField[];
  days: ReorderInterval | null;
  saved: boolean;
};

type FieldRow = {
  field: { key: string; isActive: boolean };
  textValue: string | null;
  numberValue: { toString(): string } | null;
  dateValue: Date | null;
  jsonValue: unknown;
  booleanValue: boolean | null;
};

export function reusableField(row: FieldRow): ReorderField | null {
  const key = row.field.key;
  if (!row.field.isActive || !Object.hasOwn(labels, key) ||
      row.dateValue != null || row.jsonValue != null || row.booleanValue != null ||
      (row.textValue != null && row.numberValue != null)) return null;
  const value = (row.textValue ?? row.numberValue?.toString() ?? "").normalize("NFKC").trim();
  const normalized = value.toLocaleLowerCase("tr-TR").replaceAll("ı", "i");
  const commercial = /(?:^|[^a-z])(?:tl|try|usd|eur|gbp|lira|dolar|euro)(?:$|[^a-z])|fiyat|bütçe|tutar|iskonto|kdv|teslim|ödem|kargo/u;
  const contact = /adres|telefon|sokak|cadde|mahalle|iletişim|iban|posta|firma|şirket|whats|(?:^| )(?:tel|gsm|mail|ltd|şti)(?:$|[. ])/u;
  const timing = /bugün|yarin|hafta|tarih|acil|(?:^| )(?:(?:[0-9]{1,2} )?(?:ocak|şubat|mart|nisan|mayis|haziran|temmuz|ağustos|eylül|ekim|kasim|aralik) [0-9]{2,4}|(?:[0-9]+ *)?(?:gün|ay) (?:içinde|sonra))/u;
  if (!value || value.length > 64 || containsBlockedContactInfo(value) ||
      !/^[\p{L}\p{N} ×+.,*/()-]+$/u.test(value) ||
      /(?:https?|www\.|\.[a-z]{2,}\b|\d{8}|(?:\d[ ./-]){2}\d{2,4}|\d{1,4}[./-]\d{1,2}[./-]\d{1,4})/iu.test(value) ||
      commercial.test(normalized) || contact.test(normalized) || timing.test(normalized)) return null;
  return { key, label: labels[key as keyof typeof labels], value };
}

export function reusableFields(rows: FieldRow[]): ReorderField[] {
  const fields = rows.map(reusableField).filter((f): f is ReorderField => f !== null);
  return fields.filter((field) => fields.filter((f) => f.key === field.key).length === 1);
}

export function reorderInterval(value: unknown): ReorderInterval | null {
  return REORDER_INTERVALS.find((days) => value === days || value === String(days)) ?? null;
}

export function nextReorderDate(start: Date, days: ReorderInterval, now = new Date()): Date {
  const period = days * 86_400_000;
  const elapsed = Math.max(0, now.getTime() - start.getTime());
  return new Date(start.getTime() + (Math.floor(elapsed / period) + 1) * period);
}
