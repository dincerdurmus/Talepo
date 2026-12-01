/**
 * KUTUCUKTAN SONRA "HANGİSİ?" (kurucu kararı, 2026-12-01; KB-26).
 *
 * Ölçüm (2026-12-01, canlı site): kategori paneli iki adımdır ve alt kategori
 * kutucuğu kendi adını cevap sayıyordu; ağaçtaki uçların hiçbiri kutucukla
 * seçilemiyordu. Karar: alt kategori seçilince ilk soru o kutucuğun ürün ve
 * hizmetleridir.
 *
 * Bu doğrulayıcı EKRANIN ÇAĞIRDIĞI fonksiyonları koşar: adımın modeli
 * (`buildTileFollowUp`, `advanceTileFollowUp`) ve seçimin talebe yazılması
 * (`seedBrowseSelectionState`, hook'un çağırdığı aynı fonksiyon). KB-26'nın
 * dersi: üçüncü kolonu ölçmek ekranı ölçmek değildir. Sayfa bağlantısı
 * satırları (T6) kaynak metin kontrolüdür; adımın gerçekten çizildiği canlı
 * sitede ayrıca denenir.
 *
 * TABANLAR HEDEF DEĞİLDİR: 2026-12-01 ölçümünden SONRA, ölçülen değerin
 * hemen altına kondu (65 kutucuk, 1272 uç); yalnız geriye gidişi yakalar.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { composeTextFromBrowseStack } from "../src/lib/request-composer";
import {
  browseGroupSeedText,
  seedBrowseGroupState,
  seedBrowseSelectionState,
} from "../src/lib/request-composer/browse-seed";
import type { CanonicalRequestState } from "../src/lib/request-composer/types";
import {
  browseNodeToSelection,
  createBrowseWalkState,
  listBrowseCascadeColumns,
  selectBrowseWalkAtColumn,
  type BrowseWalkState,
} from "../src/lib/request-composer/ui-helpers";
import { scheduleComposerQuestions } from "../src/lib/request-composer/v2/focused-questions";
import {
  TILE_FOLLOW_UP_SKIP_LABEL,
  advanceTileFollowUp,
  buildTileFollowUp,
} from "../src/lib/request-composer/v2/tile-follow-up";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: unknown, detail = "") {
  if (ok) passed++;
  else failures.push(detail ? `${name}: ${detail}` : name);
}
const value = (f: { kind?: string; value?: unknown } | undefined) => (f?.kind === "VALUE" ? String(f.value ?? "") : "");
function fieldStatesOf(state: CanonicalRequestState) {
  return Object.fromEntries(
    Object.entries(state.fields).map(([key, f]) => [key, {
      kind: f?.kind,
      value: f?.kind === "VALUE" ? String(f.value ?? "") : null,
      provenance: f?.provenance ?? null,
    }]),
  );
}
const stackText = (walk: BrowseWalkState) =>
  composeTextFromBrowseStack(
    walk.stack.map((n) => ({ kind: n.kind, label: n.label })),
    { categoryId: walk.categoryId, subcategorySlug: walk.subcategorySlug },
  );

/** Sayfanın `onPickChild` ile kurduğu yürüyüş ve hook'un ektiği talep. */
function pickTile(rootLabel: string, childLabel: string) {
  const w0 = createBrowseWalkState();
  const root = (listBrowseCascadeColumns(w0)[0] ?? []).find((n) => n.label === rootLabel);
  if (!root) throw new Error(`kök yok: ${rootLabel}`);
  const w1 = selectBrowseWalkAtColumn(w0, 0, root);
  const child = (listBrowseCascadeColumns(w1)[1] ?? []).find((n) => n.label === childLabel);
  if (!child) throw new Error(`kutucuk yok: ${rootLabel} > ${childLabel}`);
  const walk = selectBrowseWalkAtColumn(w1, 1, child);
  const state = seedBrowseGroupState({
    seed: browseGroupSeedText(child, stackText(walk)),
    node: child,
    walkCategoryId: walk.categoryId || null,
    walkSubSlug: walk.subcategorySlug ?? null,
  });
  return { walk, state };
}

