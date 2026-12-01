/**
 * KATEGORİ ADINI YAZAN KİŞİ O KUTUCUĞA DOKUNMUŞTUR (kurucu, 2026-12-01).
 *
 * Kurucu canlı sitede bildirdi: "Arama sayfasına emlak yazıyorum, bana hâlâ
 * kategori soruyor ve yönlendirmiyor, satılık mı kiralık mı falan." Ölçüm
 * (aynı gün, 11 kök ve 62 alt kategori adı tek başına yazılarak): kök adlarının
 * hiçbirinde motor emin değildi, "ev ve mutfak" Emlak okunuyordu, "bakım"
 * Hizmetler; sonra ne arandığı hiç sorulmadan bütçeye geçiliyordu.
 *
 * Kural motorun tahmini değildir: kişi bizim kategori adımızı yazdıysa o
 * kutucuğa dokunmuş sayılır ve akış kutucukla aynı yoldan yürür (kategori
 * kilitlenir, "hangisi" sorulur). Yalnız adın KENDİSİ yazıldığında geçerlidir;
 * "Kadıköy'de emlak" gibi fazlası olan cümleyi yine motor okur.
 *
 * İki liste seçilmiştir (pazar verisi değil): kök adlarının gündelik kısa
 * yazımları ve birden çok anlama gelen alt kategori adları.
 */

import type { BrowseNode } from "@/lib/knowledge/types";

import { pinBrowseSemanticContext } from "../apply-browse";
import { browseGroupSeedText, seedBrowseGroupState } from "../browse-seed";
import { composeTextFromBrowseStack } from "../compose-text";
import { syncFromText } from "../sync";
import type { CanonicalRequestState } from "../types";
import {
  browseNodeToSelection,
  createBrowseWalkState,
  listBrowseOptions,
  selectBrowseWalkAtColumn,
  type BrowseWalkState,
} from "../ui-helpers";

/** Kök adının gündelik kısa yazımları. Etiketin kendisi ayrıca eşleşir. */
const ROOT_SHORT_NAMES: Record<string, string[]> = {
  "real-estate": ["gayrimenkul"],
  furniture: ["mobilya"],
  printing: ["matbaa"],
  machinery: ["makina"],
  services: ["hizmet"],
};

/**
 * Tek başına yazılınca hangi kutucuk olduğu anlaşılmayan alt kategori adları:
 * "bakım" araç bakımı da bebek bakımı da olabilir, "beslenme" yalnız bebek
 * beslenmesi değildir. Bunları motor okur.
 */
const AMBIGUOUS_TILE_NAMES = new Set(["bakim", "beslenme"]);

/** Cümleye anlam katmayan sözcükler: "emlak arıyorum", "mobilya lazım". */
const FILLER = new Set([
  "ariyorum", "ariyoruz", "lazim", "istiyorum", "istiyoruz", "bakiyorum", "bakiyoruz",
  "talebi", "talep", "almak", "bir", "icin", "ve",
]);

function fold(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşü]/g, (m) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[m] ?? m)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Karşılaştırma anahtarı: katlanmış, dolgu sözcükleri atılmış. */
export function nameKey(value: string): string {
  return fold(value)
    .split(" ")
    .filter((word) => word && !FILLER.has(word))
    .join(" ");
}

export type TypedCategory = {
  root: BrowseNode;
  /** Alt kategori kutucuğu; yalnız kök adı yazıldıysa null. */
  child: BrowseNode | null;
  /** Kutucuğa dokunulmuş gibi kurulan yürüyüş. */
  walk: BrowseWalkState;
};

let index: Map<string, TypedCategory | null> | null = null;
/** Bizim bütün kategori ve kutucuk adlarımız; tek kutucuğa bağlanamayanlar dahil. */
let ownNames: Set<string> | null = null;

