/**
 * ÜRÜN SORULARININ CEVAPLARI TEDARİKÇİYE GİDER (kurucu, 2026-12-03).
 *
 * Ölçüldü: biberonda "Hacim: 240-260 ml", "Malzeme: Cam" ve "Marka: Chicco"
 * cevapları kartta görünüyor ama yayınlanan açıklamada yer almıyordu. Sebep,
 * ürünün kendi sorularının (hazır ürün listesi ve yapay zekânın ürün rehberi)
 * kategori formunda alan olmamasıydı; açıklama yalnız form alanlarını yazıyordu.
 *
 * Bu modül kişinin kendi verdiği (yazdığı ya da seçtiği) cevapları satır satır
 * döndürür. Çıkarım (kişinin onaylamadığı tahmin) satır olmaz; tedarikçiye
 * alıcının söylemediği bir şart yazılmaz. Kategori formunda zaten alan olan
 * anahtarlar burada tekrar edilmez.
 */
import { classifyAnswerAuthority, mayCloseQuestion } from "@/lib/request-composer/answer-authority";

import { composerFieldDisplayValue } from "./display-format";
import { listProfilesForCategory } from "./question-profiles";

/** Formda alanı olmayan kategorilerde de tedarikçinin bilmesi gereken kimlik cevapları. */
const IDENTITY_KEYS: Record<string, string> = { brand: "Marka", model: "Model" };

export function productAnswerLines(input: {
  categoryId: string | null | undefined;
  needType?: string | null;
  productType?: string | null;
  fields: Record<string, { kind?: string; value?: unknown; provenance?: string | null } | undefined> | null | undefined;
  /** Kategori formunda zaten yazılan anahtarlar. */
  formKeys: Iterable<string>;
}): Array<{ key: string; label: string; value: string }> {
  const categoryId = input.categoryId?.trim();
  if (!categoryId || !input.fields) return [];
  const formKeys = new Set(input.formKeys);
  const out: Array<{ key: string; label: string; value: string }> = [];
  const push = (key: string, label: string) => {
    if (formKeys.has(key) || out.some((row) => row.key === key)) return;
    const field = input.fields?.[key];
    if (!field || !mayCloseQuestion(classifyAnswerAuthority(field as never))) return;
    const raw = String(field.value ?? "").trim();
    if (!raw || raw.startsWith("__")) return;
    const value = composerFieldDisplayValue({ key, value: raw, categoryId });
    if (value) out.push({ key, label, value });
  };
  for (const [key, label] of Object.entries(IDENTITY_KEYS)) push(key, label);
  for (const profile of listProfilesForCategory({ categoryId, needType: input.needType, productType: input.productType })) {
    if (!profile.productGuide && !profile.contractScope?.whenProductTypes?.length) continue;
    push(profile.fieldKey, profile.summaryLabel);
  }
  return out;
}
