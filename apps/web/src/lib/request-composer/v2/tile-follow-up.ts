/**
 * KUTUCUKTAN SONRA "HANGİSİ?" (kurucu kararı, 2026-12-01).
 *
 * Kategori paneli iki adımdır: kök ve alt kategori. Alt kategoriye dokunan
 * kişi o ana kadar yalnız alanı söylemiştir; "Araç Bakım" bir hizmet,
 * "Küçük Ev Aletleri" bir ürün değildir. Ölçüm (2026-12-01, canlı site):
 * kutucuğun adı cümle oluyor ("bakım arıyorum.") ve o ad cevap sayılıyordu;
 * ağaçtaki uçların hiçbiri kutucukla seçilemiyordu (KB-26).
 *
 * Bu model alt kategori seçildikten sonra sorulacak İLK soruyu kurar: o
 * kutucuğun altındaki ürün ve hizmetler, tek dokunuşla. Ağaç burada
 * kurulmaz; seçenekler kanonik gezinmeden (`listBrowseOptions`) gelir.
 *
 * Kapsam bilerek dardır:
 *   - Yalnız ürün ve hizmet uçları sorulur. Özellik grupları (selefon, cilt)
 *     ve malzeme grupları (kuşe, kraft) "hangisi" sorusunun cevabı değildir;
 *     onlar kendi sorularında sorulur.
 *   - Marka ile açılan alt kategoriler (Araç Satın Alma, Yedek Parça) bu
 *     adımı almaz; marka kendi sorusunda sorulur.
 *   - Tek seçenek soru değildir: tek grup varsa içine inilir, tek uç varsa
 *     adım hiç açılmaz.
 *
 * Adım yayını KİLİTLEMEZ ve her zaman geçilebilir.
 */

import type { BrowseNode } from "@/lib/knowledge/types";

import {
  advanceBrowseWalk,
  browseNodeToSelection,
  listBrowseOptions,
  type BrowseWalkState,
} from "../ui-helpers";

export const TILE_FOLLOW_UP_HEADING = "Hangisi?";
/** Tek güvenli çıkış: aradığı listede olmayan da, şimdi seçmek istemeyen de buradan geçer. */
export const TILE_FOLLOW_UP_SKIP_LABEL = "Listede yok, şimdilik geç";
/** Bu sayıdan uzun listede ilk satırlar görünür, kalanı "Tümünü göster" ile açılır. */
export const TILE_FOLLOW_UP_FOLD_AT = 10;
export const TILE_FOLLOW_UP_FOLDED_COUNT = 8;
/** Bu sayıdan uzun listede arama kutusu açılır. */
export const TILE_FOLLOW_UP_SEARCH_AT = 20;

/** İçine inilecek en çok ara seviye; ağaçta daha derini yok, döngü koruması. */
const MAX_DEPTH = 4;

export type TileFollowUp = {
  /** Seçeneklerin ebeveyni olan yürüyüş; seçim bu yürüyüşe yazılır. */
  walk: BrowseWalkState;
  /** Seçilen düğümün kolon sırası (`selectBrowseNodeAtColumn` ile aynı). */
  columnIndex: number;
  /** Sorunun hangi kutucuk için sorulduğu. */
  parentLabel: string;
  options: BrowseNode[];
};

function isPickable(node: BrowseNode): boolean {
  return node.kind === "product_type" || node.kind === "service_type";
}

function isContainer(node: BrowseNode): boolean {
  return node.kind === "group" || node.kind === "subcategory";
}

function childrenOf(walk: BrowseWalkState): BrowseNode[] {
  try {
    return listBrowseOptions(walk).filter((node) => !node.meta?.any);
  } catch {
    return [];
  }
}

/** Düğümün kendisi ya da altı seçilebilir bir ürün / hizmet taşıyor mu? */
function leadsToPickable(walk: BrowseWalkState, node: BrowseNode, depth = 0): boolean {
  if (isPickable(node)) return true;
  if (!isContainer(node) || depth >= MAX_DEPTH) return false;
  const next = advanceBrowseWalk(walk, node);
  return childrenOf(next).some((child) => leadsToPickable(next, child, depth + 1));
}

