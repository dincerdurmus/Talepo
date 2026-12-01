/**
 * Kategori, alt kategori ve grup kutucuğu seçildiğinde metin kutusuna dökülen
 * cümle ve ondan kurulan talep durumu.
 *
 * Hook'tan ayrıldı (2026-11-30) ki doğrulayıcı aynı yolu bütün kutucuklarda
 * koşabilsin; hook bu fonksiyonu çağırır, kopyası yoktur.
 */

import type { BrowseNode } from "@/lib/knowledge/types";

import { pinBrowseSemanticContext, type BrowseSelectionInput } from "./apply-browse";
import { createBrowseOnlyState, syncFromBrowse, syncFromText } from "./sync";
import type { CanonicalRequestState } from "./types";

export function browseGroupSeedText(node: BrowseNode, stackText: string): string {
  return node.meta?.listingType
    ? `${node.meta.listingType} konut arıyorum.`
    : stackText || `${node.label} arıyorum.`;
}

function needTypeForSubcategory(walkSubSlug: string | null): { needType: string } | undefined {
  return walkSubSlug === "yedek-parca"
    ? { needType: "part" }
    : walkSubSlug === "arac-satin-alma"
      ? { needType: "vehicle" }
      : walkSubSlug === "arac-bakim"
        ? { needType: "service" }
        : walkSubSlug === "lastik-ve-jant"
          ? { needType: "tire" }
          : undefined;
}

function structuredForSubcategory(walkCategoryId: string | null, walkSubSlug: string | null) {
  return {
    categoryId: walkCategoryId ?? undefined,
    fieldValues: needTypeForSubcategory(walkSubSlug),
  };
}

/**
 * UÇ SEÇİMİ (ürün, hizmet, marka, emlak tipi). Seçim önce alana yazılır,
 * sonra kutucuk yolundan kurulan cümle bir kez okunur; kutucuktan gelen alan
 * okumanın üstünde kalır. Hook'tan ayrıldı (2026-12-01) ki "hangisi" adımının
 * doğrulayıcısı her ucu sayfanın çağırdığı aynı fonksiyonla seçebilsin;
 * hook bu fonksiyonu çağırır, kopyası yoktur.
 */
export function seedBrowseSelectionState(input: {
  previous: CanonicalRequestState | null;
  selection: BrowseSelectionInput;
  /** Kutucuk yolundan kurulan cümle; boşsa seçimin kendi cümlesi kullanılır. */
  stackText: string;
  /**
   * Dokunulan ucun adı. Yol cümlesi ucu taşımıyorsa ("Lastik › Kış lastiği"
   * yolu "lastik arıyorum." kuruyor) cümle uçtan kurulur: kişi kış lastiğine
   * dokunduysa ekranda ve okumada kış lastiği yazmalıdır. Verilmezse yol
   * cümlesi olduğu gibi kullanılır.
   */
  leafLabel?: string;
  walkCategoryId: string | null;
  walkSubSlug: string | null;
}): { state: CanonicalRequestState; text: string } {
  const { selection, walkCategoryId, walkSubSlug } = input;
  const pinned =
    walkCategoryId && walkSubSlug && input.previous
      ? pinBrowseSemanticContext(input.previous, {
          categoryId: walkCategoryId,
          subcategorySlug: walkSubSlug,
        })
      : input.previous;
  const picked = syncFromBrowse(pinned ?? createBrowseOnlyState([]), selection);
  const selected = picked.state;
  const fold = (value: string) => value.toLocaleLowerCase("tr-TR").replace(/ı/g, "i");
  const stackText =
    input.leafLabel && input.stackText && !fold(input.stackText).includes(fold(input.leafLabel))
      ? `${input.leafLabel} arıyorum.`
      : input.stackText;
  const text = stackText || selected.lastComposedText || `${selection.value} arıyorum.`;
  let result: ReturnType<typeof syncFromText>;
  try {
    result = syncFromText(selected, text, {
      force: true,
      structured: {
        categoryId: walkCategoryId ?? selected.categoryId ?? undefined,
        fieldValues: {
          ...(walkSubSlug && selected.fields.needType?.kind === "VALUE"
            ? { needType: String(selected.fields.needType.value ?? "") }
            : needTypeForSubcategory(walkSubSlug) ?? {}),
        },
      },
    });
  } catch {
    /* Okuma başarısızsa seçim yine yazılmış kalır; cümle ekrana konur. */
    return { state: selected, text };
  }
  return {
    text,
    state: {
      ...result.state,
      fields: {
        ...result.state.fields,
        [selection.key]: selected.fields[selection.key] ?? result.state.fields[selection.key]!,
        ...(selected.fields.needType?.provenance === "EXPLICIT_BROWSE"
          ? { needType: selected.fields.needType }
          : {}),
      },
      categoryId: walkCategoryId ?? result.state.categoryId ?? selected.categoryId ?? null,
      subcategorySlug:
        walkSubSlug ?? result.state.subcategorySlug ?? selected.subcategorySlug ?? null,
      taxonomyNodeId: selection.entityId?.startsWith("tax:")
        ? selection.entityId
        : result.state.taxonomyNodeId,
      lastComposedText: text,
      lastUserAction: "browse",
    },
  };
}

export function seedBrowseGroupState(input: {
  seed: string;
  node: BrowseNode;
  walkCategoryId: string | null;
  walkSubSlug: string | null;
}): CanonicalRequestState {
  const { node, walkCategoryId, walkSubSlug } = input;
  const structured = structuredForSubcategory(walkCategoryId, walkSubSlug);
  const seedState = (text: string): CanonicalRequestState => {
    const result = syncFromText(null, text, { force: true, structured });
    const seeded: CanonicalRequestState = {
      ...result.state,
      categoryId:
        node.kind === "category"
          ? node.categoryId || node.id
          : walkCategoryId ?? result.state.categoryId,
      subcategorySlug:
        node.kind === "subcategory" && node.meta?.subcategorySlug
          ? String(node.meta.subcategorySlug)
          : walkSubSlug ?? result.state.subcategorySlug,
      lastComposedText: text,
      lastUserAction: "browse",
    };
    return pinBrowseSemanticContext(seeded, {
      categoryId: seeded.categoryId,
      subcategorySlug: seeded.subcategorySlug,
    });
  };
  /*
    EKRANDAKİ CÜMLE = OKUNAN CÜMLE (canlı sitede ölçüldü, 2026-11-30).
    Bağlam sabitleme cümleyi güzelleştiriyor ("Ağ ve Modem arıyorum."
    → "Modem arıyorum."), anlama ise ilk cümleden kalıyordu. Sayfa
    ikisini farklı görünce anlamayı bayat sayıyor ve soru açmıyordu:
    73 kategori kutucuğunun 68'i "Maira düşünüyor" ekranında kalıyordu.
    Sabitleme cümleyi değiştirdiyse yeni cümle bir kez daha okunur.
  */
  const first = seedState(input.seed);
  const shown = first.lastComposedText ?? input.seed;
  if (shown.trim() === input.seed.trim()) return first;
  return { ...seedState(shown), lastComposedText: shown };
}
