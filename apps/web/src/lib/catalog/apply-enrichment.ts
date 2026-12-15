import { uv } from "@/lib/request-understanding/provenance";
import {
  AUTOMOTIVE_BRANDS,
  findBrand,
  isKnownAutomotiveModelName,
} from "@/lib/ai/parser/brand-catalog";
import { classifyBrandEvidence } from "@/lib/product-identity/brand-extraction";
import { stripTrailingPartNouns } from "@/lib/ai/parser/part-nouns";
import { looksLikeYearToken } from "@/lib/request-understanding/number-role";
import { withoutRejectedRequestClauses } from "@/lib/ai/parser/negation";
import type { RequestUnderstandingResult } from "@/lib/request-understanding/types";
import {
  enrichAutomotiveSubject,
  hasAutomotiveCatalogSignal,
} from "./automotive/enrich";
import { mergePositionIntoPartName } from "./part-display";
import type { AutomotiveSubjectEnrichment } from "./automotive/types";
import type { CatalogConfidence } from "./types";

const FILLABLE: CatalogConfidence[] = ["exact", "high"];

function catalogNumericConfidence(level: CatalogConfidence): number {
  switch (level) {
    case "exact":
      return 0.95;
    case "high":
      return 0.85;
    case "medium":
      return 0.7;
    case "low":
      return 0.45;
    default:
      return 0.2;
  }
}

/* Türkçe küçültme "I"yı "ı" yapar; "I30" ile katalogdaki "i30" aynı addır.
   Noktalı ve noktasız i burada aynı harf sayılır. */
function fold(value: string): string {
  return value.toLocaleLowerCase("tr-TR").replace(/ı/g, "i");
}

function looksLikeCompactUserModel(value: string): boolean {
  const t = value.trim();
  if (/^[A-Za-z][0-9]{2,3}[A-Za-z]?$/i.test(t)) return true;
  if (/^[0-9]{3}[ijd]$/i.test(t)) return true;
  if (/^[CESAGL]\s*[0-9]{3}$/i.test(t)) return true;
  return false;
}

function mayOverwrite(
  existing: { value?: unknown; provenance?: string } | undefined,
  nextLabel: string,
  slot: "brand" | "model" | "other" = "other",
  rawInput?: string,
): boolean {
  if (!existing?.value) return true;
  const current = String(existing.value);
  if (fold(current) === fold(nextLabel)) return true;
  // Catalog parent brand may replace a model token that was mis-slotted as brand
  if (slot === "brand" && isKnownAutomotiveModelName(current)) return true;
  // Alias → canonical manufacturer (alfa → Alfa Romeo) is the same identity
  if (slot === "brand") {
    const currentCanon = findBrand(current, AUTOMOTIVE_BRANDS);
    const nextCanon = findBrand(nextLabel, AUTOMOTIVE_BRANDS) ?? nextLabel;
    if (currentCanon && fold(currentCanon) === fold(nextCanon)) return true;
  }
  // Trailing requested-item nouns are not model identity ("156 tampon" → "156")
  if (slot === "model") {
    const stripped = stripTrailingPartNouns(current);
    if (stripped && fold(stripped) === fold(nextLabel)) return true;
  }
  /*
    KATALOG ADI KİŞİNİN YAZDIĞI İFADENİN TAMAMIDIR (ölçüldü 2026-11-30).
    Ayrıştırıcı markadan sonraki TEK sözcüğü model sayıyor: "Renault Grand
    Scenic" → "Grand", "Toyota Land Cruiser" → "Land", "Mercedes B Serisi" →
    "B". Katalog aynı metinde tam adı buluyordu ama "farklı açık jetonu ezme"
    kuralı yüzünden yazılamıyordu; 803 modelin 256'sı böyle yarım okunuyordu.
    Açık jeton katalog adının bir sözcüğüyse ve katalog adı metinde aynen
    geçiyorsa bu farklı bir jeton değil, aynı ifadenin kesilmiş hâlidir.
  */
  if (slot === "model" && rawInput) {
    const nextWords = fold(nextLabel).split(/\s+/).filter(Boolean);
    if (
      nextWords.length > 1 &&
      nextWords.includes(fold(current)) &&
      fold(rawInput).replace(/\s+/g, " ").includes(nextWords.join(" "))
    ) {
      return true;
    }
  }
  // Year tokens are never identity — catalog may replace them
  if (looksLikeYearToken(current)) return true;
  // Keep user-typed compact codes (C200, 320i) over family names (C Serisi)
  if (
    slot === "model" &&
    looksLikeCompactUserModel(current) &&
    rawInput &&
    fold(rawInput).replace(/\s+/g, "").includes(fold(current).replace(/\s+/g, ""))
  ) {
    return false;
  }
  // Never replace a different EXPLICIT user token
  if (existing.provenance === "EXPLICIT") return false;
  return true;
}

