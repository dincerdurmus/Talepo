import { getBuiltInCategoryById } from "@/lib/request-category-engine";
import type { RequestUnderstandingResult } from "@/lib/request-understanding/types";
import type { AssistantView } from "@/lib/request-assistant-contract";

/** The eleven built-in roots own prepared questions and category clarification.
 * Only the canonical decision (or an explicit form selection) can select this
 * route. A URL hint, extraction field, or runtime-only category cannot. */
export function catalogQuestionsManagedByApp(
  understanding: Pick<RequestUnderstandingResult, "category">,
  selectedRootCategoryId?: string | null,
): boolean {
  if (selectedRootCategoryId && getBuiltInCategoryById(selectedRootCategoryId)) return true;
  const category = understanding.category;
  if (category.value && getBuiltInCategoryById(category.value)) return true;
  // Ambiguity between known roots stays in Single Brain's existing category
  // clarification flow; ambiguity is not evidence of an out-of-catalog product.
  return (category.alternatives ?? []).some((candidate) => !!getBuiltInCategoryById(candidate.value));
}

/** A missing/error/in-flight answer is not a completed product-question stage. */
export function assistantQuestionStage(input: {
  managedExternally: boolean;
  busy: boolean;
  conversation: Pick<AssistantView, "status" | "question" | "product" | "extraction"> | null;
}) {
  if (!input.managedExternally) return { pending: false, verifiedOutsideProduct: false };
  const c = input.conversation;
  const kind = c?.extraction?.request_kind;
  return {
    pending: input.busy || c?.status !== "done" || !!c?.question,
    // Unresolved identity, services and unsupported requests do not acquire a
    // physical-purchase obligation merely because no catalog root matched.
    verifiedOutsideProduct: !!c?.product?.trim() &&
      (kind === "product" || kind === "part" || kind === "manufacture"),
  };
}