/** Hook'un `selectBrowseNodeAtColumn(columnIndex, node, walk)` çağrısında yaptığı. */
function writePick(state: CanonicalRequestState, pick: NonNullable<ReturnType<typeof advanceTileFollowUp>["pick"]>) {
  const walk = selectBrowseWalkAtColumn(pick.walk, pick.columnIndex, pick.node);
  return seedBrowseSelectionState({
    previous: state,
    selection: browseNodeToSelection(pick.node)!,
    stackText: stackText(walk),
    leafLabel: pick.node.kind === "product_type" || pick.node.kind === "service_type" ? pick.node.label : undefined,
    walkCategoryId: walk.categoryId || null,
    walkSubSlug: walk.subcategorySlug ?? null,
  });
}

/** Etiketleri sırayla seçer; son talebi ve adımın sürüp sürmediğini döner. */
function follow(rootLabel: string, childLabel: string, labels: string[]) {
  const tile = pickTile(rootLabel, childLabel);
  let state = tile.state;
  let walk: BrowseWalkState | null = tile.walk;
  let text = state.lastComposedText ?? "";
  for (const label of labels) {
    const step = buildTileFollowUp(walk);
    const option = step?.options.find((o) => o.label === label);
    if (!step || !option) return { state, text, open: Boolean(step), missing: label };
    const { pick, next } = advanceTileFollowUp(step, option);
    if (pick) ({ state, text } = writePick(state, pick));
    walk = next;
  }
  return { state, text, open: Boolean(walk && buildTileFollowUp(walk)), missing: null as string | null };
}

/* ---------- T1-T3: bütün kutucuklar, bütün seçenekler ---------- */
let tilesWith = 0;
const tilesWithout: string[] = [];
let leaves = 0;
const emptySteps: string[] = [];
const wrongCategory: string[] = [];
const emptyField: string[] = [];
const noQuestion: string[] = [];
const badOption: string[] = [];
const oneOption: string[] = [];

function walkStep(walk: BrowseWalkState, state: CanonicalRequestState, trail: string, rootCategory: string) {
  const step = buildTileFollowUp(walk);
  if (!step) return;
  if (step.options.length < 2) oneOption.push(trail);
  for (const option of step.options) {
    if (!["product_type", "service_type", "group", "subcategory"].includes(option.kind)) {
      badOption.push(`${trail} > ${option.label} (${option.kind})`);
    }
    const { pick, next } = advanceTileFollowUp(step, option);
    if (!pick && !next) {
      emptySteps.push(`${trail} > ${option.label}`);
      continue;
    }
    let nextState = state;
    if (pick) {
      const written = writePick(state, pick);
      nextState = written.state;
      if (!next) {
        leaves++;
        const here = `${trail} > ${option.label}`;
        const key = browseNodeToSelection(pick.node)!.key;
        if (nextState.categoryId !== rootCategory) wrongCategory.push(`${here}: ${nextState.categoryId}`);
        else if (!value(nextState.fields[key])) emptyField.push(`${here}: ${key}`);
        else {
          const schedule = scheduleComposerQuestions({
            categoryId: nextState.categoryId ?? "",
            needType: value(nextState.fields.needType) || null,
            rawText: written.text,
            candidates: [],
            values: {},
            fieldStates: fieldStatesOf(nextState),
          } as Parameters<typeof scheduleComposerQuestions>[0]);
          if (!schedule.visible.length && !schedule.canEnterReview) noQuestion.push(here);
        }
      }
    }
    if (next) walkStep(next, nextState, `${trail} > ${option.label}`, rootCategory);
  }
}

const w0 = createBrowseWalkState();
for (const root of listBrowseCascadeColumns(w0)[0] ?? []) {
  const w1 = selectBrowseWalkAtColumn(w0, 0, root);
  for (const child of (listBrowseCascadeColumns(w1)[1] ?? []).filter((n) => !n.meta?.any)) {
    const trail = `${root.label} > ${child.label}`;
    const tile = pickTile(root.label, child.label);
    if (!buildTileFollowUp(tile.walk)) {
      tilesWithout.push(trail);
      continue;
    }
    tilesWith++;
    walkStep(tile.walk, tile.state, trail, tile.walk.categoryId);
  }
}

