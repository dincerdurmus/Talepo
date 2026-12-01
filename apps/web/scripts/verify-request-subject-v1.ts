/**
 * KONUSU OLMAYAN TALEP YAYINLANMAZ (kurucu, 2026-12-01).
 *
 * Kurucu canlı sitede "emlak" yazıp il, ilçe ve bütçe verince talebin yayına
 * hazır olduğunu gördü: "Emlakta ne emlak? Bu bir şeye hizmet eder mi?"
 * Ölçüm (aynı gün, kural yokken): 11 kök adı, 73 kutucuk ve "merhaba",
 * "teklif istiyorum", "bir şey arıyorum" denendi; 89 talebin 89'u yalnız
 * bütçe ve konumla yayına açılıyordu.
 *
 * Bu doğrulayıcı kuralı (`readRequestSubject`) ve kapıyı bütün kutucuk
 * yollarında, bütün uçlarda ve gerçek cümle korpusunda koşar. Kutucuk
 * seçimleri sayfanın çağırdığı aynı fonksiyonlarla kurulur.
 *
 * Tabanlar onaylanmış hedef değildir; 2026-12-01 ölçümünün etrafına konmuş
 * geriye gidiş cırcırıdır ve yalnız toptan kırılmayı yakalar.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { composeTextFromBrowseStack } from "../src/lib/request-composer";
import { browseGroupSeedText, seedBrowseGroupState, seedBrowseSelectionState } from "../src/lib/request-composer/browse-seed";
import type { CanonicalRequestState } from "../src/lib/request-composer/types";
import {
  browseNodeToSelection,
  createBrowseWalkState,
  listBrowseOptions,
  selectBrowseWalkAtColumn,
  type BrowseWalkState,
} from "../src/lib/request-composer/ui-helpers";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import { computeComposerPublishReadiness } from "../src/lib/request-composer/v2/publish-readiness";
import {
  NO_SUBJECT_EVIDENCE,
  readRequestSubject,
  SELF_NAMED_TILES,
  SUBJECT_BLOCKING_LABEL,
  SUBJECT_MISSING_NOTICE,
  subjectStepHint,
} from "../src/lib/request-composer/v2/request-subject";
import { requestPublishDisposition } from "../src/lib/request-understanding/publish-disposition";
import { parseCreateRequestInput } from "../src/server/request/request-schema";
import { advanceTileFollowUp, buildTileFollowUp } from "../src/lib/request-composer/v2/tile-follow-up";
import { matchTypedCategory, readSubmittedText } from "../src/lib/request-composer/v2/typed-category";
import { categoryScenarios } from "./fixtures/category-real-scenarios-v1";
import { FRESH_HOLDOUT_2026_11_27 } from "./fixtures/fresh-holdout-2026-11-27";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: unknown, detail = "") {
  if (ok) passed++;
  else failures.push(detail ? `${name}: ${detail}` : name);
}

const stackText = (walk: BrowseWalkState) =>
  composeTextFromBrowseStack(
    walk.stack.map((n) => ({ kind: n.kind, label: n.label })),
    { categoryId: walk.categoryId, subcategorySlug: walk.subcategorySlug },
  );
const isProduct = (kind: string) => kind === "product_type" || kind === "service_type";
const listingKnown = (state: CanonicalRequestState) => state.fields.listingType?.kind === "VALUE";

/**
 * Kişi bütün kilitleyen soruları cevaplar, gerisini atlar; sonra kapıya
 * sorulur. Konu dışındaki her şey tamamdır, yani kapı kapalıysa tek neden
 * konudur.
 */
