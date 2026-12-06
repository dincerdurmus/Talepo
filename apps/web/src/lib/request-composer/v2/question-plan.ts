/**
 * KURAL MOTORUNUN SORU PLANI — TEK CÜMLEDEN (kurucu, 2026-12-06).
 *
 * Soru editörü (yapay zekâ) bu planı okur: kural motoru bu cümle için hangi
 * soruları, hangi sırayla ve hangi seçeneklerle sorardı? Plan `/talep`
 * sayfasının çağırdığı aynı üretim fonksiyonlarından kurulur
 * (`syncFromText` → `resolveHybridQuestions` → `filterRenderableCandidates`
 * → `scheduleComposerQuestions` → `scheduledToFocusedQuestion`); burada
 * ikinci bir soru mantığı yoktur. Serbest metin modelidir: kişinin elle
 * seçtiği kategori ya da verdiği cevaplar yoktur.
 *
 * Saf modüldür: ağ, veritabanı ve yapay zekâ çağrısı yapmaz.
 */

import {
  getVisibleCategoryFields,
  isFieldRequired,
  resolveRequestCategory,
  withCategoryFieldDefaults,
} from "@/lib/request-category-engine";
import { resolveHybridQuestions } from "@/lib/request-composer/questions";
import { syncFromBrowse, syncFromText } from "@/lib/request-composer/sync";
import {
  filterRenderableCandidates,
  softFillFromComposerState,
} from "@/lib/request-composer/ui-helpers";
import {
  completenessFromUnderstanding,
  resolveSchemaCategory,
  strategyResolutionFromUnderstanding,
} from "@/lib/request-understanding/activation-bridge";

import { scheduleComposerQuestions, scheduledToFocusedQuestion } from "./focused-questions";

export type PlannedQuestion = {
  key: string;
  prompt: string;
  label: string;
  /** Zamanlayıcının önemi; "publish_required" yayını tutar. */
  importance: string;
  /** Seçenekler (yumuşak çıkışlar hariç). Boşsa serbest giriştir. */
  options: Array<{ value: string; label: string }>;
};

export type RuleQuestionPlan = {
  categoryId: string | null;
  categoryConfident: boolean;
  /** Cümleden okunan değerler (anahtar → değer). */
  known: Record<string, string>;
  /** Yayından önce sorulanlar (bütçe, konum, adet…) ve sırası. */
  required: PlannedQuestion[];
  /** Yayın hazırken sırayla önerilen sorular. */
  optional: PlannedQuestion[];
};

const MAX_OPTIONAL = 12;

export function buildRuleQuestionPlan(
  text: string,
  options: {
    /**
     * Sayfanın son kategorisi (kişinin seçimi ya da imzalı yapay zekâ kararı).
     * Kural motoru başka kökte kalmışsa sayfa bu kökün sorularını sorar; plan
     * da aynısını kurmalı, yoksa editör sayfada olmayan soruları düzenler.
     * Yalnız bilinen kök kabul edilir.
     */
    categoryId?: string | null;
    /**
     * Kişinin seçtiği talep türü. Araç soruları gibi bazı sorular ancak talep
     * türü seçilince açılır; plan da o hâliyle kurulur.
     */
    needType?: string | null;
  } = {},
): RuleQuestionPlan {
  const read = syncFromText(null, text).state;
  const needType = options.needType?.trim() || null;
  const state = needType ? syncFromBrowse(read, { key: "needType", value: needType, isAny: false }).state : read;
  const understanding = state.understanding;
  const schema = resolveSchemaCategory(understanding);
  const override = options.categoryId?.trim() || null;
  const overrideKnown = override != null && resolveRequestCategory(override).id === override;
  const categoryId = overrideKnown ? override : (state.categoryId ?? understanding.category.value ?? null);
  const known: Record<string, string> = {};
  for (const [key, field] of Object.entries(state.fields ?? {})) {
    if (field?.kind === "VALUE" && field.value != null && String(field.value).trim()) known[key] = String(field.value);
  }
  if (!categoryId) {
    return { categoryId: null, categoryConfident: false, known, required: [], optional: [] };
  }

  const category = resolveRequestCategory(categoryId);
  const values = withCategoryFieldDefaults(categoryId, softFillFromComposerState(state));
  const dynamicFields = getVisibleCategoryFields(category.fields, values, categoryId, {
    subcategorySlug: state.subcategorySlug,
    taxonomyNodeId: state.taxonomyNodeId,
  });
  const strategy = strategyResolutionFromUnderstanding(understanding).strategy;
  const visibleCommonFieldKeys = new Set(
    category.commonFields.map((field) => (typeof field === "string" ? field : (field as { key: string }).key)),
  );
  const understandingCity = understanding.location?.city?.value ?? "";
  const hybrid = resolveHybridQuestions(state, {
    strategy,
    completeness: completenessFromUnderstanding(understanding, values),
    dynamicFields,
    requiredDynamicKeys: dynamicFields.filter((field) => isFieldRequired(field, values)).map((field) => field.key),
  });
  const candidates = filterRenderableCandidates({
    hybridQuestionResult: hybrid,
    visibleDynamicFields: dynamicFields,
    missingFields: dynamicFields.filter((field) => isFieldRequired(field, values) && !values[field.key]?.trim()),
    dynamicValues: values,
    requestText: text,
    activeCategoryId: categoryId,
    isRealEstate: categoryId === "real-estate",
    realEstateLocationMissing: false,
    visibleCommonFieldKeys,
    mergedCommonDraft: { city: understandingCity },
    understandingCity,
    budgetRequired: visibleCommonFieldKeys.has("budget"),
    hasBudget: false,
    strategy,
    canonicalFields: state.fields,
  });
  const byKey = new Map(candidates.map((candidate) => [candidate.fieldKey, candidate]));
  const extras = {
    productType: known.productType ?? null,
    needType: known.needType ?? null,
    brand: known.brand ?? null,
    listingType: known.listingType ?? null,
  };
  const toPlanned = (q: Parameters<typeof scheduledToFocusedQuestion>[0]): PlannedQuestion => {
    const focused = scheduledToFocusedQuestion(q, byKey.get(q.fieldKey), extras);
    return {
      key: q.fieldKey,
      prompt: q.prompt,
      label: q.summaryLabel,
      importance: q.importance,
      options: (focused.control?.options ?? [])
        .filter((option) => !option.soft && !option.opensCustom)
        .map((option) => ({ value: option.value, label: option.label })),
    };
  };

  const first = scheduleComposerQuestions({ categoryId, candidates, values: { ...values }, rawText: text });
  const required = first.visible.filter((q) => first.blockingFieldKeys.includes(q.fieldKey)).map(toPlanned);

  const optional: PlannedQuestion[] = [];
  const asked: string[] = [];
  for (let step = 0; step < MAX_OPTIONAL; step += 1) {
    const next = scheduleComposerQuestions({
      categoryId,
      candidates,
      values: { ...values, budget: values.budget || "1", city: values.city || "İstanbul / Kadıköy" },
      rawText: text,
      realEstateLocationComplete: true,
      optionalSkippedKeys: asked,
    }).recommended[0];
    if (!next) break;
    asked.push(next.fieldKey);
    optional.push(toPlanned(next));
  }

  return { categoryId, categoryConfident: overrideKnown || schema.confident, known, required, optional };
}
