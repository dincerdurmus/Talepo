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
import { detectCategoryResult, namesNonVehicleCart } from "@/lib/ai/parser/category";
import { listTaxonomyAliasCandidates } from "@/lib/taxonomy/registry";
import { ambiguityRuleFor } from "@/lib/taxonomy/routing-ambiguity-policy";

const VEHICLE_WORD =
  /(?<![\p{L}])(?:oto|ara[çc]\p{L}{0,6}|araba\p{L}{0,6}|otomobil\p{L}{0,6}|kamyonet\p{L}{0,6}|kamyon\p{L}{0,6}|minib[üu]s\p{L}{0,6}|motosiklet\p{L}{0,6})(?![\p{L}])/iu;

/** Sol taraf bir aracı mı adlandırıyor ("araba", "arabam", "aracım", "oto")? */
export function namesVehicleContext(context: string): boolean {
  const lower = context.toLocaleLowerCase("tr-TR");
  /* "bebek arabası" ve "market arabası" araç değildir (liste skorlayıcıdadır, tek yer). */
  if (namesNonVehicleCart(lower)) return false;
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

/**
 * ARACA YAPILAN BAKIM, ONARIM VE DEĞİŞİM OTOMOTİV HİZMETİDİR (2026-12-05,
 * ölçüldü). "araba için klima bakımı" Beyaz Eşya'ya, "arabam için yağ
 * değişimi" genel hizmete, "oto klima bakımı" Beyaz Eşya'ya gidiyordu. Sol
 * taraf araçsa ve istenen şey bir bakım, onarım, değişim ya da dolum ise
 * nesnenin ne olduğuna bakılmaz: araca yapılan iş otomotivdedir.
 */
const VEHICLE_SERVICE_TAIL = /(?:^|\s)\p{L}*\s*(?:bak[ıi]m[ıi]?|tamiri?|onar[ıi]m[ıi]?|de[ğg]i[şs]imi?|dolumu|dolum)$/iu;

export function targetIsVehicleService(target: string): boolean {
  return VEHICLE_SERVICE_TAIL.test(target.trim().toLocaleLowerCase("tr-TR"));
}

/** "oto klima bakımı", "araç klima bakımı", "aracımın klima bakımı": cümle araç sözcüğüyle başlıyor ve bir araç hizmeti istiyor. */
export function vehicleServiceCompound(text: string): string | null {
  const match = text.trim().match(/^(?:oto|araba(?:m[ıi]n|n[ıi]n|m[ıi]z[ıi]n)?|ara[çc]|ara[çc][ıi](?:m[ıi]n|n[ıi]n|m[ıi]z[ıi]n)|otomobil(?:[ıi]m[ıi]n|[ıi]n[ıi]n)?)\s+(.+)$/iu);
  return match?.[1] && targetIsVehicleService(match[1]) ? match[1] : null;
}

/**
 * Hizmetin adı araç sözcüğünü ve bağlacı taşımaz: "araba için motor tamiri"
 * için hizmet "motor tamiri", "aracımın yağ değişimi" için "yağ değişimi".
 * Önde yalnız araç sözcüğü varsa ("arabamın bakımı") hizmet "araç bakımı" olur.
 */
export function automotiveServiceName(lead: string, noun: string): string {
  const kept = lead
    .trim()
    .split(/\s+/u)
    .filter((word) => word && !/^(?:i[çc]in|oto|araba\p{L}{0,6}|ara[çc]\p{L}{0,6}|otomobil\p{L}{0,6})$/iu.test(word))
    /* Fiil hizmetin adı değildir: "kliması soğutmuyor gaz dolumu" için hizmet "kliması gaz dolumu". */
    .filter((word) => !/(?:yor\p{L}*|^(?:lazım|lazim|var|yok|değil|degil))$/iu.test(word));
  /* Okuyucu üç sözcüğe kadar bakar ki çıkarılan fiilin yerine bir önceki ad gelsin; ad en çok iki sözcüktür. */
  const name = kept.slice(-2);
  return name.length ? `${name.join(" ")} ${noun}` : `araç ${noun}`;
}
