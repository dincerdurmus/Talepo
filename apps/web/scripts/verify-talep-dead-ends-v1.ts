/**
 * /talep çıkmaz yolları (canlı sitede ölçüldü, 2026-11-30).
 *
 * Kurucu: "Aramaya emlak yazdığın zaman isteğe bağlı olan bilgileri girmek
 * zorunda kalıyor talep girenler. Ki hepsini girseler bile talep yayınla
 * butonu çıkmıyor." Ölçüm dört ayrı çıkmaz gösterdi; her biri burada kalıcı
 * bir kontrol satırıdır:
 *
 *   A. Harf/boşluk farkı anlamayı bayat saydırıyordu (Emlak › Konut).
 *   B. Kutucuk cümlesi bağlam sabitlemede değişiyor, anlama eski cümlede
 *      kalıyordu: 73 kutucuğun 68'i soru açmıyordu. Burada bütün kutucuklar
 *      hook'un çağırdığı aynı fonksiyonla gezilir.
 *   C. Maira'nın isteğe bağlı sorusu zorunlu soruları gizliyor, yayın kapısı
 *      da Maira bitene kadar kapalı kalıyordu.
 *   D. "İsteğe bağlı" sorularda "Şimdilik geç" yoktu.
 *   F. Emlakta yalın il ("Ankara'da satılık 3+1 daire") şehir sorusunu
 *      kapatıyor, yayın kapısı ise il ve ilçe istiyordu: ilçe hiç
 *      sorulmuyor, isteğe bağlı sorular bitince de yayın açılmıyordu.
 *      Ayrıca 629 cümlelik korpusta kişi her kilitleyen soruyu cevaplar,
 *      gerisini geçer; sonunda yayın adımı açılmalıdır.
 *
 * G. Kartta görülen yanlış adlar (aynı canlı tur): temizlik hizmetinde
 *    "Talep türü: Bakım / servis", cevaplanınca "Konum" satırının "Şehir"
 *    olması, kategori onayının ekranda olmayan sorulara yönlendirmesi,
 *    ilçesi sorulan "Ankara" satırının dolu sayılıp sayacın 5/5 demesi.
 *
 * Sayfa satırları (E) kaynak metin kontrolüdür: davranışı değil, bağlantının
 * yerinde durduğunu doğrular. Davranış A-D'de saf fonksiyonlarla ölçülür.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import { composeTextFromBrowseStack } from "../src/lib/request-composer";
import { browseGroupSeedText, seedBrowseGroupState } from "../src/lib/request-composer/browse-seed";
import {
  browseNodeToSelection,
  createBrowseWalkState,
  listBrowseCascadeColumns,
  selectBrowseWalkAtColumn,
  type BrowseWalkState,
} from "../src/lib/request-composer/ui-helpers";
import type { BrowseNode } from "../src/lib/knowledge/types";
import { scheduleComposerQuestions, scheduledToFocusedQuestion } from "../src/lib/request-composer/v2/focused-questions";
import { scheduleNextQuestions } from "../src/lib/request-composer/v2/question-scheduler";
import { computeComposerPublishReadiness } from "../src/lib/request-composer/v2/publish-readiness";
import { SUBJECT_BLOCKING_LABEL } from "../src/lib/request-composer/v2/request-subject";
import { syncFromText } from "../src/lib/request-composer/sync";
import { FRESH_HOLDOUT_2026_11_27 } from "./fixtures/fresh-holdout-2026-11-27";
import { categoryScenarios } from "./fixtures/category-real-scenarios-v1";
import { understandingMatchesComposerText } from "../src/lib/request-composer/v2/text-match";
import { resolveFieldOptionLabel } from "../src/lib/field-display";
import { buildRequestCardModel } from "../src/lib/request-composer/v2/request-card-model";
import { CATEGORY_CONFIRMATION_COPY } from "../src/lib/request-composer/v2/category-confirmation";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: unknown, detail = "") {
  if (ok) passed++;
  else failures.push(detail ? `${name}: ${detail}` : name);
}

/* A. Harf ve boşluk farkı bayatlık değildir; farklı sözcük bayattır. */
const match = (composerText: string, understandingRawInput: string) =>
  understandingMatchesComposerText({ composerText, understandingRawInput, isSyncing: false });
