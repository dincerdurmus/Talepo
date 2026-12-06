/**
 * TEKLİF AKIŞI (kurucu, 2026-12-06: firma Analiz tasarımı, "haftalık
 * teklifler" grafiği).
 *
 * Seçilen aralıktaki gönderilmiş teklifleri dilimlere ayırır: 10 güne kadar
 * gün gün, daha uzunsa 7 günlük dilimler. Kabul, o dilimde gönderilmiş ve
 * şu an kabul edilmiş tekliftir (gönderim kohortu, Analiz'in geri kalanıyla
 * aynı tanım). Sayılar yalnız kayıttan gelir; boş dilim 0 kalır.
 */
export type OfferTimelineBucket = {
  label: string;
  from: string;
  submitted: number;
  accepted: number;
};

const DAY_MS = 86_400_000;

function dayStart(date: Date): number {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function shortDate(ms: number): string {
  return new Date(ms).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
}

/** Boş dilimler ve sınırları: sunucu her dilimi ayrı sayar (satır çekmez). */
export function offerTimelineRanges(from: Date, to: Date): Array<OfferTimelineBucket & { to: string }> {
  return bucketOfferTimeline([], from, to).map((bucket, index, all) => ({
    ...bucket,
    to: all[index + 1]?.from ?? new Date(dayStart(to) + DAY_MS).toISOString(),
  }));
}

export function bucketOfferTimeline(
  rows: ReadonlyArray<{ submittedAt: Date | null; status: string }>,
  from: Date,
  to: Date,
): OfferTimelineBucket[] {
  const start = dayStart(from);
  const end = dayStart(to) + DAY_MS;
  const spanDays = Math.max(1, Math.round((end - start) / DAY_MS));
  const step = spanDays <= 10 ? DAY_MS : 7 * DAY_MS;
  const buckets: OfferTimelineBucket[] = [];
  for (let at = start; at < end; at += step) {
    buckets.push({
      label: step === DAY_MS ? shortDate(at) : `${shortDate(at)} haftası`,
      from: new Date(at).toISOString(),
      submitted: 0,
      accepted: 0,
    });
  }
  for (const row of rows) {
    if (!row.submittedAt || row.status === "DRAFT") continue;
    const at = row.submittedAt.getTime();
    if (at < start || at >= end) continue;
    const bucket = buckets[Math.min(buckets.length - 1, Math.floor((at - start) / step))];
    if (!bucket) continue;
    bucket.submitted += 1;
    if (row.status === "ACCEPTED") bucket.accepted += 1;
  }
  return buckets;
}
