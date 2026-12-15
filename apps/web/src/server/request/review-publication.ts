import { buildDiscoveryProjectionFromState, resolveServerFieldAuthority } from "@/lib/discovery";
import { syncFromText } from "@/lib/request-composer/sync";
import { requestPublishDisposition } from "@/lib/request-understanding/publish-disposition";
import { understandRequest } from "@/lib/request-understanding/understand-request";
import { restoredFieldAnswers, type StoredFieldValueRow } from "./mapper";

/** A reviewer can clarify a demand, never convert it to prohibited content. */
export function acceptsPublicCopy(text: string) {
  const { requestScope } = understandRequest({ rawInput: text });
  return requestPublishDisposition({
    requestScope: requestScope.value, scopeConfidence: requestScope.confidence,
    scopeEvidence: requestScope.evidence,
  }).decision !== "BLOCK";
}

/**
 * Rebuild discovery when the root changes. The editor's wording is not
 * evidence that the buyer stated anything. Reuse only the original text
 * and stored answers. An unrelated old taxonomy path must never survive.
 */
export function reviewProjection(categoryId: string, rawInput: string, fields: StoredFieldValueRow[]) {
  const { state } = syncFromText(null, rawInput, { structured: { categoryId } });
  const candidate = buildDiscoveryProjectionFromState(state);
  const projection = candidate.categoryId === categoryId && candidate.taxonomyNodeIds.every(
    id => id === `tax:${categoryId}` || id.startsWith(`tax:${categoryId}:`),
  ) ? candidate : buildDiscoveryProjectionFromState({ ...syncFromText(null, "").state, categoryId });
  const normalized = resolveServerFieldAuthority({
    projection, rawInput, categoryId, answers: restoredFieldAnswers(fields),
  });
  if (!normalized) throw new Error("İnceleme sonrası keşif verisi oluşturulamadı.");
  return normalized;
}
