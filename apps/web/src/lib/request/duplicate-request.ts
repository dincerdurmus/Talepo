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

/**
 * Başlığın sonundaki yer ("…, İstanbul") ayrı okunur (canlı sitede görüldü,
 * 2026-12-02): bugünden önce açılan taleplerin başlığında yer yok, yenilerinde
 * var. Yer bir başlıkta yoksa yalnız ürün kısmı karşılaştırılır; ikisinde de
 * varsa ve farklıysa talep başka taleptir (başka şehirde aynı ürün).
 */
function splitTitlePlace(title: string): { subject: string; place: string } {
  const at = title.lastIndexOf(",");
  if (at < 0) return { subject: title, place: "" };
  return { subject: title.slice(0, at), place: requestTitleKey(title.slice(at + 1)) };
}

export function findSimilarOpenRequest<T extends { title: string }>(
  title: string,
  openRequests: readonly T[],
): T | null {
  const key = requestTitleKey(title);
  if (!key) return null;
  const mine = splitTitlePlace(title);
  const mineSubject = requestTitleKey(mine.subject);
  return openRequests.find((request) => {
    if (requestTitleKey(request.title) === key) return true;
    const theirs = splitTitlePlace(request.title);
    if (mine.place && theirs.place && mine.place !== theirs.place) return false;
    return Boolean(mineSubject) && requestTitleKey(theirs.subject) === mineSubject;
  }) ?? null;
}

export function similarOpenRequestNotice(title: string): string {
  return `Buna benzer açık bir talebiniz var: "${title}". İsterseniz yine de yayınlayabilirsiniz.`;
}
export const SIMILAR_OPEN_REQUEST_LINK_LABEL = "Açık talebime git";
