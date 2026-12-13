/**
 * Bidirectional sync with generation token + loop prevention.
 * Text path always goes through understandRequest() (sole brain).
 */

import { singleDistrictOf } from "@/lib/geo/turkey-districts";
import { understandRequest } from "@/lib/request-understanding/understand-request";
import type { UnderstandRequestInput } from "@/lib/request-understanding/understand-request";

import {
  applyBrowseSelectionToState,
  type BrowseSelectionInput,
} from "./apply-browse";
import { isInferenceOnlyAnswer } from "./answer-authority";
import {
  preserveValidCommonBrowseAnswers,
  buildCanonicalRequestState } from "./build-state";
import { composeNaturalRequestText } from "./compose-text";
import { dropStaleRemoteLocation } from "./remote-location";
import {
  resolveTextSyncAuthority,
  shouldCarryBrowseNeedPin,
  stripIncompatibleDomainFields,
  type RequestSyncAuthority,
} from "./request-transition";
import type { CanonicalRequestState } from "./types";

export type SyncFromTextResult = {
  state: CanonicalRequestState;
  skipped: boolean;
  reason?: string;
  authority?: RequestSyncAuthority;
  /** True when a previous browse/category pin was dropped for a new request. */
  clearedStaleBrowse?: boolean;
};

export type SyncFromBrowseResult = {
  state: CanonicalRequestState;
  composedText: string;
};

function normalizeComparable(text: string): string {
  return text
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!?]+$/g, "")
    .toLocaleLowerCase("tr-TR");
}

/** tr-TR duyarsız karşılaştırma — etiket/slug farkı yükseltmeyi engellemesin. */
function foldSelection(value: string): string {
  return value.trim().toLocaleLowerCase("tr-TR").replace(/[\s_-]+/g, " ");
}

function withUserSelectedProvenance(
  state: CanonicalRequestState,
  fieldValues: Record<string, string | null | undefined> | undefined,
): CanonicalRequestState {
  if (!fieldValues) return state;
  let changed = false;
  const fields = { ...state.fields };
  for (const [key, selected] of Object.entries(fieldValues)) {
    const picked = (selected ?? "").trim();
    if (!picked) continue;
    const field = fields[key];
    if (!field || field.kind !== "VALUE") continue;
    if (!isInferenceOnlyAnswer(field)) continue;
    const current = String(field.value ?? "");
    const canonical = String(field.canonicalValue ?? "");
    if (
      foldSelection(current) !== foldSelection(picked) &&
      foldSelection(canonical) !== foldSelection(picked)
    ) {
      continue;
    }
    fields[key] = {
      ...field,
      provenance: "EXPLICIT_BROWSE",
      evidence: [...(field.evidence ?? []), "user-selected:structured"],
    };
    changed = true;
  }
  return changed ? { ...state, fields } : state;
}

/**
 * TEXT → Single Brain → CanonicalRequestState.
 * Skips re-parse when input equals last composed output (loop prevention),
 * but NEVER when browse-pinned needType disagrees with requestSubject
 * (browse compose can update text without refreshing understanding).
 */