check("A1 case difference is the same sentence", match("konut arıyorum.", "Konut arıyorum."));
check("A2 Turkish dotted I folds", match("İstanbul'da daire arıyorum", "istanbul'da daire arıyorum"));
check("A3 inner whitespace is the same sentence", match("2+1  daire arıyorum", "2+1 daire arıyorum"));
check("A4 a different word is stale", !match("konut arıyorum.", "arsa arıyorum."));
check("A5 empty understanding is stale", !match("konut arıyorum.", ""));
check("A6 syncing is stale", !understandingMatchesComposerText({ composerText: "a", understandingRawInput: "a", isSyncing: true }));

/* B. Her kategori kutucuğu (iki seviye) ilk soruyu ya da yayın adımını açar. */
function fieldStatesOf(state: ReturnType<typeof seedBrowseGroupState>) {
  return Object.fromEntries(
    Object.entries(state.fields).map(([key, f]) => [key, {
      kind: f?.kind,
      value: f?.kind === "VALUE" ? String(f.value ?? "") : null,
      provenance: f?.provenance ?? null,
    }]),
  );
}
let tiles = 0;
const stuck: string[] = [];
const silent: string[] = [];
function visitTile(walk: BrowseWalkState, column: number, node: BrowseNode, trail: string) {
  const nextWalk = selectBrowseWalkAtColumn(walk, column, node);
  if (browseNodeToSelection(node)) return nextWalk;
  if (node.kind !== "category" && node.kind !== "subcategory" && node.kind !== "group") return nextWalk;
  /* Hook ile aynı: walk bağlamı. */
  const walkCategoryId = nextWalk.categoryId || (node.kind === "category" ? node.categoryId || node.id : null);
  const walkSubSlug = nextWalk.subcategorySlug ??
    (node.kind === "subcategory" && node.meta?.subcategorySlug ? String(node.meta.subcategorySlug) : null);
  if (node.kind === "category" && !walkSubSlug) return nextWalk; // kök tek başına cümle yazmaz
  const stackText = composeTextFromBrowseStack(
    nextWalk.stack.map((n) => ({ kind: n.kind, label: n.label })),
    { categoryId: nextWalk.categoryId, subcategorySlug: nextWalk.subcategorySlug },
  );
  const seed = browseGroupSeedText(node, stackText);
  const state = seedBrowseGroupState({ seed, node, walkCategoryId, walkSubSlug });
  const text = state.lastComposedText ?? seed;
  tiles++;
  if (!match(text, state.understanding.rawInput)) {
    stuck.push(`${trail}: ekranda ${JSON.stringify(text)}, okunan ${JSON.stringify(state.understanding.rawInput)}`);
    return nextWalk;
  }
  const needType = state.fields.needType?.kind === "VALUE" ? String(state.fields.needType.value) : null;
  const schedule = scheduleComposerQuestions({
    categoryId: state.categoryId ?? "",
    needType,
    rawText: text,
    candidates: [],
    values: {},
    fieldStates: fieldStatesOf(state),
  } as Parameters<typeof scheduleComposerQuestions>[0]);
  if (!schedule.visible.length && !schedule.canEnterReview) silent.push(`${trail} (kategori ${state.categoryId})`);
  return nextWalk;
}
const walk0 = createBrowseWalkState();
for (const root of listBrowseCascadeColumns(walk0)[0] ?? []) {
  const w1 = selectBrowseWalkAtColumn(walk0, 0, root);
  for (const child of listBrowseCascadeColumns(w1)[1] ?? []) {
    const w2 = visitTile(w1, 1, child, `${root.label} > ${child.label}`);
    for (const grand of listBrowseCascadeColumns(w2)[2] ?? []) {
      visitTile(w2, 2, grand, `${root.label} > ${child.label} > ${grand.label}`);
    }
  }
}
/* Ölçüm 2026-11-30: ilk iki seviyede 73 kutucuk vardı. Taban, gezintinin
   toptan kırılıp sıfır kutucukla yeşile dönmesini yakalar. */
check("B1 tile walk reaches at least 73 tiles", tiles >= 73, `${tiles} kutucuk`);
check("B2 every tile's understanding matches the shown sentence", stuck.length === 0, `${stuck.length}/${tiles}\n    ${stuck.slice(0, 8).join("\n    ")}`);
check("B3 every tile opens a question or the publish step", silent.length === 0, `${silent.length}/${tiles}\n    ${silent.slice(0, 8).join("\n    ")}`);

