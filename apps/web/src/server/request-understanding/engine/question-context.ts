import { getBuiltInCategoryById } from "@/lib/request-category-engine";
import { catalogQuestionsManagedByApp } from "@/lib/request-composer/product-question-routing";
import { isUnsupportedRequestScope } from "@/lib/request-understanding/types";
import { understandRequest } from "../understand-request";
import type { Json } from "./contracts";

export function trustedQuestionContext(text: string, selectedRootCategoryId?: string) {
  const canonical = understandRequest(text);
  const selected = selectedRootCategoryId ? getBuiltInCategoryById(selectedRootCategoryId)?.id : undefined;
  const context: Record<string, Json> = {
    catalog_questions_managed_by_app: catalogQuestionsManagedByApp(canonical, selected),
  };
  // An explicit form selection can select a known question contract, but it
  // cannot bypass the canonical scope gate or invent a catalog category.
  if (selected) context.selected_root_category = selected;
  if (canonical.subject.kind.value === "PART" && canonical.subject.kind.status === "CONFIDENT") context.is_spare_part = true;
  return { context, blocked: isUnsupportedRequestScope(canonical.requestScope.value) };
}