function buildIndex(): Map<string, TypedCategory | null> {
  const map = new Map<string, TypedCategory | null>();
  const names = new Set<string>();
  const empty = createBrowseWalkState();
  const roots = listBrowseOptions(empty);
  /* Kök adı alt kategori adından önce gelir ("Beyaz Eşya" ikisinin de adı). */
  for (const root of roots) {
    const walk = selectBrowseWalkAtColumn(empty, 0, root);
    const rootNames = [root.label, ...(ROOT_SHORT_NAMES[root.categoryId || root.id] ?? [])];
    for (const name of rootNames) map.set(nameKey(name), { root, child: null, walk });
  }
  const rootKeys = new Set(map.keys());
  for (const key of rootKeys) names.add(key);
  for (const root of roots) {
    const rootWalk = selectBrowseWalkAtColumn(empty, 0, root);
    for (const child of listBrowseOptions(rootWalk)) {
      if (child.meta?.any || browseNodeToSelection(child)) continue;
      const key = nameKey(child.label);
      if (key) names.add(key);
      if (!key || rootKeys.has(key) || AMBIGUOUS_TILE_NAMES.has(key)) continue;
      /* Aynı ad iki kökte varsa ("Diğer", "Yedek Parça") hangisi olduğu bilinemez. */
      map.set(key, map.has(key) ? null : { root, child, walk: selectBrowseWalkAtColumn(rootWalk, 1, child) });
    }
  }
  ownNames = names;
  return map;
}

/**
 * Metin yalnız bizim bir kategori ya da kutucuk adımız mı? `matchTypedCategory`
 * tek kutucuğa bağlanamayan adları ("Diğer", "Yedek Parça", "Bakım") vermez;
 * burası onları da sayar, çünkü sorulan şey "hangi kutucuk" değil "kişi bir
 * şey adlandırdı mı"dır.
 */
export function isOwnCategoryName(text: string): boolean {
  const key = nameKey(text);
  if (!key) return false;
  index ??= buildIndex();
  return ownNames!.has(key);
}

/** Metin yalnız bir kategori ya da alt kategori adıysa o kutucuk; değilse null. */
export function matchTypedCategory(text: string): TypedCategory | null {
  const key = nameKey(text);
  if (!key) return null;
  index ??= buildIndex();
  return index.get(key) ?? null;
}

/**
 * Gönderilen metnin okunması: kategori adıysa kutucuk gibi kurulur, değilse
 * motor okur. Ana sayfadaki arama kutusundan gelen metin ve sıfırdan okunan
 * her metin buradan geçer; "emlak" hangi kapıdan girerse girsin aynı yere çıkar.
 */
export function readSubmittedText(text: string): {
  state: CanonicalRequestState;
  text: string;
  typed: TypedCategory | null;
} {
  const typed = matchTypedCategory(text);
  if (typed) return { ...seedTypedCategoryState({ text, typed }), typed };
  return { state: syncFromText(null, text.trim()).state, text, typed: null };
}

/**
 * Yazılan kategori adından kurulan talep. Alt kategori için kutucukla aynı
 * fonksiyon çağrılır; yalnız kök için kişinin yazdığı metin o kökte okunur ve
 * kategori kutucuk seçimi gibi sabitlenir.
 */
export function seedTypedCategoryState(input: {
  text: string;
  typed: TypedCategory;
}): { state: CanonicalRequestState; text: string } {
  const { root, child, walk } = input.typed;
  const categoryId = root.categoryId || root.id;
  if (child) {
    const stackText = composeTextFromBrowseStack(
      walk.stack.map((node) => ({ kind: node.kind, label: node.label })),
      { categoryId: walk.categoryId, subcategorySlug: walk.subcategorySlug },
    );
    const seed = browseGroupSeedText(child, stackText);
    const state = seedBrowseGroupState({
      seed,
      node: child,
      walkCategoryId: walk.categoryId || categoryId,
      walkSubSlug: walk.subcategorySlug ?? null,
    });
    return { state, text: state.lastComposedText ?? seed };
  }
  const text = input.text.trim();
  const result = syncFromText(null, text, { force: true, structured: { categoryId } });
  /*
    KATEGORİ ADI BİR OLGU TAŞIMAZ. Metin yalnız kategori adı olduğu için ondan
    okunan her alan yankıdır: "beyaz eşya" yazınca ürün "beyaz eşya", renk
    "Beyaz" doluyordu (2026-12-01 ölçümü). Kök seçiminde alanlar boş başlar.
  */
  const fields = Object.fromEntries(
    Object.entries(result.state.fields).filter(([, field]) => field?.kind !== "VALUE"),
  ) as CanonicalRequestState["fields"];
  const state = pinBrowseSemanticContext(
    {
      ...result.state,
      fields,
      categoryId,
      subcategorySlug: null,
      lastComposedText: text,
      lastUserAction: "browse",
    },
    { categoryId, subcategorySlug: null },
  );
  return { state, text };
}