/**
 * Yürüyüşün sonundaki kutucuk için sorulacak seçenekler; soru yoksa null.
 * `walk` kutucuk seçiminden sonraki yürüyüştür (kök + alt kategori ya da daha
 * derini).
 */
export function buildTileFollowUp(walk: BrowseWalkState | null): TileFollowUp | null {
  if (!walk || walk.stack.length === 0) return null;
  const parentLabel = walk.stack[walk.stack.length - 1]!.label;
  /*
    YALNIZ KÖK SEÇİLDİYSE (kişi "emlak" yazdı ya da kökü seçti) sorulan şey o
    kökün alt kategori kutucuklarıdır: panelde görünenle aynı liste, süzgeçsiz.
    Marka ile açılan alt kategoriler de buradadır; onlar seçilince adım kapanır.
  */
  if (walk.stack.length === 1) {
    if (walk.stack[0]!.kind !== "category") return null;
    const tiles = childrenOf(walk);
    return tiles.length >= 2 ? { walk, columnIndex: 1, parentLabel, options: tiles } : null;
  }
  let cursor = walk;
  for (let hop = 0; hop <= MAX_DEPTH; hop++) {
    const last = cursor.stack[cursor.stack.length - 1];
    if (!last || !isContainer(last)) return null;
    const options = childrenOf(cursor).filter((node) => leadsToPickable(cursor, node));
    if (options.length === 0) return null;
    if (options.length === 1) {
      const only = options[0]!;
      /* Tek uç soru değildir; tek grup ise içindekiler sorulur. Seçim taşıyan
         tek düğüme (emlakta "Satılık") sessizce inilmez, o bir cevaptır. */
      if (!isContainer(only) || browseNodeToSelection(only)) return null;
      cursor = advanceBrowseWalk(cursor, only);
      continue;
    }
    return { walk: cursor, columnIndex: cursor.stack.length, parentLabel, options };
  }
  return null;
}

export type TileFollowUpPick = {
  /** Talebe yazılacak düğüm ve yazılacağı yürüyüş ile kolon. */
  node: BrowseNode;
  walk: BrowseWalkState;
  columnIndex: number;
};

/**
 * Bir seçeneğe dokunulduğunda ne olur. `pick` varsa düğüm bir cevap taşır ve
 * talebe yazılır (`selectBrowseNodeAtColumn(pick.columnIndex, pick.node,
 * pick.walk)`); `next` varsa adım daha derin bir soruyla sürer. Altında tek
 * uç olan gruba dokunmak o ucu seçmektir: kişi boş bir adımla bırakılmaz.
 *
 * Kök seviyesinde dokunulan şey bir alt kategori kutucuğudur; o kutucuk
 * panelden seçilmiş gibi ekilir (aynı çağrı), sonra kendi sorusu sorulur.
 */
export function advanceTileFollowUp(
  followUp: TileFollowUp,
  node: BrowseNode,
): { pick: TileFollowUpPick | null; next: BrowseWalkState | null } {
  if (followUp.walk.stack.length === 1) {
    const tileWalk = advanceBrowseWalk(followUp.walk, node);
    return {
      pick: { node, walk: followUp.walk, columnIndex: 1 },
      next: buildTileFollowUp(tileWalk) ? tileWalk : null,
    };
  }
  let walk = followUp.walk;
  let current = node;
  for (let hop = 0; hop <= MAX_DEPTH; hop++) {
    const picked: TileFollowUpPick | null = browseNodeToSelection(current)
      ? { node: current, walk, columnIndex: walk.stack.length }
      : null;
    if (!isContainer(current)) return { pick: picked, next: null };
    const nextWalk = advanceBrowseWalk(walk, current);
    if (buildTileFollowUp(nextWalk)) return { pick: picked, next: nextWalk };
    if (picked) return { pick: picked, next: null };
    const below = childrenOf(nextWalk).filter((child) => leadsToPickable(nextWalk, child));
    if (below.length !== 1) return { pick: null, next: null };
    walk = nextWalk;
    current = below[0]!;
  }
  return { pick: null, next: null };
}