check("T1a the step opens on at least 62 subcategory tiles", tilesWith >= 62, `${tilesWith} kutucuk`);
/* Adım açılmayan kutucuklar bilerek öyle: ikisi marka ile açılır, altısının
   altında tek ürün var ya da hiç ürün yok. Liste büyürse bakılacak yer burası. */
const KNOWN_WITHOUT = new Set([
  "Otomotiv > Araç Satın Alma", "Otomotiv > Yedek Parça", "Teknoloji > Giyilebilir Teknoloji",
  "Matbaa ve Ambalaj > Kartvizit", "Makine > Yedek Parça", "Ev ve Mutfak > Bahçe ve dış mekan",
  "Hizmetler > Eğitim", "Hizmetler > Grafik ve Tasarım",
]);
const newlyWithout = tilesWithout.filter((t) => !KNOWN_WITHOUT.has(t));
check("T1b no other tile lost its step", newlyWithout.length === 0, newlyWithout.join("; "));
check("T2a no option leaves the person on an empty step", emptySteps.length === 0, emptySteps.slice(0, 5).join("; "));
check("T2b every question offers at least two options", oneOption.length === 0, oneOption.slice(0, 5).join("; "));
check("T2c options are products, services or their groups only", badOption.length === 0, badOption.slice(0, 5).join("; "));
check("T3a at least 1200 leaves can be picked from tiles", leaves >= 1200, `${leaves} uç`);
check("T3b a picked leaf stays in the tile's category", wrongCategory.length === 0, wrongCategory.slice(0, 5).join("; "));
check("T3c a picked leaf fills its field", emptyField.length === 0, emptyField.slice(0, 5).join("; "));
check("T3d a picked leaf still has a next question or can publish", noQuestion.length === 0, noQuestion.slice(0, 5).join("; "));

/* ---------- T4: adıyla sınanan yollar ---------- */
{
  const r = follow("Otomotiv", "Araç Bakım", ["Kaporta / boya"]);
  check("T4a Araç Bakım offers its services and writes the picked one",
    !r.missing && value(r.state.fields.serviceType) === "Kaporta / boya" && value(r.state.fields.needType) === "service" && !r.open,
    `${r.missing ?? ""} ${value(r.state.fields.serviceType)}`);
}
{
  const before = pickTile("Otomotiv", "Araç Bakım");
  check("T4b before the pick the tile had only echoed its own name", value(before.state.fields.serviceType) === "bakım", value(before.state.fields.serviceType));
}
{
  const r = follow("Otomotiv", "Lastik ve Jant", ["Lastik", "Kış lastiği"]);
  check("T4c the sentence carries the picked leaf, not only its group",
    !r.missing && r.text === "Kış lastiği arıyorum." && value(r.state.fields.tireSeason) === "Kış",
    `${r.missing ?? ""} ${JSON.stringify(r.text)} ${value(r.state.fields.tireSeason)}`);
  const balance = follow("Otomotiv", "Lastik ve Jant", ["Hizmet", "Balans"]);
  check("T4d a tyre service is not written as a tyre", balance.text === "Balans arıyorum.", JSON.stringify(balance.text));
}
{
  const first = follow("Emlak", "Konut", ["Satılık"]);
  check("T4e real estate asks sale or rent, then keeps asking", !first.missing && value(first.state.fields.listingType) === "Satılık" && first.open,
    `${first.missing ?? ""} ${value(first.state.fields.listingType)} ${first.open}`);
  const r = follow("Emlak", "Konut", ["Satılık", "Daire"]);
  check("T4f the earlier answer survives the next pick",
    !r.missing && value(r.state.fields.listingType) === "Satılık" && value(r.state.fields.propertyType) === "Daire" && !r.open,
    `${r.missing ?? ""} ${value(r.state.fields.listingType)} ${value(r.state.fields.propertyType)}`);
}
{
  const r = follow("Beyaz Eşya", "Küçük Ev Aletleri", ["Blender"]);
  check("T4g an appliance leaf becomes the product", !r.missing && value(r.state.fields.applianceType) === "Blender" && r.state.categoryId === "appliances", `${r.missing ?? ""} ${value(r.state.fields.applianceType)}`);
}
{
  const step = buildTileFollowUp(pickTile("Hizmetler", "Temizlik").walk);
  check("T4h a single group is opened, its services are asked",
    step !== null && step.options.every((o) => o.kind !== "group") && step.options.some((o) => o.label === "Ev temizliği"),
    step?.options.map((o) => `${o.label}(${o.kind})`).join(", "));
}
{
  const tile = pickTile("Mobilya ve Ofis", "Ofis Mobilyaları");
  const step = buildTileFollowUp(tile.walk)!;
  const lone = step.options.find((o) => o.label === "Makam Oda Takımı");
  const result = lone ? advanceTileFollowUp(step, lone) : null;
  check("T4i a group with one product picks that product", result?.pick?.node.kind === "product_type" && result.next === null, `${result?.pick?.node.label} ${result?.next}`);
}
{
  const step = buildTileFollowUp(pickTile("Matbaa ve Ambalaj", "Karton Kutu").walk);
  const labels = step?.options.map((o) => o.label) ?? [];
  check("T4j finishing and material groups are not offered as products",
    step !== null && !labels.includes("Finishing") && !labels.includes("Malzeme") && !labels.includes("Mat selefon") && !labels.includes("Kraft karton"),
    labels.join(", "));
}
for (const child of ["Araç Satın Alma", "Yedek Parça"]) {
  check(`T4k ${child} opens with brands and gets no step`, buildTileFollowUp(pickTile("Otomotiv", child).walk) === null);
}
check("T4l a root alone asks nothing", buildTileFollowUp(selectBrowseWalkAtColumn(w0, 0, (listBrowseCascadeColumns(w0)[0] ?? [])[0]!)) === null);
check("T4m no walk, no step", buildTileFollowUp(null) === null);
check("T5 the step can always be passed", TILE_FOLLOW_UP_SKIP_LABEL.length > 0);