/* C. Maira'nın sorusu sürerken zorunlu sorular görünür ve yayını kilitlemez. */
const assistantBase = {
  optionalProductQuestionsManagedExternally: true,
  assistantQuestionsPending: true,
  categoryId: "",
  candidates: [],
} as const;
const pendingEmpty = scheduleComposerQuestions({ ...assistantBase, values: {} });
const pendingKeys = pendingEmpty.visible.map((q) => q.fieldKey);
check("C1 budget is asked while Maira is pending", pendingKeys.includes("budget"), pendingKeys.join(","));
check("C2 city is asked while Maira is pending", pendingKeys.includes("city"), pendingKeys.join(","));
check("C3 only publish blockers are shown while Maira is pending",
  pendingEmpty.visible.every((q) => pendingEmpty.blockingFieldKeys.includes(q.fieldKey)), pendingKeys.join(","));
check("C4 empty blockers keep publish closed", !pendingEmpty.canEnterReview);
const pendingFilled = scheduleComposerQuestions({ ...assistantBase, values: { budget: "20000 TL", city: "Ankara" } });
check("C5 filled blockers open publish while Maira is pending", pendingFilled.canEnterReview,
  `blocking=${pendingFilled.blockingFieldKeys.join(",")}`);
/* Zorunlular dolunca sıra Maira'nındır: uygulama kendi isteğe bağlı
   sorularını onunla aynı anda açmaz, yayın da açık kalır. */
const pendingRealEstate = scheduleComposerQuestions({ ...assistantBase, categoryId: "real-estate",
  values: { budget: "5000000 TL", city: "Ankara", district: "Çankaya" }, realEstateLocationComplete: true });
check("C7 after blockers, optional questions yield to Maira", pendingRealEstate.visible.length === 0 && pendingRealEstate.canEnterReview,
  pendingRealEstate.visible.map((q) => q.fieldKey).join(","));
const staleUnderstanding = scheduleComposerQuestions({ productQuestionsPending: true, categoryId: "", candidates: [], values: { budget: "1", city: "Ankara" } });
check("C6 a stale understanding still waits", !staleUnderstanding.canEnterReview && staleUnderstanding.visible.length === 0);

/* D. Yayını kilitlemeyen her soruda "Şimdilik geç" vardır; kilitleyende yoktur. */
let nonBlocking = 0;
let blocking = 0;
const filled = { budget: "20000 TL", city: "Ankara", district: "Çankaya", quantity: "1 adet" };
const seenNonBlocking = new Set<string>();
for (const categoryId of ["furniture", "real-estate", "automotive", "appliances", "technology", "services"])
for (const values of [{}, filled]) {
  let skipped: string[] = [];
  for (let guard = 0; guard < 40; guard++) {
    const s = scheduleNextQuestions({ categoryId, hybridCandidates: [], values, optionalSkippedKeys: skipped,
      realEstateLocationComplete: values === filled });
    for (const q of s.visible) {
      /* Ekrana çizilen kontrol ölçülür: zamanlayıcının kaçışı kontrolde de
         görünmeli (canlıda "Kiralık mı, satılık mı?" yalnız iki düğmeydi). */
      const rendered = scheduledToFocusedQuestion(q).control;
      const hasSkip = (q.escapeChoices ?? []).some((e) => e.value === "skip_optional") &&
        Boolean(rendered?.softOptions.some((o) => o.value === "skip"));
      if (q.importance === "publish_required") {
        blocking++;
        check(`D ${categoryId}.${q.fieldKey} publish blocker has no skip`, !hasSkip);
      } else {
        nonBlocking++;
        seenNonBlocking.add(`${categoryId}.${q.fieldKey}`);
        check(`D ${categoryId}.${q.fieldKey} (${q.importance}) offers skip`, hasSkip);
      }
    }
    const next = s.visible.find((q) => q.importance !== "publish_required" && !skipped.includes(q.fieldKey));
    if (!next) break;
    skipped = [...skipped, next.fieldKey];
  }
}
check("D0 the walk met both kinds of question", nonBlocking > 0 && blocking > 0, `${nonBlocking}/${blocking}`);
/* Kurucunun gördüğü emlak soruları: işlem ve emlak tipi atlanabilir olmalı. */
const realEstateSkippable = [...seenNonBlocking].filter((k) => k.startsWith("real-estate."));
check("D1 real-estate detail questions were reached", realEstateSkippable.length >= 2, realEstateSkippable.join(","));

