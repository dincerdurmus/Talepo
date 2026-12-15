export const DECLINE_REASONS = {
  MIN_QUANTITY: "Adet düşük",
  DEADLINE: "Teslim süresi kısa",
  MISSING_INFO: "Bilgi eksik",
  OUT_OF_SCOPE: "İş alanımız dışında",
  CAPACITY: "Şu an kapasitemiz yok",
  LOCATION: "Teslim bölgesi uygun değil",
  BUDGET: "Bütçe yetersiz",
} as const;
export type DeclineReason = keyof typeof DECLINE_REASONS;

export function isDeclineReason(value: unknown): value is DeclineReason {
  return typeof value === "string" && Object.hasOwn(DECLINE_REASONS, value);
}