export function syncFromText(
  previous: CanonicalRequestState | null | undefined,
  rawText: string,
  opts?: {
    structured?: UnderstandRequestInput["structured"];
    force?: boolean;
    /** Satıcı gibi görünen cümlede kişinin "arıyorum" cevabı (bkz. understandRequest). */
    supplyRole?: UnderstandRequestInput["supplyRole"];
  },
): SyncFromTextResult {
  const text = rawText ?? "";
  const previousBrowseNeed =
    previous?.fields.needType?.provenance === "EXPLICIT_BROWSE" &&
    previous.fields.needType.kind === "VALUE" &&
    previous.fields.needType.value
      ? String(previous.fields.needType.value).toLowerCase()
      : null;
  const subjectKind =
    previous?.understanding.requestSubject.kind.value ?? null;
  const subjectMatchesBrowseNeed = (() => {
    if (!previousBrowseNeed) return true;
    if (previousBrowseNeed === "part" || previousBrowseNeed === "tire") {
      return subjectKind === "PART" || subjectKind === "ACCESSORY";
    }
    if (previousBrowseNeed === "vehicle") return subjectKind === "VEHICLE";
    if (previousBrowseNeed === "service") return subjectKind === "SERVICE";
    if (previousBrowseNeed === "machine") {
      return (
        subjectKind === "INDUSTRIAL_EQUIPMENT" || subjectKind === "PRODUCT"
      );
    }
    return true;
  })();

  /**
   * ECHO ATLAMASI ANLAMAYI BAYAT BIRAKAMAZ (98+ Faz I, 2026-09-01).
   * Browse seçimleri metni yeniden besteler ama anlamayı güncellemez;
   * atlama TOHUM metnin ("yedek parça arıyorum") anlamasını taşıyordu —
   * "Alfa Romeo 156 için yedek parça" durumunda parentEntity null kalıyor,
   * uyumluluk ilişkisi eşleştirmeye hiç inmiyordu (ölçüldü). Atlama (döngü
   * koruması) KORUNUR; ama önceki anlamanın rawInput'u bu metinden
   * farklıysa YALNIZ anlama tazelenir — alanlara dokunulmaz, bir sonraki
   * besteleme aynı metni üretir, döngü doğmaz.
   */
  if (
    !opts?.force &&
    previous?.lastComposedText &&
    normalizeComparable(text) ===
      normalizeComparable(previous.lastComposedText) &&
    subjectMatchesBrowseNeed
  ) {
    const previousUnderstandingCurrent =
      normalizeComparable(String(previous.understanding?.rawInput ?? "")) ===
      normalizeComparable(text);
    const refreshedUnderstanding = previousUnderstandingCurrent
      ? previous.understanding
      : understandRequest({
          rawInput: text,
          supplyRole: opts?.supplyRole ?? null,
          structured:
            opts?.structured ??
            (previousBrowseNeed
              ? {
                  categoryId: previous.categoryId ?? undefined,
                  fieldValues: { needType: previousBrowseNeed },
                }
              : undefined),
        });
    return {
      state: {
        ...previous,
        understanding: refreshedUnderstanding,
        naturalTextDirty: false,
      },
      skipped: true,
      reason: "composed-text-echo",
      authority: "EXPLICIT_CURRENT_BROWSE",
    };
  }

  // Parse text-native first. Never inject previous.categoryId as a structured
  // override — that lock is what kept Makine pinned over a new request.
  const native = understandRequest({
    rawInput: text,
    structured: opts?.structured,
    supplyRole: opts?.supplyRole ?? null,
  });

  const authority = resolveTextSyncAuthority({
    previous,
    native,
    rawText: text,
    callerStructuredCategoryId: opts?.structured?.categoryId,
  });
  const clearedStaleBrowse = authority === "STALE_BROWSE_CLEARED";
  const carryBrowsePin = shouldCarryBrowseNeedPin(previous, authority);

  let understanding = native;
  if (
    carryBrowsePin &&
    previousBrowseNeed &&
    !opts?.structured?.fieldValues?.needType
  ) {
    // Same-domain enrichment: keep PART/VEHICLE/machine browse role so
    // brand+model sentences cannot collapse the current request.
    const structured: UnderstandRequestInput["structured"] = {
      ...opts?.structured,
      categoryId:
        opts?.structured?.categoryId ?? previous?.categoryId ?? undefined,
      fieldValues: {
        ...opts?.structured?.fieldValues,
        needType: previousBrowseNeed,
      },
    };
    understanding = understandRequest({
      rawInput: text,
      structured,
      supplyRole: opts?.supplyRole ?? null,
    });
  }

  let state = buildCanonicalRequestState({
    understanding,
    lastUserAction: "text",
    previous: clearedStaleBrowse ? null : previous ?? null,
    progressiveReset: !clearedStaleBrowse,
  });

  // Current browse pin stays authoritative only for the same request.
  if (carryBrowsePin && previous && !clearedStaleBrowse) {
    const categoryId = previous.categoryId ?? state.categoryId;
    state = {
      ...state,
      subcategorySlug: previous.subcategorySlug ?? state.subcategorySlug,
      categoryId,
      taxonomyNodeId: previous.taxonomyNodeId ?? state.taxonomyNodeId,
      fields: stripIncompatibleDomainFields(
        {
          ...state.fields,
          ...(previous.fields.needType?.provenance === "EXPLICIT_BROWSE"
            ? { needType: previous.fields.needType }
            : {}),
        },
        categoryId,
        { preserveExplicitText: true, previousFields: previous.fields },
      ),
    };
  }

  /**
   * KULLANICININ KENDİ SEÇİMİ ÇIKARIM DEĞİLDİR (KB-17).
   *
   * `structured.fieldValues` çağıranın taşıdığı KULLANICI seçimidir (yapısal
   * form / rol seçimi). Anlama katmanı bu değeri bir attribute olarak geri
   * verirken `INFERRED` etiketliyor; etiket, değerin nereden geldiğini
   * kaybediyor. Cevap otoritesi artık soruyu kapatıp kapatmayacağına bu
   * etikete bakarak karar verdiği için, kullanıcının seçtiği rol ona yeniden
   * sorulur hâle geliyordu.
   *
   * Yükseltme YALNIZ değer birebir çakıştığında yapılır: anlama katmanı
   * seçimi başka bir değere dönüştürdüyse ortada kullanıcının onayladığı bir
   * değer yoktur ve uydurulmaz.
   */
  state = withUserSelectedProvenance(state, opts?.structured?.fieldValues);

  /**
   * ESKİYEN TARAMA SABİTİ HER CEVABI SİLMEZ (T7, 2026-08-29).
   *
   * `STALE_BROWSE_CLEARED` yolunda `previous` bilerek okunmuyor: yeni ürün
   * eski taramanın evrenini geçersiz kılar. Ama bu, kullanıcının tıklayarak
   * verdiği ve YENİ kategoride hâlâ sorulan cevapları (konum, bütçe, adet,
   * zaman) da siliyordu. Geçerlilik kararı yeni kategorinin soru profilinden
   * türetilir; burada ayrı bir 'ortak alan' listesi tutulmaz.
   */
  if (clearedStaleBrowse && previous?.fields) {
    state = {
      ...state,
      fields: preserveValidCommonBrowseAnswers(
        previous.fields,
        state.fields,
        state.categoryId,
        state.understanding,
        previous.categoryId,
      ),
    };
  }

  /* Önceki talepten taşınan "Uzaktan" cevabı, yeni talep uzaktan verilemiyorsa
     düşer; gerçek il adına dokunulmaz. Kategori değişse de değişmese de
     çalışır, çünkü taşıma iki ayrı yoldan olur (remote-location.ts). */
  if (previous?.fields) {
    const fields = dropStaleRemoteLocation(state.fields, {
      categoryId: state.categoryId,
      understanding: state.understanding,
    });
    if (fields !== state.fields) state = { ...state, fields };
  }

  state = withoutStaleNeighborhoods(previous, state);
  const composed = composeNaturalRequestText(state);
  return {
    state: {
      ...state,
      lastComposedText: composed,
      naturalTextDirty: false,
      syncGeneration: (previous?.syncGeneration ?? 0) + 1,
    },
    skipped: false,
    authority,
    clearedStaleBrowse,
  };
}

