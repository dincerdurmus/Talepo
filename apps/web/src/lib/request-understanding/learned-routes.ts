/**
 * YAPAY ZEKÂDAN ÖĞRENİLEN KALIPLAR (kurucu, 2026-12-03: "yapay zekânın ki
 * doğru ise doğruluğunu bizim beynin anlaması ve bir dahaki aynı şekil
 * taleplerde onu anlaması").
 *
 * Kişi talep sayfasında yapay zekânın önerdiği kategoriyi seçip yayınlayınca,
 * modelin çıkardığı ürün adı öğrenme listesine düşer. Admin onaylarsa kalıp
 * burada etkin olur ve kural motoru aynı ürün adı geçen her talebi yapay
 * zekâya sormadan, emin olarak o köke koyar. Onaysız kalıp hiçbir şeyi
 * değiştirmez.
 *
 * Liste hem tarayıcıda hem sunucuda aynı modülden okunur; boşsa motor bugünkü
 * gibi çalışır (doğrulayıcılar ve ölçümler boş listeyle koşar). Kurucunun
 * "dört adda hep sor" kuralı ve kapsam hükümleri bu kalıplardan SONRA
 * uygulanır; öğrenilen kalıp onları aşamaz.
 */
export type LearnedRoute = { phrase: string; categoryId: string };

const REGISTRY_KEY = "__talepoLearnedRoutes";

type Compiled = { phrase: string; categoryId: string; pattern: RegExp };

export function normalizeLearnedText(value: string): string {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/(?<![\p{L}\p{N}])nik[aâ]h [sş]ekeri/gu, "nikah şekeri");
}

export function normalizeLearnedPhrase(value: string): string {
  return normalizeLearnedText(value).slice(0, 60);
}

/** Öğrenilebilir ürün adı: en az üç harf, en çok dört sözcük. */
export function isLearnablePhrase(phrase: string): boolean {
  const normalized = normalizeLearnedPhrase(phrase);
  return normalized.replace(/[^\p{L}]/gu, "").length >= 3 && normalized.split(" ").length <= 4;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

function compile(routes: readonly LearnedRoute[]): Compiled[] {
  return routes
    .map((route) => ({ phrase: normalizeLearnedPhrase(route.phrase), categoryId: route.categoryId }))
    .filter((route) => route.categoryId && isLearnablePhrase(route.phrase))
    .sort((a, b) => b.phrase.length - a.phrase.length)
    .map((route) => ({
      ...route,
      /* Sözcük sınırında başlar; son sözcüğe Türkçe ek gelebilir ("oto döşemesi"). */
      pattern: new RegExp(`(?<![\\p{L}\\p{N}])${route.phrase.split(" ").map(escapeRegExp).join("\\s+")}\\p{L}{0,6}(?![\\p{L}\\p{N}])`, "u"),
    }));
}

export function setLearnedRoutes(routes: readonly LearnedRoute[]): void {
  (globalThis as Record<string, unknown>)[REGISTRY_KEY] = compile(routes);
}

export function learnedRouteCount(): number {
  const list = (globalThis as Record<string, unknown>)[REGISTRY_KEY];
  return Array.isArray(list) ? list.length : 0;
}

/** Cümlede onaylı bir kalıp geçiyorsa en uzun eşleşen kalıbı döner. */
export function matchLearnedRoute(text: string): LearnedRoute | null {
  const list = (globalThis as Record<string, unknown>)[REGISTRY_KEY] as Compiled[] | undefined;
  if (!Array.isArray(list) || list.length === 0) return null;
  const normalized = normalizeLearnedText(text);
  for (const route of list) {
    if (route.pattern.test(normalized)) return { phrase: route.phrase, categoryId: route.categoryId };
  }
  return null;
}

export const LEARNED_ROUTE_EVIDENCE = "learned-route";
