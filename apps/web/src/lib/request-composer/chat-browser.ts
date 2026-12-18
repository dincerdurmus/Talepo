/** Chat and the category panel share the same catalogue, tile walk and leaf seed.
 * Only a click can pin a category. A query containing more than a tile name still
 * belongs to the normal text interpreter. */
import type { BrowseNode } from "@/lib/knowledge/types";
import { browseGroupSeedText, seedBrowseGroupState, seedBrowseSelectionState } from "./browse-seed";
import { composeTextFromBrowseStack } from "./compose-text";
import { advanceBrowseWalk, browseNodeToSelection, createBrowseWalkState, listBrowseOptions, type BrowseWalkState } from "./ui-helpers";
import { advanceTileFollowUp, buildTileFollowUp } from "./v2/tile-follow-up";
import { matchTypedCategory } from "./v2/typed-category";
import type { CanonicalRequestState } from "./types";

export type ChatSeed = { text: string; state: CanonicalRequestState };

export function chatRoots(activeIds?: readonly string[]) {
  return listBrowseOptions(createBrowseWalkState()).filter(
    node => node.kind === "category" && (!activeIds || activeIds.includes(node.categoryId || node.id)),
  );
}

export function chatCategory(text: string, activeIds?: readonly string[]) {
  const typed = matchTypedCategory(text);
  // "Bebek arabası almak istiyorum" already names an item. The generic
  // category matcher intentionally strips such verbs for the classic tiles.
  // In chat keep the sentence, while the exact tile name still opens its list.
  const labelKey = (value:string) => value.toLocaleLowerCase("tr-TR").replaceAll("ı","i")
    .normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
  if (typed?.child && labelKey(text) !== labelKey(typed.child.label)) return null;
  return typed && (!activeIds || activeIds.includes(typed.walk.categoryId)) ? typed.walk : null;
}

export function chooseTile(walk: BrowseWalkState, node: BrowseNode): BrowseWalkState {
  if (!walk.stack.length) return advanceBrowseWalk(walk, node);
  const step = buildTileFollowUp(walk);
  if (!step || !step.options.some(option => option.id === node.id)) return walk;
  const result = advanceTileFollowUp(step, node);
  if (result.next) return result.next;
  if (result.pick) return advanceBrowseWalk(result.pick.walk, result.pick.node);
  return advanceBrowseWalk(step.walk, node);
}

export function seedChatWalk(walk: BrowseWalkState): ChatSeed {
  const scope = { walkCategoryId: walk.categoryId, walkSubSlug: walk.subcategorySlug };
  const textAt = (count: number) => composeTextFromBrowseStack(
    walk.stack.slice(0, count).map(({kind,label}) => ({kind,label})),
    { categoryId: walk.categoryId, subcategorySlug: walk.subcategorySlug },
  );
  const last = walk.stack[walk.stack.length - 1];
  if (!last || !walk.categoryId) throw new Error("Bir kategori seçin.");
  let selected: ChatSeed | undefined;
  for (const [index, node] of walk.stack.entries()) {
    const selection = browseNodeToSelection(node);
    if (!selection) continue;
    const listing = node.meta?.listingType;
    const property = node.meta?.propertyType;
    const stackText = listing && property ? String(listing) + " " + String(property).toLocaleLowerCase("tr-TR") + " arıyorum." : textAt(index + 1);
    selected = seedBrowseSelectionState({
      ...scope, previous: selected?.state ?? null, selection, stackText,
      leafLabel: node.kind === "product_type" || node.kind === "service_type" ? node.label : undefined,
    });
  }
  if (selected) return selected;
  const seed = browseGroupSeedText(last, textAt(walk.stack.length));
  const state = seedBrowseGroupState({ seed, node: last, ...scope });
  return { text: state.lastComposedText || seed, state };
}