/* F. Yayın kapısının istediği her şey sorulur. */
{
  const st = syncFromText(null, "Ankara'da satılık 3+1 daire arıyorum").state;
  const fs = fieldStatesOf(st as never);
  const values = { budget: "5000000 TL", city: "Ankara" };
  const s = scheduleComposerQuestions({ categoryId: "real-estate", candidates: [], values,
    fieldStates: { ...fs, budget: { kind: "VALUE", value: "5000000 TL", provenance: "EXPLICIT_BROWSE" } },
    realEstateLocationComplete: false } as Parameters<typeof scheduleComposerQuestions>[0]);
  const r = computeComposerPublishReadiness({ hasUsableText: true, schedule: s, realEstateLocationComplete: false,
    categoryId: "real-estate", budgetValue: "5000000 TL", cityValue: "Ankara" });
  check("F1 bare il in real estate keeps the location question open as a blocker",
    s.blockingFieldKeys.includes("city") && s.visible.some((q) => q.fieldKey === "city"),
    `blocking=${s.blockingFieldKeys.join(",")} visible=${s.visible.map((q) => q.fieldKey).join(",")}`);
  check("F2 schedule and publish gate agree on the bare il", s.canEnterReview === r.canReview,
    `schedule=${s.canEnterReview} readiness=${r.canReview} (${r.blockingLabels.join(",")})`);
}
const corpus = [...FRESH_HOLDOUT_2026_11_27.map((row) => row[1]), ...categoryScenarios.map((row) => row.text)];
let corpusCategorized = 0;
const deadEnds: string[] = [];
/* Konusu olmayan cümle ("Mutfak gereçleri arıyorum") soru cevaplayarak değil,
   ne aradığını yazarak açılır; o adımı verify-request-subject-v1 denetler. */
const waitsForSubject: string[] = [];
for (const text of corpus) {
  const st = syncFromText(null, text).state;
  const categoryId = st.categoryId ?? "";
  if (!categoryId) continue;
  corpusCategorized++;
  const fieldStates: Record<string, { kind?: string; value: string | null; provenance: unknown }> = fieldStatesOf(st as never);
  const needType = st.fields.needType?.kind === "VALUE" ? String(st.fields.needType.value) : null;
  const values: Record<string, string> = { city: fieldStates.city?.value ?? "", budget: fieldStates.budget?.value ?? "" };
  const answered: string[] = [];
  const skipped: string[] = [];
  let locationPicked = false;
  const scheduleNow = () => scheduleComposerQuestions({ categoryId, needType, rawText: text, candidates: [], values,
    fieldStates, answeredKeys: answered, optionalSkippedKeys: skipped,
    realEstateLocationComplete: categoryId === "real-estate" ? locationPicked : undefined } as Parameters<typeof scheduleComposerQuestions>[0]);
  let s = scheduleNow();
  for (let step = 0; step < 40 && s.visible.length; step++) {
    const q = s.visible[0]!;
    if (!s.blockingFieldKeys.includes(q.fieldKey)) skipped.push(q.fieldKey);
    else {
      /* Kişi kilitleyen soruya gerçek bir cevap verir (konumda il ve ilçe seçer). */
      const v = q.fieldKey === "budget" ? "100000 TL" : q.fieldKey === "city" ? "Ankara / Çankaya"
        : q.fieldKey === "quantity" ? "1 adet" : (q.quickChoices?.[0]?.value ?? "belirtildi");
      if (q.fieldKey === "city") locationPicked = true;
      values[q.fieldKey] = v;
      fieldStates[q.fieldKey] = { kind: "VALUE", value: v, provenance: "EXPLICIT_BROWSE" };
      answered.push(q.fieldKey);
    }
    s = scheduleNow();
  }
  const r = computeComposerPublishReadiness({ hasUsableText: true, schedule: s,
    realEstateLocationComplete: categoryId === "real-estate" ? locationPicked : undefined, categoryId, needType, rawText: text,
    quantityValue: values.quantity ?? fieldStates.quantity?.value ?? "", budgetValue: values.budget, cityValue: values.city,
    requestScope: st.understanding?.requestScope?.value });
  if (!r.canReview && !r.outOfScopeNotice && r.blockingLabels.join("|") === SUBJECT_BLOCKING_LABEL) waitsForSubject.push(text);
  else if (!r.canReview && !r.outOfScopeNotice) deadEnds.push(`${categoryId}: ${text} (bekleyen: ${r.blockingLabels.join(", ")})`);
}
/* Ölçüm 2026-11-30: 629 cümlenin 462'si bir kategoriye düştü. Taban,
   korpusun ya da anlamanın toptan kırılıp boş geçmesini yakalar. */
