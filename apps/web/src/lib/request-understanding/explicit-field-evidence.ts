import { findProvinceAndDistrictInText, textMentionsPlace } from "@/lib/geo/turkey-districts";
import { withoutRejectedRequestClauses } from "@/lib/ai/parser/negation";
import { readTireRequestContext } from "./tire-request-context";

/** Narrow, source-bound equivalences; a stored provenance label is not evidence. */
export function explicitFieldEvidence(raw: string, key: string, value: string) {
  const text = withoutRejectedRequestClauses(raw);
  if (key === "tireItemType" || key === "needType") {
    const tire = readTireRequestContext(text);
    if (tire?.isTireRequest && !tire.serviceType &&
        ((key === "needType" && value === "tire") || (key === "tireItemType" && value === tire.family))) {
      return { kind: "explicit" as const, evidence: "readTireRequestContext:affirmed-tire-object", canonicalId: "" };
    }
  }
  if (key === "serviceType") {
    const forms: Record<string, RegExp> = {
      "fotoğrafçı": /(?<![\p{L}\p{N}])fotoğrafçı(?:sı|si)?(?![\p{L}\p{N}])/iu,
      "ders": /(?<![\p{L}\p{N}])ders(?:i)?(?![\p{L}\p{N}])/iu,
      "bakım": /(?<![\p{L}\p{N}])bak[ıi]m(?:[ıi])?(?![\p{L}\p{N}])/iu,
    };
    const match = forms[value]?.exec(text);
    if (match) return { kind: "explicit" as const, evidence: match[0], canonicalId: "" };
  }
  if (key === "city") {
    const geo = findProvinceAndDistrictInText(text);
    if (geo && value === [geo.il, geo.ilce].filter(Boolean).join(" / ")) {
      return { kind: textMentionsPlace(text, geo.il) ? "explicit" as const : "catalog" as const,
        evidence: `findProvinceAndDistrictInText:${geo.il}/${geo.ilce}`, canonicalId: `geo:${geo.il}/${geo.ilce}` };
    }
  }
  return null;
}