/* ---------- T6: sayfa bağlantısı (kaynak metin) ---------- */
const src = (p: string) => readFileSync(path.join(__dirname, "..", "src", p), "utf8");
const page = src("app/talep/page.tsx");
const hook = src("hooks/useHybridRequestComposer.ts");
const component = src("components/request/talep/TileFollowUpStep.tsx");
check("T6a the page builds the step from the canonical model", page.includes("buildTileFollowUp(tileStepWalk)"));
check("T6b the page draws the step", /<TileFollowUpStep[\s\S]{0,300}onPick=\{handleTileFollowUpPick\}/.test(page));
check("T6c the subcategory tile starts the step", /onPickChild=\{\(root, child\) => \{[\s\S]{0,400}setTileStepWalk\(\s*selectBrowseWalkAtColumn\(/.test(page));
check("T6d the next question waits while the step is on screen", /const showQuestionAboveCta = Boolean\([\s\S]{0,160}!tileFollowUpShown &&/.test(page));
check("T6e typing your own sentence closes the step", /function clearCategoryOverridesOnTextEdit\(\) \{\s*setTileStepWalk\(null\);/.test(page));
check("T6f the pick is written through the hook with the step's own walk", page.includes("hybrid.selectBrowseNodeAtColumn(pick.columnIndex, pick.node, pick.walk)"));
check("T6g the hook writes a pick with the function measured here", hook.includes("seedBrowseSelectionState({") && !/syncFromText\(stateRef\.current, composed/.test(hook));
check("T6h the hook accepts the step's walk", hook.includes("baseWalk ?? browseWalk"));
check("T6i the component draws model options and the canonical exit", component.includes("model.options") && component.includes("TILE_FOLLOW_UP_SKIP_LABEL") && component.includes("props.onSkip"));

if (failures.length) {
  console.error(`verify-tile-follow-up-v1: ${passed} passed / ${failures.length} failed`);
  for (const f of failures) console.error(`  FAIL ${f}`);
  process.exit(1);
}
console.log(`verify-tile-follow-up-v1: ${passed} passed / 0 failed (adım açılan kutucuk ${tilesWith}, kutucukla seçilen uç ${leaves})`);