check("F3 corpus walk categorizes at least 450 sentences", corpusCategorized >= 450, `${corpusCategorized}`);
check("F4 answering every blocker opens publish", deadEnds.length === 0,
  `${deadEnds.length}/${corpusCategorized}\n    ${deadEnds.slice(0, 8).join("\n    ")}`);
/* Ölçüm 2026-12-01: kategoriye düşen 462 cümlenin 1'i yalnız konu bekliyor. */
check("F5 only a sentence that names nothing waits for its subject (measured 1 of 462)", waitsForSubject.length <= 3,
  `${waitsForSubject.length}: ${waitsForSubject.join(" | ")}`);

/* G. Kartta görülen yanlış adlar. */
const serviceLabel = (categoryId: string) => resolveFieldOptionLabel({ value: "service", fieldKey: "needType", categoryId });
check("G1 a cleaning service is a service, not maintenance", serviceLabel("services") === "Hizmet", serviceLabel("services"));
check("G2 vehicle service stays maintenance", serviceLabel("automotive") === "Bakım / servis", serviceLabel("automotive"));
check("G3 technology keeps its own option label", serviceLabel("technology") === "Bakım / destek", serviceLabel("technology"));
check("G4 appliance service stays maintenance", serviceLabel("appliances") === "Bakım / servis", serviceLabel("appliances"));
{
  const pending = buildRequestCardModel({ facts: [], questions: [{ fieldKey: "city", summaryLabel: "Konum" }] });
  const filled = buildRequestCardModel({ facts: [{ key: "city", label: "Şehir", displayValue: "Türkiye geneli" }], questions: [] });
  const pendingLabel = pending.rows.find((r) => r.key === "city")?.label;
  const filledLabel = filled.rows.find((r) => r.key === "city")?.label;
  check("G5 the location row keeps its name once answered", pendingLabel === "Konum" && filledLabel === "Konum", `${pendingLabel} → ${filledLabel}`);
}
{
  /* Canlıda: "Şehir: Ankara" dolu, sayaç 5/5, aynı anda ilçe soruluyor. */
  const card = buildRequestCardModel({
    facts: [{ key: "city", label: "Şehir", displayValue: "Ankara" }, { key: "budget", label: "Bütçe", displayValue: "5.000.000 TL" }],
    questions: [{ fieldKey: "city", summaryLabel: "Konum" }],
    askingFieldKey: "city",
  });
  const cityRow = card.rows.find((r) => r.key === "city");
  check("G7 a value that still blocks publish is not counted as filled",
    cityRow?.state === "asking" && cityRow.value === "Ankara" && card.filledCount === 1 && card.totalCount === 2,
    `${cityRow?.state} ${card.filledCount}/${card.totalCount}`);
}
check("G6 category confirmation does not point at hidden questions",
  !/sorulara cevap/i.test(CATEGORY_CONFIRMATION_COPY.helper) && /karttaki satır/i.test(CATEGORY_CONFIRMATION_COPY.helper),
  CATEGORY_CONFIRMATION_COPY.helper);

/* E. Sayfa bağlantıları (kaynak metin). */
const page = readFileSync(path.join(__dirname, "../src/app/talep/page.tsx"), "utf8");
check("E1 page passes Maira's pending stage as assistantQuestionsPending",
  /assistantQuestionsPending:\s*productQuestionsPending/.test(page));
check("E2 Maira's question waits for required questions",
  /assistant\.current\?\.question && !assistant\.busy && !composerOutOfScope && !requiredQuestionWaiting/.test(page));
