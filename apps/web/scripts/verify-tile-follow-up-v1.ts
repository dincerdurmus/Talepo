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
import { matchTypedCategory, readSubmittedText, seedTypedCategoryState } from "../src/lib/request-composer/v2/typed-category";
import { syncFromText } from "../src/lib/request-composer/sync";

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
  const selection = browseNodeToSelection(pick.node);
  if (!selection) {
    /* Kök seviyesinde dokunulan şey bir alt kategori kutucuğudur: panelden
       seçilmiş gibi ekilir (hook'un grup dalı, `pickTile` ile aynı çağrı). */
    const seed = browseGroupSeedText(pick.node, stackText(walk));
    const seeded = seedBrowseGroupState({
      seed,
      node: pick.node,
      walkCategoryId: walk.categoryId || null,
      walkSubSlug: walk.subcategorySlug ?? null,
    });
    return { state: seeded, text: seeded.lastComposedText ?? seed };
  }
  return seedBrowseSelectionState({
    previous: state,
    selection,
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
{
  /* Yalnız kök seçildiyse sorulan şey o kökün kutucuklarıdır (panelle aynı liste). */
  const emlak = (listBrowseCascadeColumns(w0)[0] ?? []).find((n) => n.label === "Emlak")!;
  const rootWalk = selectBrowseWalkAtColumn(w0, 0, emlak);
  const step = buildTileFollowUp(rootWalk);
  const sheet = (listBrowseCascadeColumns(rootWalk)[1] ?? []).filter((n) => !n.meta?.any).map((n) => n.label);
  check("T4l a root alone asks for its own tiles", step !== null && step.options.map((o) => o.label).join("|") === sheet.join("|"), step?.options.map((o) => o.label).join(", "));
}
check("T4m no walk, no step", buildTileFollowUp(null) === null);
check("T5 the step can always be passed", TILE_FOLLOW_UP_SKIP_LABEL.length > 0);

/* ---------- T7: kategori adını yazan kişi o kutucuğa dokunmuştur ---------- */
/**
 * Kurucu (2026-12-01, canlı site): "Arama sayfasına emlak yazıyorum, bana hâlâ
 * kategori soruyor ve yönlendirmiyor, satılık mı kiralık mı falan." Ölçüm:
 * 11 kök adının hiçbirinde motor emin değildi, "ev ve mutfak" Emlak okunuyordu.
 */
{
  const roots = listBrowseCascadeColumns(w0)[0] ?? [];
  const rootMiss: string[] = [];
  for (const root of roots) {
    for (const text of [root.label.toLocaleLowerCase("tr-TR"), `${root.label} arıyorum`, root.label.toLocaleUpperCase("tr-TR")]) {
      const typed = matchTypedCategory(text);
      if (!typed || typed.root.id !== root.id || typed.child) rootMiss.push(text);
    }
  }
  check("T7a every root name typed alone is that root", rootMiss.length === 0, rootMiss.join("; "));
  for (const [text, label] of [["gayrimenkul", "Emlak"], ["mobilya lazım", "Mobilya ve Ofis"], ["matbaa", "Matbaa ve Ambalaj"], ["hizmet arıyorum", "Hizmetler"], ["makina", "Makine"], ["beyaz esya", "Beyaz Eşya"], ["anne çocuk", "Anne & Çocuk"], ["ev mutfak", "Ev ve Mutfak"]] as const) {
    check(`T7b everyday spelling: ${text}`, matchTypedCategory(text)?.root.label === label && !matchTypedCategory(text)?.child, matchTypedCategory(text)?.root.label);
  }
  for (const [text, root, child] of [["konut", "Emlak", "Konut"], ["araç bakım", "Otomotiv", "Araç Bakım"], ["küçük ev aletleri", "Beyaz Eşya", "Küçük Ev Aletleri"], ["Lastik ve Jant arıyorum", "Otomotiv", "Lastik ve Jant"], ["nakliye", "Hizmetler", "Nakliye"]] as const) {
    const typed = matchTypedCategory(text);
    check(`T7c a subcategory name is its tile: ${text}`, typed?.root.label === root && typed.child?.label === child, `${typed?.root.label} > ${typed?.child?.label}`);
  }
  /* Adı birden çok yerde geçen ya da birden çok anlama gelen kutucuk tahmin edilmez. */
  for (const text of ["diğer", "yedek parça", "bakım", "beslenme"]) {
    check(`T7d an ambiguous name is left to the engine: ${text}`, matchTypedCategory(text) === null);
  }
  /* Kural yalnız adın kendisi içindir; fazlası olan cümleyi motor okur. */
  for (const text of ["kadıköyde emlak", "satılık daire", "emlakçı", "araba", "ev", "telefon", "arıyorum", ""]) {
    check(`T7e a sentence with more in it is not a tile: ${JSON.stringify(text)}`, matchTypedCategory(text) === null);
  }
  const seedBad: string[] = [];
  for (const root of roots) {
    const text = root.label.toLocaleLowerCase("tr-TR");
    const seeded = seedTypedCategoryState({ text, typed: matchTypedCategory(text)! });
    const filled = Object.entries(seeded.state.fields).filter(([, f]) => f?.kind === "VALUE").map(([k]) => k);
    if (seeded.state.categoryId !== (root.categoryId || root.id) || seeded.state.lastUserAction !== "browse") seedBad.push(`${text}: ${seeded.state.categoryId}`);
    else if (seeded.state.understanding.rawInput.trim() !== seeded.text.trim()) seedBad.push(`${text}: okunan ${JSON.stringify(seeded.state.understanding.rawInput)}`);
    else if (filled.length) seedBad.push(`${text}: yankı ${filled.join(",")}`);
    else if (!buildTileFollowUp(matchTypedCategory(text)!.walk)) seedBad.push(`${text}: soru yok`);
  }
  check("T7f a typed root is that category, reads what was typed, carries no echo and asks its tiles", seedBad.length === 0, seedBad.join("; "));
  {
    const seeded = seedTypedCategoryState({ text: "ev ve mutfak", typed: matchTypedCategory("ev ve mutfak")! });
    check("T7g 'ev ve mutfak' is not real estate", seeded.state.categoryId === "home-kitchen", String(seeded.state.categoryId));
  }
  {
    /* "emlak" yazan kişi: Konut, sonra Satılık, sonra Daire. */
    const typed = matchTypedCategory("emlak")!;
    let state = seedTypedCategoryState({ text: "emlak", typed }).state;
    let walk: BrowseWalkState | null = typed.walk;
    const asked: string[] = [];
    for (const label of ["Konut", "Satılık", "Daire"]) {
      const step = buildTileFollowUp(walk);
      asked.push(step ? step.options.map((o) => o.label).slice(0, 4).join("/") : "-");
      const option = step?.options.find((o) => o.label === label);
      if (!step || !option) break;
      const { pick, next } = advanceTileFollowUp(step, option);
      if (pick) state = writePick(state, pick).state;
      walk = next;
    }
    check("T7h typing 'emlak' leads to home, sale or rent, then type",
      asked[0] === "Konut/İş Yeri/Arsa/Diğer" && asked[1] === "Satılık/Kiralık" && walk === null &&
        state.categoryId === "real-estate" && value(state.fields.listingType) === "Satılık" && value(state.fields.propertyType) === "Daire",
      `${asked.join(" → ")} | ${state.categoryId} ${value(state.fields.listingType)} ${value(state.fields.propertyType)}`);
  }
  {
    const typed = matchTypedCategory("araç bakım")!;
    const seeded = seedTypedCategoryState({ text: "araç bakım", typed });
    const tile = pickTile("Otomotiv", "Araç Bakım");
    check("T7i a typed subcategory builds the same request as tapping its tile",
      seeded.text === (tile.state.lastComposedText ?? "") && seeded.state.categoryId === tile.state.categoryId && seeded.state.subcategorySlug === tile.state.subcategorySlug,
      `${seeded.text} | ${tile.state.lastComposedText}`);
  }
  {
    /* Ana sayfadaki arama kutusundan gelen metin aynı kuraldan geçer. */
    const typedRead = readSubmittedText("emlak");
    const plain = "Ankara Çankaya'da satılık 3+1 daire arıyorum";
    const plainRead = readSubmittedText(plain);
    check("T7j a submitted text is read as a tile only when it is a category name",
      typedRead.typed?.root.label === "Emlak" && typedRead.state.categoryId === "real-estate" && typedRead.state.lastUserAction === "browse" &&
        plainRead.typed === null && plainRead.text === plain &&
        JSON.stringify(plainRead.state.fields) === JSON.stringify(syncFromText(null, plain).state.fields),
      `${typedRead.typed?.root.label} ${typedRead.state.categoryId} | ${plainRead.typed}`);
  }
}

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
check("T6j a typed category name is submitted as a tile", page.includes("onSubmit={submitTypedRequest}") &&
  /function submitTypedRequest\(\) \{\s*const typed = matchTypedCategory\(requestText\);[\s\S]{0,260}hybrid\.selectTypedCategory\(typed\);\s*lockCategoryFromTile\(typed\.root\);\s*setTileStepWalk\(typed\.walk\);/.test(page));
check("T6k a pending text read cannot overwrite the typed category", /const selectTypedCategory = useCallback\([\s\S]{0,420}clearTimeout\(debounceTimerRef\.current\);[\s\S]{0,160}seqRef\.current \+= 1;/.test(hook));
check("T6l a root picked in the panel also asks its tiles", /onPickRoot=\{\(root\) => \{[\s\S]{0,200}setTileStepWalk\(\s*selectBrowseWalkAtColumn\(createBrowseWalkState\(\), 0, root\)/.test(page));
check("T6m text from the home page search is read by the same rule", /const \[initialRead\] = useState\(\(\) => \{[\s\S]{0,220}return readSubmittedText\(initial\);/.test(hook) &&
  /const read = readSubmittedText\(next\);/.test(hook) && hook.includes("initialRead?.typed?.walk ?? createBrowseWalkState()"));
check("T6n a category name arriving from the home page starts locked with the step open",
  /const typed = matchTypedCategory\(queryFromHome\);/.test(page) && page.includes("() => typedFromHome !== null") && page.includes("() => typedFromHome?.walk ?? null") &&
  /hybrid\.resetWithText\(queryFromHome\);\s*if \(typedFromHome\) lockCategoryFromTile\(typedFromHome\.root\);\s*setTileStepWalk\(typedFromHome\?\.walk \?\? null\);/.test(page));
check("T6i the component draws model options and the canonical exit", component.includes("model.options") && component.includes("TILE_FOLLOW_UP_SKIP_LABEL") && component.includes("props.onSkip"));

if (failures.length) {
  console.error(`verify-tile-follow-up-v1: ${passed} passed / ${failures.length} failed`);
  for (const f of failures) console.error(`  FAIL ${f}`);
  process.exit(1);
}
console.log(`verify-tile-follow-up-v1: ${passed} passed / 0 failed (adım açılan kutucuk ${tilesWith}, kutucukla seçilen uç ${leaves})`);
