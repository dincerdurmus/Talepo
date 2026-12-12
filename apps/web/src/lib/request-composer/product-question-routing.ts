import { getBuiltInCategoryById, resolveCategoryQuestionContract } from "@/lib/request-category-engine";
import type { RequestUnderstandingResult } from "@/lib/request-understanding/types";
import type { AssistantView } from "@/lib/request-assistant-contract";

import { toResolverFieldBag } from "./build-state";
import { syncFromText } from "./sync";

/**
 * HİZMETLERDE SORUYU KİM SORAR (kurucu, 2026-12-13: "bunları yapay zekâ karar
 * vermeyecek mi?").
 *
 * Hizmetler kökünde hazır soru kümesi yalnız bazı hizmetlerde vardır (ev
 * temizliği, evden eve nakliyat, elektrikçi, boya badana, halı yıkama gibi).
 * Kümesi olmayan hizmette uygulamanın elinde tek genel soru kalıyordu: "İş ne
 * kadar büyük? Kaç oda, kaç metrekare ya da kaç parça?". Canlıda web sitesi
 * talebinde bu soru ekrana çıktı (ölçüm 2026-12-13); fotoğrafçı, muhasebeci,
 * çeviri, tamir ve özel ders için de aynı soru sıradaydı.
 *
 * Karar: hazır kümesi olan hizmette soruları uygulama sormaya devam eder;
 * kümesi olmayan hizmette ürün sorusunu asistan seçer. Kategori "Hizmetler"
 * olarak kalır; değişen yalnız sorunun kaynağıdır. Asistan kapalıysa sayfa
 * eski sabit listeye döner.
 *
 * Yalnız kendine ait alanı olan sözleşme "hazır küme" sayılır. Logo tasarımı
 * gibi yalnız ortak alanları taşıyan sözleşme hazır küme değildir.
 */
const SERVICE_ROOT_ID = "services";
const SERVICE_COMMON_KEYS: ReadonlySet<string> = new Set([
  "serviceType", "needType", "city", "district", "budget", "delivery", "quantity", "locationMode",
]);
const preparedServiceCache = new Map<string, boolean>();

export function serviceHasPreparedQuestions(text: string | null | undefined): boolean {
  const raw = (text ?? "").trim();
  /* Metin yoksa karar verilemez; eski davranış korunur. */
  if (!raw) return true;
  const cached = preparedServiceCache.get(raw);
  if (cached !== undefined) return cached;
  const bag = toResolverFieldBag(syncFromText(null, raw).state);
  const contract = resolveCategoryQuestionContract({
    categoryId: SERVICE_ROOT_ID,
    productType: bag.productType ?? bag.solutionType ?? bag.serviceType ?? null,
    needType: bag.needType ?? null,
  });
  const prepared = !!contract && contract.allowedCandidateFieldKeys.some((key) => !SERVICE_COMMON_KEYS.has(key));
  /* Sayfa bu kararı her çizimde sorar; aynı metin yeniden çözümlenmez. */
  if (preparedServiceCache.size >= 64) preparedServiceCache.clear();
  preparedServiceCache.set(raw, prepared);
  return prepared;
}

/** The eleven built-in roots own prepared questions and category clarification.
 * Only the canonical decision (or an explicit form selection) can select this
 * route. A URL hint, extraction field, or runtime-only category cannot.
 * Exception: a service without a prepared question set (see above). */
export function catalogQuestionsManagedByApp(
  understanding: Pick<RequestUnderstandingResult, "category"> & { rawInput?: string | null },
  selectedRootCategoryId?: string | null,
): boolean {
  const category = understanding.category;
  const decided =
    (selectedRootCategoryId ? getBuiltInCategoryById(selectedRootCategoryId) : null) ??
    (category.value ? getBuiltInCategoryById(category.value) : null);
  if (decided) return decided.id !== SERVICE_ROOT_ID || serviceHasPreparedQuestions(understanding.rawInput);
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