function gateAfterAnswers(state: CanonicalRequestState, text: string, tileStopLabel: string | null) {
  const categoryId = state.categoryId ?? "";
  const fieldStates: Record<string, { kind?: string; value: string | null; provenance: unknown }> = Object.fromEntries(
    Object.entries(state.fields).map(([key, f]) => [key, {
      kind: f?.kind,
      value: f?.kind === "VALUE" ? String(f.value ?? "") : null,
      provenance: f?.provenance ?? null,
    }]),
  );
  const needType = state.fields.needType?.kind === "VALUE" ? String(state.fields.needType.value) : null;
  const values: Record<string, string> = { city: fieldStates.city?.value ?? "", budget: fieldStates.budget?.value ?? "" };
  const answered: string[] = [];
  const skipped: string[] = [];
  let located = false;
  const schedule = () => scheduleComposerQuestions({ categoryId, needType, rawText: text, candidates: [], values,
    fieldStates, answeredKeys: answered, optionalSkippedKeys: skipped,
    realEstateLocationComplete: categoryId === "real-estate" ? located : undefined } as Parameters<typeof scheduleComposerQuestions>[0]);
  let s = schedule();
  for (let step = 0; step < 40 && s.visible.length; step++) {
    const q = s.visible[0]!;
    if (!s.blockingFieldKeys.includes(q.fieldKey)) skipped.push(q.fieldKey);
    else {
      const v = q.fieldKey === "budget" ? "100000 TL" : q.fieldKey === "city" ? "Ankara / Çankaya"
        : q.fieldKey === "quantity" ? "1 adet" : (q.quickChoices?.[0]?.value ?? "belirtildi");
      if (q.fieldKey === "city") located = true;
      values[q.fieldKey] = v;
      fieldStates[q.fieldKey] = { kind: "VALUE", value: v, provenance: "EXPLICIT_BROWSE" };
      answered.push(q.fieldKey);
    }
    s = schedule();
  }
  return computeComposerPublishReadiness({ hasUsableText: true, schedule: s,
    realEstateLocationComplete: categoryId === "real-estate" ? located : undefined, categoryId, needType, rawText: text,
    quantityValue: values.quantity ?? "", budgetValue: values.budget, cityValue: values.city,
    requestScope: state.understanding?.requestScope?.value,
    tileStopLabel, listingTypeKnown: listingKnown(state) });
}

/* ---------- S1: hiçbir şey söylemeyen ve yalnız kategori adı olan cümleler ---------- */
const empty = createBrowseWalkState();
const roots = listBrowseOptions(empty);
{
  const open: string[] = [];
  for (const root of roots) {
    const read = readSubmittedText(root.label);
    const gate = gateAfterAnswers(read.state, read.text, null);
    if (gate.canReview || gate.blockingLabels[0] !== SUBJECT_BLOCKING_LABEL) open.push(root.label);
  }
  check("S1a a typed root name never opens publish, whatever else is answered", roots.length === 11 && open.length === 0, `${roots.length} kök, açık: ${open.join(", ")}`);

  const saysNothing = ["merhaba", "teklif istiyorum", "bir şey arıyorum", "fiyat nedir", "bir şey lazım", "acil lazım", "en uygun fiyat", "test", "12", ""];
  const wrong = saysNothing.filter((text) => readRequestSubject({ text }).reason !== "nothing-said");
  check("S1b sentences that name nothing have no subject", wrong.length === 0, wrong.join(" | "));
  const stillOpen = saysNothing.filter((text) => text && gateAfterAnswers(readSubmittedText(text).state, text, null).canReview);
  check("S1c and the gate stays closed for them", stillOpen.length === 0, stillOpen.join(" | "));

  const ownNames = ["emlak", "Emlak talebi", "mobilya lazım", "gayrimenkul arıyorum", "diğer arıyorum.", "yedek parça arıyorum", "bakım", "beslenme", "küçük ev aletleri arıyorum.", "konut arıyorum"];
  const wrongNames = ownNames.filter((text) => readRequestSubject({ text }).reason !== "category-name");
  check("S1d our own category names are not a subject, including the ambiguous ones", wrongNames.length === 0, wrongNames.join(" | "));
}

