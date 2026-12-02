/**
 * AYNI TALEP İKİNCİ KEZ AÇILIRSA UYARILIR, KARAR KİŞİNİNDİR (kurucu,
 * 2026-12-02).
 *
 * "Aynı talep" bilerek dar tanımlanır: kişinin açık (yayında ya da
 * incelemede) bir talebinin başlığı, yeni başlıkla aynı sözcükleri taşıyorsa.
 * Sıra, büyük harf ve noktalama fark sayılmaz; adet ya da ölçü farklıysa
 * ("3000 adet" ile "5000 adet") talep başka taleptir ve uyarı çıkmaz. Yanlış
 * uyarı kişiyi boşuna durdurur; kaçan bir tekrar ise yalnız bir uyarının
 * eksik kalmasıdır.
 *
 * YAYINI TUTMAZ. Uyarı yayın penceresinde görünür; "Yayınla" düğmesi yerinde
 * durur.
 */
export function requestTitleKey(title: string): string {
  return [...new Set(
    title
      .toLocaleLowerCase("tr-TR")
      .split(/[^\p{L}\p{N}+]+/u)
      .filter((token) => token.length >= 2),
  )].sort().join(" ");
}

export function findSimilarOpenRequest<T extends { title: string }>(
  title: string,
  openRequests: readonly T[],
): T | null {
  const key = requestTitleKey(title);
  if (!key) return null;
  return openRequests.find((request) => requestTitleKey(request.title) === key) ?? null;
}

export function similarOpenRequestNotice(title: string): string {
  return `Buna benzer açık bir talebiniz var: "${title}". İsterseniz yine de yayınlayabilirsiniz.`;
}
export const SIMILAR_OPEN_REQUEST_LINK_LABEL = "Açık talebime git";
