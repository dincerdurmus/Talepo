/**
 * Kategori, alt kategori ve grup kutucuğu seçildiğinde metin kutusuna dökülen
 * cümle ve ondan kurulan talep durumu.
 *
 * Hook'tan ayrıldı (2026-11-30) ki doğrulayıcı aynı yolu bütün kutucuklarda
 * koşabilsin; hook bu fonksiyonu çağırır, kopyası yoktur.
 */

import type { BrowseNode } from "@/lib/knowledge/types";

import { pinBrowseSemanticContext } from "./apply-browse";
import { syncFromText } from "./sync";
import type { CanonicalRequestState } from "./types";

export function browseGroupSeedText(node: BrowseNode, stackText: string): string {
  return node.meta?.listingType
    ? `${node.meta.listingType} konut arıyorum.`
    : stackText || `${node.label} arıyorum.`;
}

function structuredForSubcategory(walkCategoryId: string | null, walkSubSlug: string | null) {
  return {
    categoryId: walkCategoryId ?? undefined,
    fieldValues:
      walkSubSlug === "yedek-parca"
        ? { needType: "part" }
        : walkSubSlug === "arac-satin-alma"
          ? { needType: "vehicle" }
          : walkSubSlug === "arac-bakim"
            ? { needType: "service" }
            : walkSubSlug === "lastik-ve-jant"
              ? { needType: "tire" }
              : undefined,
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
  return seedState(input.seed);
}
