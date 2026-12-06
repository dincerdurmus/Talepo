/**
 * KULLANICIYA GÖSTERİLEN ALT KATEGORİ ADI (kurucu, 2026-12-06).
 *
 * Kurucu canlıda gördü: "Arçelik 55 inç televizyon" yazan kişiye kategori
 * "Teknoloji › Donanım" olarak gösteriliyordu. "Donanım olarak bilinmez o alt
 * kategori ağacı." Aynı karar 2026-08-23'te kategori ağacı için zaten
 * verilmişti: "Donanım" ara katmanı ağaçta görünmez, içindeki gruplar (TV ve
 * görüntü, Bilgisayar, Cep Telefonu & Aksesuar…) doğrudan Teknoloji altında
 * listelenir (bkz. `knowledge/browse.ts`). Kart başlığı ve kategori adımı ise
 * hâlâ şema slug'ının ham adını yazıyordu.
 *
 * Bu yardımcı o kararı yazılan her yüze taşır: Teknoloji › Donanım için
 * etiket, anlama yolunun kendi grup adımıdır ("TV ve görüntü"). Grup
 * bilinmiyorsa alt kategori hiç yazılmaz ve yalnız kök adı kalır; "Donanım"
 * hiçbir durumda kullanıcıya çıkmaz. Şema ve slug sözleşmesi değişmez:
 * eşleşme hâlâ `subcategorySlug=donanim` taşır, değişen yalnız görünen addır.
 */

import { subcategorySlug as slugify } from "@/lib/knowledge/slug";

import type { BrowsePathStep } from "./types";

/** Ağaçta görünmeyen ara katmanlar: kök kimliği → alt kategori slug'ı. */
const HOISTED_SUBCATEGORIES: Record<string, string> = {
  technology: "donanim",
};

export function isHoistedSubcategory(
  categoryId: string | null | undefined,
  slug: string | null | undefined,
): boolean {
  if (!categoryId || !slug) return false;
  return HOISTED_SUBCATEGORIES[categoryId] === slug;
}

export function displaySubcategoryLabel(input: {
  categoryId: string | null | undefined;
  subcategorySlug: string | null | undefined;
  /** Kök kategorinin şema alt kategori adları. */
  subcategories: readonly string[];
  /** Anlama yolunun kendisi (`resolveBrowsePath`); grup adı buradan okunur. */
  browsePath?: readonly BrowsePathStep[] | null;
}): string | null {
  const slug = input.subcategorySlug?.trim() || null;
  if (!slug) return null;

  if (isHoistedSubcategory(input.categoryId, slug)) {
    const group = input.browsePath?.find((step) => step.kind === "group");
    const label = group?.label?.trim();
    return label ? label : null;
  }

  return input.subcategories.find((label) => slugify(label) === slug) ?? null;
}