/* ---------- S2: katalogda olmayan ürün de konudur (güven sözleşmesi 1) ---------- */
{
  const outside = ["halı arıyorum", "araba arıyorum", "2 kişilik çekyat", "kompresör lazım", "tesisatçı arıyorum", "perde", "ofis arıyorum", "daire arıyorum", "satılık konut arıyorum", "zımbırtı 3000"];
  const blocked = outside.filter((text) => !readRequestSubject({ text }).named);
  check("S2a a named thing is a subject even when the taxonomy does not know it", blocked.length === 0, blocked.join(" | "));
  const closed = outside.filter((text) => !gateAfterAnswers(readSubmittedText(text).state, text, null).canReview);
  check("S2b and the gate opens once the blockers are answered", closed.length === 0, closed.join(" | "));

  const corpus = [...FRESH_HOLDOUT_2026_11_27.map((row) => row[1]), ...categoryScenarios.map((row) => row.text)];
  const without = corpus.filter((text) => !readRequestSubject({ text }).named);
  /* Ölçüm 2026-12-01: 629 cümlenin 4'ü konusuz ("merhaba", "fiyat nedir",
     "bir şey lazım", "Mutfak gereçleri arıyorum"). Tavan, kuralın gerçek
     cümleleri toptan kapatmaya başlamasını yakalar. */
  check("S2c the real sentence corpus keeps its subject (measured 4 of 629 without)", corpus.length >= 600 && without.length <= 6,
    `${without.length}/${corpus.length}: ${without.slice(0, 8).join(" | ")}`);
}

/* ---------- S3-S4: bütün kutucuk yolları ---------- */
let stops = 0;
let products = 0;
const stopOpen: string[] = [];
const selfNamedClosed: string[] = [];
const productClosed: string[] = [];
const selfNamedKeys = new Set(SELF_NAMED_TILES);
const tileLabels = new Set<string>();
let tiles = 0;

function writePick(state: CanonicalRequestState, pick: NonNullable<ReturnType<typeof advanceTileFollowUp>["pick"]>) {
  const walk = selectBrowseWalkAtColumn(pick.walk, pick.columnIndex, pick.node);
  const selection = browseNodeToSelection(pick.node);
  if (!selection) {
    const seed = browseGroupSeedText(pick.node, stackText(walk));
    const seeded = seedBrowseGroupState({ seed, node: pick.node, walkCategoryId: walk.categoryId || null, walkSubSlug: walk.subcategorySlug ?? null });
    return { state: seeded, text: seeded.lastComposedText ?? seed };
  }
  return seedBrowseSelectionState({ previous: state, selection, stackText: stackText(walk),
    leafLabel: isProduct(pick.node.kind) ? pick.node.label : undefined,
    walkCategoryId: walk.categoryId || null, walkSubSlug: walk.subcategorySlug ?? null });
}

/** Kancanın `tileStopLabel` kuralı: grup seçimi durağı kurar, ürün seçimi kaldırır, öteki seçimler dokunmaz. */
function stopAfter(stop: string | null, node: { kind: string; label: string }, hasSelection: boolean): string | null {
  if (isProduct(node.kind)) return null;
  return hasSelection ? stop : node.label;
}

function visit(walk: BrowseWalkState, state: CanonicalRequestState, text: string, stop: string | null, tile: string, trail: string, depth: number) {
  const step = buildTileFollowUp(walk);
  const subject = readRequestSubject({ text, tileStopLabel: stop, listingTypeKnown: listingKnown(state) });
  /* Kişi burada durdu: ya soru açık ve geçti, ya da kutucuğun sorusu yok. */
  stops++;
  const mayStand = selfNamedKeys.has(tile) || (tile === "Konut" && listingKnown(state));
  if (subject.named && !mayStand) stopOpen.push(`${trail} => ${text}`);
  if (!subject.named && mayStand) selfNamedClosed.push(`${trail} => ${text}`);
  if (!step || depth > 5) return;
  for (const option of step.options) {
    const { pick, next } = advanceTileFollowUp(step, option);
    let nextState = state;
    let nextText = text;
    let nextStop = stop;
    if (pick) {
      ({ state: nextState, text: nextText } = writePick(state, pick));
      nextStop = stopAfter(stop, pick.node, Boolean(browseNodeToSelection(pick.node)));
    }
    if (next) visit(next, nextState, nextText, nextStop, tile, `${trail} > ${option.label}`, depth + 1);
    else if (pick && isProduct(pick.node.kind)) {
      products++;
      const gate = gateAfterAnswers(nextState, nextText, nextStop);
      /* Kapsam kapısına takılan uç (ilaç gibi) bu kuralın konusu değildir. */
      if (!gate.canReview && !gate.outOfScopeNotice) productClosed.push(`${trail} > ${option.label} (${gate.blockingLabels.join(", ")})`);
    }
  }
}

