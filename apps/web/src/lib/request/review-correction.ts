import { CATEGORY_MISSING } from "@/lib/request-understanding/publish-disposition";
import { UNRESOLVED_CATEGORY_SLUG } from "./raw-input";

export const REVIEW_LIMITS = { title: [3, 160], description: [10, 10_000], reason: [5, 2_000] } as const;
export type ReviewCorrection = { categorySlug?: string; title?: string; description?: string };

export const REVIEW_CATEGORY_WHERE = {
  isActive: true,
  slug: { notIn: [UNRESOLVED_CATEGORY_SLUG, "unknown", ""] },
};

type Category = { slug: string; isActive: boolean };

export function isReviewCategory(category: Category): boolean {
  return category.isActive && !REVIEW_CATEGORY_WHERE.slug.notIn.includes(category.slug.trim());
}

export function requiresCategoryChoice(details: string | null, category: Category): boolean {
  return !isReviewCategory(category) || (details ?? "").replace(/^[^:]*:\s*/u, "")
    .split(",").some(tag => tag.trim() === CATEGORY_MISSING);
}
