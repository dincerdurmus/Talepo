/** TCMB publishes 4 decimals. Multiply USD cents by rate units and round once to kuruş. */
export function usdToKurus(priceUsd: number, rate: number): number {
  const cents = Math.round(priceUsd * 100);
  const units = Math.round(rate * 10_000);
  const scaled = cents * units;
  if (priceUsd <= 0 || rate <= 0 || !Number.isSafeInteger(scaled) ||
      cents / 100 !== priceUsd || units / 10_000 !== rate || scaled < 5_000) {
    throw new RangeError("invalid_usd_quote");
  }
  return Math.round(scaled / 10_000);
}

export function usdLabel(priceUsd: number) {
  return priceUsd.toLocaleString("tr-TR", { minimumFractionDigits: Number.isInteger(priceUsd) ? 0 : 2 }) + " USD";
}