for (const root of roots) {
  const rootWalk = selectBrowseWalkAtColumn(empty, 0, root);
  for (const tile of listBrowseOptions(rootWalk).filter((node) => !node.meta?.any)) {
    tileLabels.add(tile.label);
    tiles++;
    const walk = selectBrowseWalkAtColumn(rootWalk, 1, tile);
    const state = seedBrowseGroupState({ seed: browseGroupSeedText(tile, stackText(walk)), node: tile,
      walkCategoryId: walk.categoryId || null, walkSubSlug: walk.subcategorySlug ?? null });
    visit(walk, state, state.lastComposedText ?? "", tile.label, tile.label, `${root.label} > ${tile.label}`, 0);
  }
}
/* Ölçüm 2026-12-01: 73 kutucuk, 153 durak, 1272 ürün ve hizmet ucu. */
check("S3a the walk met the tiles, the stops and the products (floors 70 / 140 / 1200)", tiles >= 70 && stops >= 140 && products >= 1200, `${tiles}/${stops}/${products}`);
check("S3b stopping at a tile without choosing or writing leaves no subject", stopOpen.length === 0, `${stopOpen.length}\n    ${stopOpen.slice(0, 8).join("\n    ")}`);
check("S3c a tile whose name is itself a product keeps its subject", selfNamedClosed.length === 0, `${selfNamedClosed.length}\n    ${selfNamedClosed.slice(0, 8).join("\n    ")}`);
check("S3d every product or service pick opens publish once the blockers are answered", productClosed.length === 0, `${productClosed.length}/${products}\n    ${productClosed.slice(0, 8).join("\n    ")}`);

/* S4: gate, tile by tile. */
{
  const wrong: string[] = [];
  let closedTiles = 0;
  for (const root of roots) {
    const rootWalk = selectBrowseWalkAtColumn(empty, 0, root);
    for (const tile of listBrowseOptions(rootWalk).filter((node) => !node.meta?.any)) {
      const walk = selectBrowseWalkAtColumn(rootWalk, 1, tile);
      const state = seedBrowseGroupState({ seed: browseGroupSeedText(tile, stackText(walk)), node: tile,
        walkCategoryId: walk.categoryId || null, walkSubSlug: walk.subcategorySlug ?? null });
      const gate = gateAfterAnswers(state, state.lastComposedText ?? "", tile.label);
      const shouldOpen = selfNamedKeys.has(tile.label);
      if (!gate.canReview) closedTiles++;
      if (gate.canReview !== shouldOpen) wrong.push(`${root.label} > ${tile.label}: ${gate.canReview ? "açık" : "kapalı"}`);
      if (!gate.canReview && gate.blockingLabels.join("|") !== SUBJECT_BLOCKING_LABEL) wrong.push(`${root.label} > ${tile.label}: ${gate.blockingLabels.join(",")}`);
    }
  }
  /* Ölçüm 2026-12-01: 73 kutucuğun 53'ü kapalı, 20'si kendi adıyla açık. */
  check("S4a with everything else answered the gate is closed exactly for tiles that name nothing", wrong.length === 0, wrong.slice(0, 8).join(" | "));
  check("S4b most tiles are departments (floor 45 closed)", closedTiles >= 45, `${closedTiles}`);
}