check("E3 skip is refused only for publish blockers",
  /if \(focusedQuestionSchedule\.blockingFieldKeys\.includes\(fieldKey\)\) \{\s*return;/.test(page) &&
  !/importance && importance !== "optional"/.test(page));
check("E4 card shows a category the person chose",
  /* 2026-12-06: etiket güvenliği yapay zekâ aynı kökü söylediğinde ya da çok emin olduğunda da sağlanır (`categoryLabelSafe`). */
  (page.match(/categoryChosenByUser \|\| \(categoryConfident && categoryLabelSafe\)/g) ?? []).length === 2 &&
  /const categoryLabelSafe = schemaCategory\.displayLabelSafe \|\| categoryAgreedByAi \|\| categoryDecidedByAi;/.test(page) &&
  /const categoryChosenByUser = Boolean\(activeCategoryId && categoryLockedByUser\);/.test(page));
/* Canlıda: Emlak › Konut kutucuğundan sonra "Hangi alanda arayalım?" yeniden soruluyordu. */
check("E7 a tile choice locks the category like a confirmation",
  /onPickRoot=\{\(root\) => \{\s*hybrid\.selectBrowseNodeAtColumn\(0, root\);\s*lockCategoryFromTile\(root\);/.test(page) &&
  /onPickChild=\{\(root, child\) => \{\s*hybrid\.selectBrowseNodeAtColumn\(1, child\);\s*lockCategoryFromTile\(root\);/.test(page) &&
  /function lockCategoryFromTile[\s\S]{0,300}setCategoryLockedByUser\(true\)/.test(page));
check("E6 an unchanged category list does not rebuild the page",
  /if \(body === lastBody\) return;/.test(readFileSync(path.join(__dirname, "../src/hooks/usePublicCategories.ts"), "utf8")));
check("E5 hook seeds tiles through the shared helper",
  /seedBrowseGroupState\(\{/.test(readFileSync(path.join(__dirname, "../src/hooks/useHybridRequestComposer.ts"), "utf8")));

/* H. KAYDEDİLEN CEVAP SORUYU KAPATIR (kurucu, 2026-12-01, canlı site).
   "Hangi il ilçede arıyorsun soruyor, cevap veriyorum ama kayda almıyor,
   kalıyor orada." Ölçüm: emlakta konum kontrolü "Türkiye geneli", birden çok
   il ve ilçesiz il kaydına izin veriyor, yayın kapısı ise il ve ilçe istiyordu;
   kart "Ankara" yazıyor, aynı soru yeniden soruluyordu. F4 bunu görmedi çünkü
   konuma hep "Ankara / Çankaya" cevabını veriyordu. Burada kontrolün
   verebileceği HER cevap denenir: kilitleyen bir soru, kontrolünün kabul
   ettiği hiçbir cevaptan sonra açık kalamaz. */
function emittableAnswers(q: Parameters<typeof scheduledToFocusedQuestion>[0]): string[] {
  const control = scheduledToFocusedQuestion(q).control;
  if (!control) return ["belirtildi"];
  const out: string[] = [];
  for (const option of [...control.options, ...control.softOptions]) {
    if (!option.opensCustom && !option.value.startsWith("__")) out.push(option.value);
  }
  if (control.controlType === "location_picker") {
    out.push(...(control.requireDistrict ? ["Ankara / Çankaya"] : ["nationwide", "Ankara", "Ankara, İzmir", "Ankara / Çankaya"]));
  }
  if (control.controlType === "money_range") out.push("100000 TL");
  if (control.controlType === "number_presets") out.push("3 adet");
  return out.length ? [...new Set(out)] : ["belirtildi"];
}
{
  let blockersAsked = 0;
  let answersTried = 0;
  const stillOpen = new Map<string, string>();
  for (const text of corpus) {
    const st = syncFromText(null, text).state;
    const categoryId = st.categoryId ?? "";
    if (!categoryId) continue;
    const base: Record<string, { kind?: string; value: string | null; provenance: unknown }> = fieldStatesOf(st as never);
    const needType = st.fields.needType?.kind === "VALUE" ? String(st.fields.needType.value) : null;
    const baseValues: Record<string, string> = { city: base.city?.value ?? "", budget: base.budget?.value ?? "" };
    const scheduleWith = (fieldStates: typeof base, values: Record<string, string>, answeredKeys: string[], locationComplete: boolean) =>
      scheduleComposerQuestions({ categoryId, needType, rawText: text, candidates: [], values, fieldStates, answeredKeys, optionalSkippedKeys: [],
        realEstateLocationComplete: categoryId === "real-estate" ? locationComplete : undefined } as Parameters<typeof scheduleComposerQuestions>[0]);
    const first = scheduleWith(base, baseValues, [], false);
    for (const q of first.visible) {
      if (!first.blockingFieldKeys.includes(q.fieldKey)) continue;
      blockersAsked++;
      for (const answer of emittableAnswers(q)) {
        answersTried++;
        const after = scheduleWith(
          { ...base, [q.fieldKey]: { kind: "VALUE", value: answer, provenance: "EXPLICIT_BROWSE" } },
          { ...baseValues, [q.fieldKey]: answer },
          [q.fieldKey],
          q.fieldKey === "city" && answer.includes("/"),
        );
        if (after.blockingFieldKeys.includes(q.fieldKey) && after.visible.some((x) => x.fieldKey === q.fieldKey)) {
          const key = `${categoryId} · ${q.fieldKey} · ${JSON.stringify(answer)}`;
          if (!stillOpen.has(key)) stillOpen.set(key, text);
        }
      }
    }
  }
  /* Ölçüm 2026-12-01: 1214 kilitleyen soru, 5310 cevap. Ölçüm 2026-12-02: 907 soru,
     2615 cevap; azalma kurucunun kararıdır (yayını yalnız ne arandığı, bütçe ve yer
     tutar; miktar ve kategori alanları artık kilitlemez). Tabanlar ölçümden sonra
     kondu; gezintinin boş geçip yeşil dönmesini yakalar, hedef değildir. */
  check("H1 the walk tries at least 820 blockers and 2350 answers", blockersAsked >= 820 && answersTried >= 2350, `${blockersAsked} soru, ${answersTried} cevap`);
  check("H2 no answer a control accepts leaves its blocking question open", stillOpen.size === 0,
    [...stillOpen].slice(0, 6).map(([key, text]) => `${key} (örn: ${text})`).join("\n    "));
}
{
  const cityQuestion = (categoryId: string, text: string) => {
    const st = syncFromText(null, text).state;
    const s = scheduleComposerQuestions({ categoryId, candidates: [], values: {}, rawText: text,
      fieldStates: { ...fieldStatesOf(st as never), budget: { kind: "VALUE", value: "100000 TL", provenance: "EXPLICIT_BROWSE" } },
      realEstateLocationComplete: categoryId === "real-estate" ? false : undefined } as Parameters<typeof scheduleComposerQuestions>[0]);
    const q = s.visible.find((x) => x.fieldKey === "city");
    return q ? scheduledToFocusedQuestion(q).control : null;
  };
  check("H3 in real estate the location control saves only il with ilçe", cityQuestion("real-estate", "satılık daire arıyorum")?.requireDistrict === true);
  check("H4 elsewhere a province or all of Türkiye is still a valid answer", cityQuestion("appliances", "buzdolabı arıyorum")?.requireDistrict !== true);
  const panel = readFileSync(path.join(__dirname, "..", "src", "components", "request", "v2", "FocusedQuestionsPanel.tsx"), "utf8");
  check("H5 the picker reads the canonical flag and will not save without a district",
    panel.includes("const requireDistrict = props.control.requireDistrict === true;") &&
    /const canSave = requireDistrict\s*\?\s*districtChosen\s*:/.test(panel) &&
    /\{requireDistrict \? null : \(\s*<label className=\{`\$\{checkboxRow\} font-semibold`\}>/.test(panel) &&
    panel.includes('data-testid="location-district-required"'));
}

if (failures.length) {
  console.error(`verify-talep-dead-ends-v1: ${passed} passed / ${failures.length} failed (${tiles} kutucuk)`);
  for (const f of failures) console.error(`  FAIL ${f}`);
  process.exit(1);
}
assert.ok(passed > 0);
console.log(`verify-talep-dead-ends-v1: ${passed} passed / 0 failed (${tiles} kutucuk, ${corpusCategorized} korpus cümlesi, ${nonBlocking} atlanabilir ve ${blocking} kilitleyen soru görüldü)`);
