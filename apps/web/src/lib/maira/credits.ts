/** Teklif gönderme kotasından bağımsız, kişisel Maira bakiyesi. */
export const MAIRA_MONTHLY_CREDITS = 1800;
export const MAIRA_COSTS = {
  request: 18, offer_draft: 3, offer_compare: 10, negotiation: 1, illustration: 33, company_setup: 5,
} as const;
export type MairaAction = keyof typeof MAIRA_COSTS;
export const MAIRA_TRIALS: Record<MairaAction, number> = {
  request: 2, offer_draft: 1, offer_compare: 0, negotiation: 5, illustration: 0, company_setup: 0,
};
export const MAIRA_PACKS = [
  { id: "maira_400", priceUsd: 2, credits: 400 },
  { id: "maira_1100", priceUsd: 5, credits: 1100 },
  { id: "maira_2400", priceUsd: 10, credits: 2400 },
] as const;