/* ---------- S5: seçilmiş liste ve emlak ---------- */
{
  const missing = SELF_NAMED_TILES.filter((name) => !tileLabels.has(name));
  check("S5a every self-named entry is a real tile", missing.length === 0, missing.join(", "));
  check("S5b the list stays a minority (curated, 20 of 73 on 2026-12-01)", SELF_NAMED_TILES.length <= 24 && new Set(SELF_NAMED_TILES).size === SELF_NAMED_TILES.length, `${SELF_NAMED_TILES.length}`);
  check("S5c konut needs the transaction: satılık or kiralık",
    !readRequestSubject({ text: "Konut arıyorum.", tileStopLabel: "Konut" }).named &&
    readRequestSubject({ text: "Konut arıyorum.", tileStopLabel: "Konut", listingTypeKnown: true }).named &&
    !readRequestSubject({ text: "konut arıyorum" }).named);
  check("S5d a tile stop outweighs the sentence we composed for it",
    readRequestSubject({ text: "Modem arıyorum.", tileStopLabel: "Ağ ve Modem" }).reason === "tile-not-chosen" &&
    readRequestSubject({ text: "Modem arıyorum." }).named);
  check("S5e typed tile names follow the same rule as tapped ones",
    matchTypedCategory("kartvizit")?.child?.label === "Kartvizit" && readRequestSubject({ text: "kartvizit", tileStopLabel: "Kartvizit" }).named &&
    !readRequestSubject({ text: "küçük ev aletleri", tileStopLabel: "Küçük Ev Aletleri" }).named);
}

/* ---------- S6: kapı ---------- */
{
  const state = readSubmittedText("emlak").state;
  const gate = gateAfterAnswers(state, "emlak", null);
  check("S6a the subject is the first thing the gate names", gate.blockingLabels[0] === SUBJECT_BLOCKING_LABEL && gate.remainingCriticalCount >= 1 && gate.primaryCta === "continue",
    `${gate.blockingLabels.join(",")} / ${gate.remainingCriticalCount}`);
  const unanswered = scheduleComposerQuestions({ categoryId: "real-estate", candidates: [], values: {}, fieldStates: {},
    realEstateLocationComplete: false } as Parameters<typeof scheduleComposerQuestions>[0]);
  const early = computeComposerPublishReadiness({ hasUsableText: true, schedule: unanswered, categoryId: "real-estate",
    realEstateLocationComplete: false, rawText: "emlak" });
  check("S6d with other blockers open too, what is sought still comes first",
    early.blockingLabels.length >= 2 && early.blockingLabels[0] === SUBJECT_BLOCKING_LABEL, early.blockingLabels.join(","));
  const s = scheduleComposerQuestions({ categoryId: "technology", candidates: [], values: {}, fieldStates: {} } as Parameters<typeof scheduleComposerQuestions>[0]);
  const legacy = computeComposerPublishReadiness({ hasUsableText: true, schedule: s });
  check("S6b a caller that gives no text is not judged on the subject", !legacy.blockingLabels.includes(SUBJECT_BLOCKING_LABEL));
  check("S6c the hint names the tile the person stopped at",
    subjectStepHint("tile-not-chosen", "Küçük Ev Aletleri").startsWith("Küçük Ev Aletleri içinde") &&
    subjectStepHint("category-name").includes("kategori adı") && !/[—–]/.test(subjectStepHint("nothing-said")));
}

