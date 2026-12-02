/**
 * SATICI GİBİ GÖRÜNEN CÜMLEDE ÖNCE SORULUR (kurucu, 2026-12-02).
 *
 * "Ev sahibi ya da ürün satmaya çalışan kişileri gördüğümüz zaman uyaralım:
 * ürünün sahibi misiniz, yoksa sahibinden satılık mı arıyorsunuz? Ev
 * sahibiyim derse ilana aldırmayalım. Öbürünü seçerse ya cümleyi
 * değiştirtelim ya da o şekilde ilana girecekse incelemeye düşsün."
 *
 * Bu dosya yalnız metinleri ve cümle önerisini taşır. Kapsam kararı
 * `understandRequest` içindedir; "arıyorum" cevabının yayındaki karşılığı
 * (engel yerine inceleme) `requestPublishDisposition` içindedir.
 */
import { understandRequest } from "@/lib/request-understanding/understand-request";

export type SupplyAnswer = "OWNER" | "SEEKER" | "BUYER";

export const SUPPLY_ROLE_QUESTION =
  "Bu cümle bir satış ya da kiralama ilanı gibi okunuyor. Ürünün sahibi misiniz, yoksa sahibinden satılık ya da kiralık bir şey mi arıyorsunuz?";
export const SUPPLY_ROLE_OWNER_LABEL = "Sahibiyim";
export const SUPPLY_ROLE_SEEKER_LABEL = "Sahibinden arıyorum";
export const SUPPLY_SEEKER_NOTICE =
  "Talebinizi \"arıyorum\" diye yazarsanız hemen yayınlanır. Bu hâliyle gönderirseniz ekibimiz okur, sonra yayınlanır.";
export const SUPPLY_SEEKER_EDIT_LABEL = "Kendim düzenleyeyim";
export const SUPPLY_SEEKER_KEEP_LABEL = "Bu hâliyle devam et";
export const SUPPLY_REVIEW_NOTE =
  "Bu talep yayından önce ekibimizce incelenecek. Cümlenizi \"arıyorum\" diye düzeltirseniz inceleme gerekmez.";

/**
 * Cümlenin sonuna "arıyorum" eklenince talep gibi okunuyorsa o cümle önerilir
 * ("sahibinden kiralık ev" → "sahibinden kiralık ev arıyorum"). Ek, cümleyi
 * talebe çevirmiyorsa ("arabamı satıyorum") öneri yoktur; kişi kendisi yazar
 * ya da cümleyi incelemeye gönderir.
 */
export function buyerRewriteFor(text: string): string | null {
  const base = text.trim().replace(/[.!]+$/u, "").trim();
  if (!base) return null;
  const rewritten = `${base} arıyorum`;
  try {
    return understandRequest({ rawInput: rewritten }).requestScope.value === "DEMAND" ? rewritten : null;
  } catch {
    return null;
  }
}
