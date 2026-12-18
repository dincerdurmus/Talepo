import { parseNeighborhoods } from "@/lib/geo/neighborhoods";
import { parseRealEstateCity } from "@/lib/geo/turkey-districts";
import { pinBrowseSemanticContext } from "@/lib/request-composer/apply-browse";
import { resolveBrowseSemanticRole } from "@/lib/request-composer/browse-semantic-role";
import { isRemoteLocationAnswer, remoteLocationAllowed } from "@/lib/request-composer/remote-location";
import { syncFromBrowse, syncFromText } from "@/lib/request-composer/sync";
import { isAnySentinel } from "@/lib/request-composer/types";
import { planAnswerApplication, type PlanCommonFieldKey } from "@/lib/request-composer/v2/answer-apply-plan";
import type { ChatDraft } from "./chat";

/** Explicit tile choices have the same priority as the category walk on /talep.
 * A category inferred from text must never enter this branch. */
export function readSelectedCategory(text: string, categoryId: string, subcategorySlug: string | null) {
  const { needType } = resolveBrowseSemanticRole({ categoryId, subcategorySlug });
  const { state } = syncFromText(null, text, {
    force: true,
    structured: { categoryId, fieldValues: needType ? { needType } : undefined },
  });
  return pinBrowseSemanticContext(state, { categoryId, subcategorySlug });
}

/** Project the conversation through the normal answer plan, exactly once when
 * entering review. A later edit in the form must win over the initial reply. */
export function planGeneralHandoff(draft: ChatDraft | undefined) {
  if (!draft || draft.job || !draft.answers) return null;
  const text = draft.text.trim();
  const selection = draft.categorySelected ? draft.categoryId : undefined;
  let state = selection
    ? readSelectedCategory(text, selection, draft.subcategorySlug ?? null)
    : syncFromText(null, text).state;
  const manualValues: Record<string, string> = {};
  const common: Partial<Record<PlanCommonFieldKey, string>> = {};
  const answered = new Set<string>();
  const skipped = new Set<string>();

  function apply(fieldKey: string, value?: string) {
    if (!value?.trim()) return;
    const plan = planAnswerApplication({
      fieldKey, rawValue: isAnySentinel(value) ? "no_preference" : value, currentText: text,
    });
    if (plan.noop === "optional_skip") skipped.add(plan.fieldKey);
    if (plan.noop) return;
    for (const effect of plan.effects) {
      if (effect.kind === "canonical") {
        state = syncFromBrowse(state, {
          key: effect.fieldKey, value: effect.value, kind: effect.valueKind, isAny: effect.isAny,
        }).state;
        answered.add(plan.fieldKey);
      } else if (effect.kind === "common") common[effect.fieldKey] = effect.value;
      else if (effect.kind === "cityFilter") common.city = effect.value;
      else if (effect.kind === "dynamic") manualValues[effect.fieldKey] = effect.value;
      // Identity clarifications are already reflected in draft.text by Maira.
    }
  }

  const productAnswers = new Map<string, string>();
  for (const { key, value } of draft.answers) {
    if ((key === "quantity" || key === "delivery") && value === "skip_optional" && !draft[key]) {
      skipped.add(key);
    }
    if (!/^[a-z][a-z0-9_]*$/i.test(key) || key in Object.prototype ||
        ["city", "district", "locationMode", "budget", "quantity", "delivery", "deliveryDays", "title"].includes(key)) continue;
    productAnswers.set(key, value);
  }
  for (const [key, value] of productAnswers) if (key !== "neighborhoods") apply(key, value);
  const city = [draft.city, draft.district].filter(Boolean).join(" / ");
  if (!isRemoteLocationAnswer(draft.city) || remoteLocationAllowed(state)) apply("city", city);
  const location = state.categoryId === "real-estate" ? parseRealEstateCity(common.city) : null;
  if (location?.ilce) apply("neighborhoods", productAnswers.get("neighborhoods"));
  apply("quantity", draft.quantity);
  apply("delivery", draft.delivery);
  apply("budget", draft.budget);
  const neighborhoods = state.fields.neighborhoods;
  const realEstate = location?.ilce ? {
    ...location, mahalleler: neighborhoods?.kind === "VALUE" ? parseNeighborhoods(neighborhoods.value) : [],
  } : null;

  return { state, common, realEstate, manualValues, answered: [...answered], skipped: [...skipped], selection };
}
