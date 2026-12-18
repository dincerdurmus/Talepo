/**
 * İstanbul saatine göre ayın ilk anı. Türkiye 2016'dan beri yaz saati
 * uygulamaz; ofset sabit üç saattir.
 */
export function istanbulMonthStart(now: Date): Date {
  const local = new Date(now.getTime() + 3 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - 3 * 3_600_000);
}
