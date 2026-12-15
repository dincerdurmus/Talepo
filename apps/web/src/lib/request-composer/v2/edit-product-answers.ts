import { parseDiscoveryProjection, projectionAuthorityOf } from "@/lib/discovery/validate-filter";
import { getCategoryById } from "@/lib/request-category-engine";
import type { CanonicalRequestState, PublishFieldAnswer } from "@/lib/request-composer";
import { productAnswerLines } from "./product-answer-lines";

type Fields = CanonicalRequestState["fields"];

/** Use the same question profiles and display values as the initial publication. */
export function editProductAnswerLines(categoryId: string, fields: Fields, formKeys: string[]) {
  const value = (key: string) => fields[key]?.kind === "VALUE" ? fields[key]?.value : null;
  return productAnswerLines({
    categoryId,
    needType: value("needType"),
    productType: value("productType") ?? value("solutionType") ?? value("applianceType") ??
      value("furnitureType") ?? value("babyProductType") ?? value("kitchenProductType") ?? value("machineType"),
    fields, formKeys,
  });
}

/** Restore only explicit product answers omitted by the category form.
 * The caller drops these when the buyer rewrites the original request. */
export function restoredProductAnswers(raw: unknown, categoryId: string): Record<string, PublishFieldAnswer> {
  const projection = parseDiscoveryProjection(raw);
  const category = getCategoryById(categoryId);
  if (!category || !projection || projection.categoryId !== categoryId) return {};
  const fields: Fields = {};
  for (const [key, value] of Object.entries(projection.attributes ?? {})) {
    if (typeof value !== "string" || !value.trim() || projectionAuthorityOf(projection, key, "attributes") !== "USER_EXPLICIT") continue;
    fields[key] = { kind: "VALUE", value, provenance: "EXPLICIT_BROWSE" };
  }
  const formKeys = [...category.fields, ...category.commonFields].map((f) => f.key);
  const rows = editProductAnswerLines(categoryId, fields, formKeys);
  return Object.fromEntries(rows.map(({ key }) => [key, { mode: "VALUE", value: fields[key]!.value! }]));
}