/**
 * MAHALLE İLÇESİNE BAĞLIDIR (2026-12-04). Mahalle cevabı ilçenin kendi
 * listesinden seçilir; ilçe değişirse o mahalleler yeni ilçeye ait değildir.
 * Cevap kalırsa kartta yanlış ilçenin mahallesi görünür ve yayın kapısı
 * "mahalle ilçeyle uyumlu değil" diye talebi durdurur. Konum tek bir ilçeyi
 * göstermeyi bıraktığında ya da başka bir ilçeyi gösterdiğinde mahalle cevabı
 * düşer ve soru yeni ilçe için yeniden sorulabilir. "Fark etmez" cevabı da
 * ilçeye verilmiştir ve aynı kurala uyar.
 */
export function withoutStaleNeighborhoods(
  previous: CanonicalRequestState | null | undefined,
  next: CanonicalRequestState,
): CanonicalRequestState {
  if (!next.fields.neighborhoods) return next;
  const districtOf = (state: CanonicalRequestState | null | undefined) => {
    const city = state?.fields.city;
    const district = singleDistrictOf(city?.kind === "VALUE" ? String(city.value ?? "") : "");
    return district ? `${district.il}|${district.ilce}` : "";
  };
  const now = districtOf(next);
  if (now && (!previous?.fields.neighborhoods || districtOf(previous) === now)) return next;
  const fields = { ...next.fields };
  delete fields.neighborhoods;
  return { ...next, fields };
}

/**
 * BROWSE → CanonicalRequestState → Natural Text.
 */
export function syncFromBrowse(
  previous: CanonicalRequestState,
  selection: BrowseSelectionInput,
): SyncFromBrowseResult {
  const state = withoutStaleNeighborhoods(previous, applyBrowseSelectionToState(previous, selection));
  const composedText =
    state.lastComposedText ?? composeNaturalRequestText(state);
  return {
    state: {
      ...state,
      lastComposedText: composedText,
      naturalTextDirty: false,
    },
    composedText,
  };
}

/**
 * Bootstrap browse-only state without free text (empty understanding shell).
 */
export function createBrowseOnlyState(
  selections: BrowseSelectionInput[],
  seedText = "",
): CanonicalRequestState {
  const understanding = understandRequest({
    rawInput: seedText || " ",
  });
  let state = buildCanonicalRequestState({
    understanding,
    lastUserAction: "browse",
    progressiveReset: true,
  });

  for (const sel of selections) {
    state = applyBrowseSelectionToState(state, sel);
  }

  // Ensure product type for TV browse-only demos when selected via taxonomy id
  const composed = composeNaturalRequestText(state);
  return {
    ...state,
    lastComposedText: composed,
    naturalTextDirty: false,
  };
}

/**
 * Text-only: understand + build (no browse).
 */
export function createTextOnlyState(rawText: string): CanonicalRequestState {
  const { state } = syncFromText(null, rawText);
  const composed = composeNaturalRequestText(state);
  return {
    ...state,
    lastComposedText: composed,
    naturalTextDirty: false,
  };
}