/**
 * Non-destructive catalog layer.
 * Never throws. Never blocks request creation. Never invents OEM.
 * Generation/engine never copy onto requestSubject (sought part stays the subject).
 * Displayable generation/engine may soft-fill attributes when not EXPLICIT.
 * Catalog fuel is not written over request-understanding fuel.
 */
export function applyCatalogEnrichment(
  result: RequestUnderstandingResult,
): RequestUnderstandingResult {
  try {
    const automotiveContext =
      result.category.value === "automotive" ||
      result.requestSubject.kind.value === "VEHICLE" ||
      result.requestSubject.parentEntity?.kind === "VEHICLE" ||
      result.subject.kind.value === "VEHICLE" ||
      result.subject.kind.value === "PART";

    // Bilgisayar belleğindeki RAM, araç markası RAM için kanıt değildir.
    if (!automotiveContext && result.category.value === "technology" &&
        /(?:\d\s*(?:gb|tb)\s+ram\b|\bram\s*:?\s*\d+\s*(?:gb|tb)\b)/iu.test(result.rawInput)) {
      return result;
    }
    const enrichment = enrichAutomotiveSubject({
      rawText: withoutRejectedRequestClauses(result.rawInput),
      automotiveContext,
    });

    const next: RequestUnderstandingResult = {
      ...result,
      catalogEnrichment: enrichment,
    };

    if (!hasAutomotiveCatalogSignal(enrichment)) {
      return next;
    }

    const identity = { ...next.identity };
    const attributes = { ...next.attributes };
    let requestSubject = { ...next.requestSubject };

    const excludedModels = (next.constraints?.byField?.model?.excludedValues ?? []).map(
      (v) => fold(v),
    );
    const modelExcluded =
      enrichment.model &&
      excludedModels.some(
        (e) =>
          fold(enrichment.model!.name) === e ||
          fold(enrichment.model!.name).includes(e) ||
          e.includes(fold(enrichment.model!.name)),
      );

    if (
      enrichment.brand &&
      /**
       * ALAN UYUMU (γ, 2026-09-20 — H-kapısı ölçümü): otomotiv kataloğunun
       * markası yalnız otomotiv bağlamında dolar. Ölçülen kusur: "Smart TV"
       * → SMART, "Mini fırın" → MINI — kategori kesin teknoloji/beyaz eşya
       * iken kamyon/otomobil markası yazılıyordu. automotiveContext zaten
       * yukarıda hesaplanıyordu; marka dolumu onu okumuyordu.
       */
      automotiveContext &&
      FILLABLE.includes(enrichment.brand.confidence) &&
      mayOverwrite(identity.brand, enrichment.brand.name, "brand", next.rawInput) &&
      /**
       * KANIT KAPISI (RC_BRAND): katalog eşleşmesi alan-körüdür — "16 GB RAM"
       * cümlesindeki RAM jetonu otomotiv kataloğundaki RAM markasıyla "exact"
       * eşleşip dizüstü talebine kamyon markası yazıyordu (ölçüldü). Jeton bu
       * cümlede marka OLAMAZ sınıfındaysa (sayı komşuluğu, istenen şeyin
       * kendisi, sıfat, kanonik rol) zenginleştirme markayı dolduramaz.
       */
      classifyBrandEvidence(next.rawInput, enrichment.brand.name).status !== "NONE"
    ) {
      identity.brand = identity.brand?.provenance === "EXPLICIT" && fold(String(identity.brand.value)) === fold(enrichment.brand.name)
        ? identity.brand : uv(enrichment.brand.name, {
        provenance: "INFERRED",
        source: "FUTURE_KNOWLEDGE",
        confidence: catalogNumericConfidence(enrichment.brand.confidence),
        evidence: [`catalog:${enrichment.brand.id}`, enrichment.brand.matchMode],
      });
      // Zenginleştirme kendi katalog doğrulamasını taşır — kanıt etiketi kalıcı.
      attributes.brandEvidence = uv("VERIFIED_CATALOG", {
        provenance: "INFERRED",
        source: "FUTURE_KNOWLEDGE",
        confidence: 1,
        evidence: [`catalog:${enrichment.brand.id}`],
      });
    }

    if (
      enrichment.model &&
      !modelExcluded &&
      FILLABLE.includes(enrichment.model.confidence) &&
      mayOverwrite(identity.model, enrichment.model.name, "model", next.rawInput)
    ) {
      /* Aynı ad, katalog yazımıyla: "i30" ayrıştırıcıdan "I30" çıkıyordu. */
      identity.model = identity.model?.provenance === "EXPLICIT" && fold(String(identity.model.value)) === fold(enrichment.model.name)
        ? { ...identity.model, value: enrichment.model.name } : uv(enrichment.model.name, {
        provenance: "INFERRED",
        source: "FUTURE_KNOWLEDGE",
        confidence: catalogNumericConfidence(enrichment.model.confidence),
        evidence: [`catalog:${enrichment.model.id}`, enrichment.model.matchMode],
      });
    }

    if (enrichment.modelYear && !attributes.modelYear) {
      attributes.modelYear = uv(enrichment.modelYear, {
        provenance: "EXPLICIT",
        source: "USER_EXPLICIT",
        confidence: 0.9,
        evidence: [String(enrichment.modelYear)],
      });
    }

    if (
      enrichment.generation?.status === "resolved" &&
      enrichment.generation.name &&
      FILLABLE.includes(enrichment.generation.confidence) &&
      mayOverwrite(attributes.generation, enrichment.generation.name)
    ) {
      attributes.generation = uv(enrichment.generation.name, {
        provenance: "INFERRED",
        source: "FUTURE_KNOWLEDGE",
        confidence: catalogNumericConfidence(enrichment.generation.confidence),
        evidence: enrichment.generation.id
          ? [`catalog:${enrichment.generation.id}`]
          : ["catalog:generation"],
      });
    }

    if (
      enrichment.engine?.status === "resolved" &&
      enrichment.engine.marketingName &&
      FILLABLE.includes(enrichment.engine.confidence) &&
      mayOverwrite(attributes.engine, enrichment.engine.marketingName)
    ) {
      attributes.engine = uv(enrichment.engine.marketingName, {
        provenance: "INFERRED",
        source: "FUTURE_KNOWLEDGE",
        confidence: catalogNumericConfidence(enrichment.engine.confidence),
        evidence: enrichment.engine.id
          ? [`catalog:${enrichment.engine.id}`]
          : ["catalog:engine"],
      });
    }

    // Transmission soft-fill: never overwrite EXPLICIT user tokens (mayOverwrite).
    // Unresolved/family-hint transmissions do not write attributes.
    if (
      enrichment.transmission?.status === "resolved" &&
      enrichment.transmission.marketingName &&
      FILLABLE.includes(enrichment.transmission.confidence) &&
      mayOverwrite(
        attributes.transmission,
        enrichment.transmission.marketingName,
      )
    ) {
      attributes.transmission = uv(enrichment.transmission.marketingName, {
        provenance: "INFERRED",
        source: "FUTURE_KNOWLEDGE",
        confidence: catalogNumericConfidence(enrichment.transmission.confidence),
        evidence: enrichment.transmission.id
          ? [`catalog:${enrichment.transmission.id}`]
          : ["catalog:transmission"],
      });
    }

    if (
      enrichment.part &&
      (FILLABLE.includes(enrichment.part.confidence) ||
        enrichment.part.confidence === "medium")
    ) {
      const partLabel = enrichment.part.name;
      attributes.part = uv(partLabel, {
        provenance: "INFERRED",
        source: "FUTURE_KNOWLEDGE",
        confidence: catalogNumericConfidence(enrichment.part.confidence),
        evidence: [`catalog:${enrichment.part.id}`],
      });
      if (enrichment.part.systemNameTr) {
        attributes.partSystem = uv(enrichment.part.systemNameTr, {
          provenance: "INFERRED",
          source: "FUTURE_KNOWLEDGE",
          confidence: catalogNumericConfidence(enrichment.part.confidence),
          evidence: [enrichment.part.systemId],
        });
      }
      requestSubject = {
        ...requestSubject,
        name: uv(partLabel.toLocaleLowerCase("tr-TR"), {
          provenance: "INFERRED",
          source: "FUTURE_KNOWLEDGE",
          confidence: catalogNumericConfidence(enrichment.part.confidence),
          evidence: [`catalog:${enrichment.part.id}`],
        }),
        displayPhrase: uv(
          // I23 (2026-08-31): naif join "ön" + "Ön far"ı "ön ön far" yapıyordu;
          // konum belirteci tek yetkiliden, çoğaltmadan birleşir.
          mergePositionIntoPartName(
            enrichment.position?.name,
            partLabel.toLocaleLowerCase("tr-TR"),
          ),
          {
            provenance: "INFERRED",
            source: "FUTURE_KNOWLEDGE",
            confidence: catalogNumericConfidence(enrichment.part.confidence),
            evidence: [`catalog:${enrichment.part.id}`],
          },
        ),
      };
    }

    if (enrichment.position && FILLABLE.includes(enrichment.position.confidence)) {
      attributes.partPosition = uv(enrichment.position.name, {
        provenance: "INFERRED",
        source: "FUTURE_KNOWLEDGE",
        confidence: catalogNumericConfidence(enrichment.position.confidence),
        evidence: [`catalog:${enrichment.position.id}`],
      });
      requestSubject = {
        ...requestSubject,
        position: uv(enrichment.position.name, {
          provenance: "INFERRED",
          source: "FUTURE_KNOWLEDGE",
          confidence: catalogNumericConfidence(enrichment.position.confidence),
          evidence: [`catalog:${enrichment.position.id}`],
        }),
      };
    }

    if (
      requestSubject.parentEntity &&
      (requestSubject.parentEntity.kind === "VEHICLE" ||
        requestSubject.kind.value === "PART")
    ) {
      const parent = { ...requestSubject.parentEntity };
      if (identity.brand) parent.brand = identity.brand;
      if (identity.model) parent.model = identity.model;
      requestSubject = { ...requestSubject, parentEntity: parent };
    } else if (
      (enrichment.brand || enrichment.model) &&
      (requestSubject.kind.value === "PART" ||
        requestSubject.kind.value === "VEHICLE")
    ) {
      requestSubject = {
        ...requestSubject,
        parentEntity: {
          kind: "VEHICLE",
          brand: identity.brand,
          model: identity.model,
        },
      };
    }

    return {
      ...next,
      identity,
      attributes,
      requestSubject,
    };
  } catch {
    return result;
  }
}