/* ---------- S7: sayfa ve kanca aynı kurala sorar ---------- */
{
  const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
  const page = read("src/app/talep/page.tsx");
  const hook = read("src/hooks/useHybridRequestComposer.ts");
  const gateSource = read("src/lib/request-composer/v2/publish-readiness.ts");
  const component = read("src/components/request/talep/SubjectStep.tsx");
  check("S7a the gate asks the canonical rule and requires it for review",
    /readRequestSubject\(\{\s*text: input\.rawText,\s*tileStopLabel: input\.tileStopLabel,\s*listingTypeKnown: input\.listingTypeKnown,\s*\}\)\.named/.test(gateSource) &&
    /const canReview =\s*input\.hasUsableText &&\s*subjectOk &&/.test(gateSource));
  check("S7b the page hands the gate the tile stop and the transaction",
    /tileStopLabel: hybrid\.tileStopLabel,\s*listingTypeKnown: Boolean\(questionContext\.listingType\),\s*\}\),\s*\[\s*hybrid\.tileStopLabel,\s*questionContext\.listingType,/.test(page));
  check("S7c the page asks the same rule for the step, with the same inputs",
    /const requestSubject = readRequestSubject\(\{\s*text: requestText,\s*tileStopLabel: hybrid\.tileStopLabel,\s*listingTypeKnown: Boolean\(questionContext\.listingType\),\s*\}\);/.test(page));
  check("S7d a missing subject is never a dead end: the step is drawn and its answer is read",
    /\{subjectStepShown && requestSubject\.reason \? \(\s*<SubjectStep[\s\S]{0,220}onSubmit=\{applyOwnSubject\}/.test(page) &&
    /function applyOwnSubject\(text: string\) \{[\s\S]{0,700}hybrid\.resetWithText\(text\);\s*clearCategoryOverridesOnTextEdit\(\);/.test(page) &&
    component.includes("props.onSubmit(value.trim())") && component.includes("SUBJECT_STEP_HEADING"));
  /* Canlı sitede ölçüldü (2026-12-01): "mobilya" yazıp adıma "2 kişilik
     çekyat" yazan kişiye alan yeniden soruluyordu. */
  check("S7h answering the step keeps the field the person chose unless the engine is sure of another",
    /const chosenCategory = categoryLockedByUser && categoryOverride \? categoryOverride : null;\s*hybrid\.resetWithText\(text\);/.test(page) &&
    /const engineSureElsewhere = engine\.confident && engine\.categoryId !== chosenCategory;\s*if \(!engineSureElsewhere\) lockCategoryFromTile\(\{ id: chosenCategory \}\);/.test(page));
  check("S7e one step speaks at a time: the next question waits for the subject",
    /const showQuestionAboveCta = Boolean\([\s\S]{0,200}!subjectStepShown &&/.test(page) &&
    /const subjectStepShown = Boolean\(\s*subjectMissing && !categoryStepShown && !tileFollowUpShown && !askingFieldKey && !hybrid\.isSyncing,/.test(page));
  /* Canlı sitede ölçüldü (2026-12-01, "merhaba"): kategori adımı susunca
     yönlendirme kartı onun yerine çıkıyor ve iki soru birden konuşuyordu. */
  check("S7f when nothing was said the subject is asked before the field, on both category surfaces",
    /const subjectSpeaksFirst = subjectMissing && requestSubject\.reason === "nothing-said";/.test(page) &&
    /!subjectSpeaksFirst &&\s*categoryStepForMaira !== null &&/.test(page) &&
    /!categoryUserChoice &&\s*!subjectSpeaksFirst &&\s*!categoryStepActive \? \(/.test(page));
  check("S7g the hook sets the stop on a group, clears it on a product and on the person's own words",
    /setTextState\(nextState\.lastComposedText \?\? seed\);\s*setTileStopLabel\(node\.label\);/.test(hook) &&
    /if \(node\.kind === "product_type" \|\| node\.kind === "service_type"\) \{\s*setTileStopLabel\(null\);/.test(hook) &&
    /\(next: string\) => \{\s*setTextState\(next\);[\s\S]{0,90}setTileStopLabel\(null\);/.test(hook) &&
    /setTileStopLabel\(typed\.child\?\.label \?\? null\);/.test(hook));
}

/* ---------- S8: sunucu aynı kurala sorar (kurucu kararı, 2026-12-01: "konusuz talep engellensin") ---------- */
{
  /** Sunucu ayrıştırıcısının verdiği ret cümleleri; reddetmediyse boş. */
  const serverSays = (payload: Record<string, unknown>): string => {
    try {
      parseCreateRequestInput({ title: "Talep başlığı", category: { slug: "unresolved", name: "Belirsiz kategori (sistem)" },
        city: "İstanbul", budget: "10000 TL", fields: [], ...payload });
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
  const withoutSubject = ["emlak arıyorum", "Emlak talebi", "merhaba teklif istiyorum", "bir şey arıyorum lazım", "küçük ev aletleri arıyorum.", "diğer arıyorum lazım", "yedek parça arıyorum"];
  const passed8 = withoutSubject.filter((text) => !serverSays({ rawInput: text, description: text }).includes(SUBJECT_MISSING_NOTICE));
  check("S8a the server refuses a request that names nothing, with the sentence the screen uses", passed8.length === 0, passed8.join(" | "));
  check("S8b leaving rawInput out is not a way around it", serverSays({ description: "mobilya arıyorum" }).includes(SUBJECT_MISSING_NOTICE));
  const named = ["halı arıyorum", "2 kişilik çekyat arıyorum", "Kartvizit arıyorum.", "satılık 3+1 daire arıyorum", "kompresör lazım acil"];
  const refused = named.filter((text) => serverSays({ rawInput: text, description: text }).includes(SUBJECT_MISSING_NOTICE));
  check("S8c the server does not turn away a named thing the catalog does not know", refused.length === 0, refused.join(" | "));
  /* Sunucu kutucuk durağını ve emlakta işlemi göremez; ekranın geçirdiği
     talebi reddetmemesi için bu ikisinde susar (KB-27). */
  const screenOnly = ["Konut arıyorum.", "Modem arıyorum."].filter((text) => serverSays({ rawInput: text, description: text }).includes(SUBJECT_MISSING_NOTICE));
  check("S8d the server never refuses what the screen let through", screenOnly.length === 0, screenOnly.join(" | "));
  const prohibited = serverSays({ rawInput: "sahte kimlik yaptırmak istiyorum", description: "sahte kimlik yaptırmak istiyorum" });
  check("S8e an out-of-scope request keeps its own reason", prohibited.includes("yayınlanamaz") && !prohibited.includes(SUBJECT_MISSING_NOTICE), prohibited.slice(0, 80));

  const block = requestPublishDisposition({ requestScope: "DEMAND", subjectNamed: false });
  const silent = requestPublishDisposition({ requestScope: "DEMAND" });
  const scopeFirst = requestPublishDisposition({ requestScope: "UNSUPPORTED_PHARMACY", subjectNamed: false });
  check("S8f the verdict is BLOCK, not review, and only when the caller asks",
    block.decision === "BLOCK" && block.evidence.includes(NO_SUBJECT_EVIDENCE) && silent.decision === "PUBLISH" &&
    requestPublishDisposition({ requestScope: "DEMAND", subjectNamed: true }).decision === "PUBLISH" &&
    scopeFirst.decision === "BLOCK" && !scopeFirst.evidence.includes(NO_SUBJECT_EVIDENCE),
    `${block.decision}:${block.evidence.join(",")} / ${silent.decision} / ${scopeFirst.evidence.join(",")}`);
  const serverSource = readFileSync(path.join(process.cwd(), "src/server/request/request-schema.ts"), "utf8");
  check("S8g the server reads the subject from the same text it publishes",
    /subjectNamed: readRequestSubject\(\{ text: scopeText, listingTypeKnown: true \}\)\.named,/.test(serverSource) &&
    /disposition\.evidence\.includes\(NO_SUBJECT_EVIDENCE\)\s*\? SUBJECT_MISSING_NOTICE\s*: outOfScopeNoticeFor\(scope\.value\)/.test(serverSource) &&
    !/[—–]/.test(SUBJECT_MISSING_NOTICE));
}

if (failures.length) {
  console.error(`verify-request-subject-v1: ${passed} passed / ${failures.length} failed`);
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  process.exit(1);
}
console.log(`verify-request-subject-v1: ${passed} passed / 0 failed`);
