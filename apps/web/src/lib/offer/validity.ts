// Validity is always the selected Turkish calendar day through its final millisecond.
// Server and browser may be configured for different time zones.
export function offerValidityDay(value: Date | string): string {
  return new Date(new Date(value).getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

export function parseOfferValidity(value: unknown, now = new Date()): Date | null | undefined {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const day = new Date(value + "T23:59:59.999+03:00");
  if (!Number.isFinite(day.getTime()) || day <= now || offerValidityDay(day) !== value) return undefined;
  return day;
}

export function formatOfferValidity(value: string | Date | null | undefined): string {
  if (!value) return "Talep kapanana kadar";
  return new Date(value).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  }) + " (TSİ)";
}
