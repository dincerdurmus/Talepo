import { CLAIM_TAIL, withoutPlaceAndBudget } from "@/lib/taxonomy/phrase-classification";
import { foldTr } from "./tr-fold";

type NamedTradeProduct = {
  family: "wedding-favor" | "favor-packaging" | "cargo-container";
  categoryId: "machinery" | "printing" | null;
  label: string;
  inferred?: boolean;
};

const FAVOR = /\bnikah\s*seker(?:i|leri)(?:ni|nin|ne|nden)?\b/u;
const PACKAGING = /\b(kutu(?:su|sunu|lari)?|etiket(?:i|ini|leri)?|sticker|ambalaj(?:i|ini|lari)?)\b/u;

// A favor is not automatically a printing order. Only classify the named
// packaging or a print job, not plain candy, generic wedding services or gifts.
function weddingProduct(text: string): NamedTradeProduct | null {
  const favor = FAVOR.exec(text);
  if (!favor || /\b(?:makine|kalip|tasarim|egitim|kurs|fotograf|organizasyon|malzeme|tarif)\w*/u.test(text)) return null;
  const tail = text.slice(favor.index + favor[0].length);
  const packaging = PACKAGING.exec(tail);
  if (packaging && !/\b(?:olarak|icinde|koyulmus|dahil|olsun)\b/u.test(tail)) {
    const type = packaging[1].startsWith("kutu") ? "kutusu" :
      packaging[1].startsWith("ambalaj") ? "ambalajı" :
      packaging[1] === "sticker" ? "sticker" : "etiketi";
    return { family: "favor-packaging", label: "Nikâh şekeri " + type, categoryId: "printing" };
  }
  if (/\b(?:degil|istemiyorum)\b/u.test(tail)) return null;
  // “İsim baskılı nikâh şekeri” still requests the favor, not a printer.
  if (/\b(?:baski(?:si|sini| hizmeti)?|bastirmak|bastiracagim)\b/u.test(tail)) {
    return { family: "favor-packaging", label: "Nikâh şekeri baskısı", categoryId: "printing" };
  }
  if (/\bicin\b/u.test(tail)) return null;
  return { family: "wedding-favor", label: "Nikâh şekeri", categoryId: null };
}

const FEET = /\b(10|20|40|45)\s*(?:(?:ft|feet|foot|fit)(?![a-z])|['’′]|(?=hc\b|hq\b))/u;
const HIGH_CUBE = /(?:^|[^a-z])(?:high[ -]?cube|hc|hq|yuksek tavan(?:li)?)\b/u;
const CONTAINER = /\b(?:konteyn[ei]r(?:i|ler|leri)?|container)\b/u;
const CARGO = /\b(?:yuk|deniz|denizyolu|shipping|cargo)\b/u;

// Positive equipment phrases only. If a service, spare part or dwelling
// remains after removing ordinary qualifiers, leave it to its own resolver.
function cargoContainer(text: string): NamedTradeProduct | null {
  const container = CONTAINER.test(text);
  const cargo = CARGO.test(text);
  const feet = FEET.exec(text);
  const highCube = HIGH_CUBE.test(text);
  if (container && !(cargo || feet || highCube)) return null;
  // The short form “yüksek tavan 40ft yük” occurs in the generated title.
  if (!container && !(feet && highCube && (cargo || /\bhigh[ -]?cube\b/u.test(text)))) return null;
  const remainder = text
    .replace(FEET, " ").replace(HIGH_CUBE, " ").replace(CONTAINER, " ").replace(CARGO, " ")
    .replace(/\b(?:nakliye|teslimat) dahil\b/gu, " ")
    .replace(/\b(?:lik|luk|adet|tane|acil|bir|ikinci|el|sifir|yeni|temiz durumda|temiz|kiralik|kiralamak|satilik|teslim|teslimat|olsun|alacagim|ihtiyacim|var|teklif|fiyat|uygun|firma|satan)\b/gu, " ")
    .replace(/[\d\s.,:;!?'’′-]+/gu, "");
  if (remainder) return null;
  const length = feet ? feet[1] + " ft " : "";
  return {
    family: "cargo-container",
    label: length + (highCube ? "yüksek tavanlı " : "") + "yük konteyneri",
    categoryId: "machinery",
    inferred: !container,
  };
}

/** Shared by category and subject resolution, before the approved route layer. */
export function readNamedTradeProduct(raw: string): NamedTradeProduct | null {
  if (!/(?:n[iİı]k[aâ]h|konteyn|container|high[ -]?cube|y[üu]ksek tavan|\d\s*(?:hc|hq)\b)/iu.test(raw)) return null;
  const lower = raw.toLocaleLowerCase("tr-TR");
  if (lower.includes("nikah") || lower.includes("nikâh")) return weddingProduct(foldTr(lower));
  const parts = withoutPlaceAndBudget(lower.split(/\s+/u), lower);
  return cargoContainer(foldTr(parts.filter((word) => !CLAIM_TAIL.has(word.replace(/[.,;:!?]+$/u, ""))).join(" ")));
}
