/**
 * ARAÇ İÇİN YAZILAN VE OTOMOTİVDE DE ADI OLAN ŞEY ARAÇ PARÇASIDIR (2026-12-05,
 * ölçüldü). "X için Y" cümlesinde kategori sağ hedeften okunur; "ev için klima"
 * bir klima talebidir. Sol taraf bir araç olduğunda bu okuma yanlış köke
 * gidiyordu: "araba için klima" beyaz eşyaya, "arabam için paspas" mobilyaya,
 * "araba için koltuk" hiçbir kategoriye.
 *
 * Kural dardır: sol taraf araç sözcüğüyse ve sağ hedefin otomotivde de bir
 * karşılığı varsa talep otomotivdir. Karşılık üç yerden okunur, hiçbiri burada
 * yeniden yazılmaz: taksonomide o adın otomotiv yaprağı, belirsizlik tablosunda
 * otomotivi sayan karar, skorlayıcıda "oto X" biçiminin otomotiv oyu. Otomotivde
 * karşılığı olmayan hedef eskisi gibi kendi köküne gider ("araba için çocuk
 * koltuğu" anne ve çocukta, "araba için sigorta" hizmette kalır).
 */
import { detectCategoryResult } from "@/lib/ai/parser/category";
import { listTaxonomyAliasCandidates } from "@/lib/taxonomy/registry";
import { ambiguityRuleFor } from "@/lib/taxonomy/routing-ambiguity-policy";

const VEHICLE_WORD =
  /(?<![\p{L}])(?:oto|ara[çc]\p{L}{0,6}|araba\p{L}{0,6}|otomobil\p{L}{0,6}|kamyonet\p{L}{0,6}|kamyon\p{L}{0,6}|minib[üu]s\p{L}{0,6}|motosiklet\p{L}{0,6})(?![\p{L}])/iu;

/** Sol taraf bir aracı mı adlandırıyor ("araba", "arabam", "aracım", "oto")? */
export function namesVehicleContext(context: string): boolean {
  const lower = context.toLocaleLowerCase("tr-TR");
  /* "bebek arabası" ve "market arabası" araç değildir. */
  if (/(?:bebek|market|oyuncak|el)\s+araba/u.test(lower)) return false;
  return VEHICLE_WORD.test(lower);
}

/** Hedefin otomotivde de bir karşılığı var mı? */
export function targetHasAutomotiveSense(target: string): boolean {
  const phrase = target.trim().toLocaleLowerCase("tr-TR");
  if (!phrase) return false;
  if (listTaxonomyAliasCandidates(phrase).nodes.some((node) => node.categoryId === "automotive")) return true;
  if (ambiguityRuleFor(phrase)?.categoryIds.includes("automotive")) return true;
  return detectCategoryResult(`oto ${phrase}`).categoryId === "automotive";
}
